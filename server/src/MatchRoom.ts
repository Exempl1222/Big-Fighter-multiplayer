import { randomInt } from 'node:crypto';
import { Room, type Client } from 'colyseus';
import {
  BOT_DIFFICULTIES, DATA_MISMATCH_MESSAGE, DEFAULT_RULES, MAX_LOCAL_SEATS, MAX_SEATS, ServerMatch, TEAM_PRESETS, beginBlocker, botInput,
  DIFFICULTIES, createBotMind, createRng, makeRoomCode, matchRegistry, nextBotTeam, presetMode, presetTeam, resolveStage, validateRules,
  type ArenaRules, type BotDifficulty, type Difficulty, type BotMind, type ClientInput, type LobbyMsg,
  type CampaignMatch, type LobbyPhase, type LobbySeat, type MatchStart, type ResultsMsg, type TeamPreset,
} from '@bf/shared';
import { gameDataVersion, stageById, type GameData } from './data';
import { marks, tickStats } from './tickstats';

export const RECONNECT_SECONDS = 30;
const TICK_MS = 1000 / 30;
const MAX_CATCHUP_TICKS = 4;
/** After the match is decided, keep ticking this long so every client sees the final ticks. */
const GRACE_TICKS_AFTER_OVER = 30;
/** A cleared co-op stage: time for the STAGE CLEAR banner before the next stage starts. */
const STAGE_CLEAR_GRACE_TICKS = 105;
const DEFAULT_DEF = 'kael';

export interface MatchRoomData extends GameData {
  /** Test hook: applied over the validated rules at Begin (e.g. a 1.5 s time limit), bypassing the clamps. */
  forceRules?: Partial<ArenaRules>;
}

/** `takenOver`: a human seat a bot plays since its player left mid-match; the rematch lobby drops it.
 *  `local`: which of its connection's seats this is (0 = the one it joined with, 1 = a second player on the same machine). */
interface Seat extends LobbySeat { sessionId: string | null; local: number; mind?: BotMind; takenOver?: boolean }

/** Room codes currently in use in this process (a code is the roomId, so it must be unique). */
const liveCodes = new Set<string>();

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
/** The `local` field of a client message: 0 unless it names another valid local seat. */
const localOf = (m: unknown): number => (isObj(m) && Number.isInteger(m.local) && (m.local as number) > 0 && (m.local as number) < MAX_LOCAL_SEATS ? m.local as number : 0);

/**
 * Lobby, then an authoritative ServerMatch behind a Colyseus room. Wire format is plain JSON messages (no Schema state):
 * server -> client: lobby, seat, start, tick, checksum, snapshot. client -> server: pick, ready, team, addBot, botPick, randomBots, begin, input.
 */
export class MatchRoom extends Room {
  override maxClients = MAX_SEATS;
  /** Injected by buildServer (Colyseus constructs rooms itself, so this is set through a subclass). */
  protected data!: MatchRoomData;

  private code = '';
  private version = 0;
  /** Session id of the host (always a human); moves to the first remaining human when the host leaves. */
  private hostSessionId: string | null = null;
  private seats: Seat[] = [];
  private match: ServerMatch | null = null;
  private start: MatchStart | null = null;
  private lastTime = 0;
  private overAt = -1;
  private rules: ArenaRules = { ...DEFAULT_RULES };
  private botDifficulty: BotDifficulty = 'normal';
  private phase: LobbyPhase = 'lobby';
  private results: ResultsMsg | null = null;
  /** Co-op campaign difficulty, or null for arena matches. */
  private coop: Difficulty | null = null;

  override onCreate(): void {
    const rng = createRng(randomInt(2 ** 32));
    for (let i = 0; i < 1000; i++) {
      const c = makeRoomCode(rng);
      if (!liveCodes.has(c)) { this.code = c; break; }
    }
    if (!this.code) throw new Error('no free room code');
    liveCodes.add(this.code);
    this.version = gameDataVersion(this.data);
    this.roomId = this.code;
    this.rules = validateRules(DEFAULT_RULES, this.stageIds());

    this.onMessage('pick', (client, m) => {
      const s = this.humanSeat(client, localOf(m));
      if (!s || this.match || !isObj(m) || !this.isFighter(m.defId)) return;
      s.defId = m.defId; s.ready = false;
      this.sendLobby();
    });
    this.onMessage('ready', (client, m) => {
      const s = this.humanSeat(client, localOf(m));
      if (!s || this.match || !isObj(m) || typeof m.ready !== 'boolean') return;
      s.ready = m.ready;
      this.sendLobby();
    });
    this.onMessage('team', (client, m) => {
      const s = this.humanSeat(client, localOf(m));
      if (!s || this.match || this.rules.mode !== 'teams' || !isObj(m) || !Number.isInteger(m.team) || (m.team as number) < 0 || (m.team as number) >= MAX_SEATS) return;
      s.team = m.team as number; s.ready = false;
      this.sendLobby();
    });
    // a second player on the same machine: one more human seat owned by this connection
    this.onMessage('addLocal', (client, m) => {
      const owner = this.humanSeat(client);
      if (!owner || this.phase !== 'lobby' || this.seats.length >= MAX_SEATS) return;
      const mine = this.sessionSeats(client);
      if (mine.length >= MAX_LOCAL_SEATS) return;
      const defId = isObj(m) && this.isFighter(m.defId) ? m.defId : DEFAULT_DEF;
      const seat = this.seats.length;
      const team = nextBotTeam(this.seats, this.rules.mode, seat);
      this.seats.push({ seat, name: /^P\d+$/.test(owner.name) ? `P${seat + 1}` : `${owner.name.slice(0, 13)} #2`, defId, team, ready: false, connected: true, bot: false, sessionId: client.sessionId, local: mine.length });
      this.sendLobby();
    });
    this.onMessage('removeLocal', (client) => {
      const s = this.humanSeat(client, 1);
      if (!s || this.phase !== 'lobby') return;
      this.seats.splice(s.seat, 1);
      this.renumber();
      this.sendLobby();
    });
    this.onMessage('addBot', (client, m) => {
      if (!this.hostInLobby(client) || this.seats.length >= MAX_SEATS) return;
      const defId = isObj(m) && this.isFighter(m.defId) ? m.defId : this.randomDef();
      this.pushBot(defId);
      this.sendLobby();
    });
    this.onMessage('fill', (client) => {
      if (!this.hostInLobby(client)) return;
      while (this.seats.length < MAX_SEATS) this.pushBot(this.randomDef());
      this.sendLobby();
    });
    // host sets one bot's fighter
    this.onMessage('botPick', (client, m) => {
      if (!this.hostInLobby(client) || !isObj(m) || !Number.isInteger(m.seat) || !this.isFighter(m.defId)) return;
      const s = this.seats[m.seat as number];
      if (!s?.bot) return;
      s.defId = m.defId;
      this.sendLobby();
    });
    // host rerolls every bot's fighter
    this.onMessage('randomBots', (client) => {
      if (!this.hostInLobby(client)) return;
      for (const s of this.seats) if (s.bot) s.defId = this.randomDef();
      this.sendLobby();
    });
    this.onMessage('removeBot', (client, m) => {
      if (!this.hostInLobby(client) || !isObj(m) || !Number.isInteger(m.seat)) return;
      const s = this.seats[m.seat as number];
      if (!s?.bot) return;
      this.seats.splice(s.seat, 1);
      this.renumber();
      this.sendLobby();
    });
    this.onMessage('botDifficulty', (client, m) => {
      if (!this.hostInLobby(client) || !isObj(m) || !BOT_DIFFICULTIES.includes(m.difficulty as BotDifficulty)) return;
      this.botDifficulty = m.difficulty as BotDifficulty;
      this.sendLobby();
    });
    this.onMessage('rules', (client, m) => {
      if (!this.hostInLobby(client) || !isObj(m) || !isObj(m.rules)) return;
      const next = validateRules({ ...this.rules, ...m.rules }, this.stageIds(), this.rules);
      if (next.mode !== this.rules.mode) this.applyPreset(next.mode === 'ffa' ? 'ffa' : 'two-teams');
      this.rules = { ...next };
      this.clearReady();
      this.sendLobby();
    });
    this.onMessage('coop', (client, m) => {
      if (!this.hostInLobby(client) || !isObj(m)) return;
      const d = m.difficulty;
      if (d !== null && !DIFFICULTIES.includes(d as Difficulty)) return;
      this.coop = d as Difficulty | null;
      this.clearReady();
      this.sendLobby();
    });
    this.onMessage('preset', (client, m) => {
      if (!this.hostInLobby(client) || !isObj(m) || !TEAM_PRESETS.includes(m.preset as TeamPreset)) return;
      this.applyPreset(m.preset as TeamPreset);
      this.clearReady();
      this.sendLobby();
    });
    this.onMessage('rematch', (client) => {
      if (!this.humanSeat(client) || this.phase !== 'results') return;
      this.backToLobby();
    });
    this.onMessage('begin', (client) => {
      const s = this.humanSeat(client);
      if (!s || !this.isHost(s) || this.match) return;
      if (beginBlocker(this.seats, this.rules.mode, this.coop) !== null) return;
      this.beginMatch(this.coop === null ? null : { stage: 0, difficulty: this.coop });
    });
    this.onMessage('input', (client, m) => {
      const s = this.humanSeat(client, localOf(m));
      if (!s || !this.match) return;
      this.match.receive(s.seat, m as ClientInput);
    });
  }

  override onAuth(_client: Client, options?: { dataVersion?: unknown }): boolean {
    if (options?.dataVersion !== this.version) throw new Error(DATA_MISMATCH_MESSAGE);
    if (this.match) throw new Error('match already started');
    if (this.seats.length >= MAX_SEATS) throw new Error('room full');
    return true;
  }

  override onJoin(client: Client, options?: { name?: unknown }): void {
    const seat = this.seats.length;
    const name = typeof options?.name === 'string' && options.name.trim() ? options.name.trim().slice(0, 16) : `P${seat + 1}`;
    const team = nextBotTeam(this.seats, this.rules.mode, seat);
    this.seats.push({ seat, name, defId: DEFAULT_DEF, team, ready: false, connected: true, bot: false, sessionId: client.sessionId, local: 0 });
    this.hostSessionId ??= client.sessionId;
    this.sendLobby();
  }

  /** Unconsented drop. In a match the seat is held for RECONNECT_SECONDS; in the lobby it just leaves. */
  override onDrop(client: Client): void {
    const mine = this.sessionSeats(client);
    if (mine.length === 0 || !this.match) return;
    for (const s of mine) s.connected = false;
    this.sendLobby();
    this.allowReconnection(client, RECONNECT_SECONDS).catch(() => { /* timeout: onLeave runs */ });
  }

  override onReconnect(client: Client): void {
    const mine = this.sessionSeats(client);
    if (mine.length === 0) return;
    for (const s of mine) s.connected = true;
    if (this.match) {
      marks.rejoinAt = Date.now();
      this.resync(client);
    }
    this.sendLobby(); // no match: someone chose Rematch while this client was away, so the lobby (and its seat) is all it needs
  }

  override onLeave(client: Client): void {
    const mine = this.sessionSeats(client);
    if (mine.length === 0) return;
    if (this.match) {
      // Gone for good (left, or the reconnect window ran out): a bot plays each of its seats for the rest of the match (decision A7).
      for (const s of mine) {
        s.connected = false; s.sessionId = null;
        s.bot = true; s.takenOver = true; s.name = `${s.name} (bot)`;
        s.mind = createBotMind(createRng(this.botSeed(s.seat)), this.botDifficulty);
      }
      this.passHost(client.sessionId);
      this.sendLobby();
      return;
    }
    this.seats = this.seats.filter((x) => x.sessionId !== client.sessionId);
    this.renumber();
    if (!this.passHost(client.sessionId)) { this.disconnect(); return; }
    this.sendLobby();
  }

  override onDispose(): void {
    liveCodes.delete(this.code);
  }

  /** If `leaving` was the host, hand host to the first connected human. False when no human is left. */
  private passHost(leaving: string): boolean {
    const firstHuman = this.seats.find((x) => !x.bot && x.sessionId !== null);
    if (!firstHuman) return false;
    if (leaving === this.hostSessionId) this.hostSessionId = firstHuman.sessionId;
    return true;
  }

  private hostInLobby(client: Client): boolean {
    const s = this.humanSeat(client);
    return !!s && this.isHost(s) && this.phase === 'lobby';
  }

  /** True for a roster id. Own keys only: a client may send any string, and `constructor` is on every object. */
  private isFighter(id: unknown): id is string {
    return typeof id === 'string' && Object.hasOwn(this.data.registry, id);
  }

  /** A uniformly random fighter id (lobby only: never used by the simulation, so it need not be seeded). */
  private randomDef(): string {
    const ids = Object.keys(this.data.registry).sort();
    return ids.length ? ids[randomInt(ids.length)]! : DEFAULT_DEF;
  }

  private pushBot(defId: string): void {
    const seat = this.seats.length;
    const team = nextBotTeam(this.seats, this.rules.mode, seat);
    this.seats.push({ seat, name: `Bot ${seat + 1}`, defId, team, ready: true, connected: true, bot: true, sessionId: null, local: 0 });
  }

  private applyPreset(preset: TeamPreset): void {
    this.rules = { ...this.rules, mode: presetMode(preset) };
    for (const s of this.seats) s.team = presetTeam(preset, s.seat);
  }

  private clearReady(): void {
    for (const s of this.seats) if (!s.bot) s.ready = false;
  }

  private renumber(): void {
    this.seats.forEach((x, i) => { x.seat = i; if (this.rules.mode === 'ffa') x.team = i; });
  }

  private botSeed(seat: number): number {
    return ((this.start?.seed ?? 0) ^ Math.imul(seat + 1, 0x9e3779b1)) >>> 0;
  }

  /** After results: a fresh lobby with the same room, seats, picks and rules; ready flags cleared (decision A6). */
  private backToLobby(): void {
    this.match = null; this.start = null; this.results = null; this.overAt = -1;
    this.setSimulationInterval(undefined);
    this.seats = this.seats.filter((s) => !s.takenOver && (s.bot || s.sessionId !== null));
    for (const s of this.seats) s.mind = undefined;
    this.renumber();
    this.clearReady();
    this.phase = 'lobby';
    this.unlock();
    this.sendLobby();
  }

  private isHost(s: Seat): boolean {
    return s.sessionId !== null && s.sessionId === this.hostSessionId;
  }

  /** The connection's seat with this local index (0 = the seat it joined with). */
  private humanSeat(client: Client, local = 0): Seat | undefined {
    return this.seats.find((s) => s.sessionId === client.sessionId && s.local === local);
  }

  /** Every seat the connection owns, in local order. */
  private sessionSeats(client: Client): Seat[] {
    return this.seats.filter((s) => s.sessionId === client.sessionId).sort((a, b) => a.local - b.local);
  }

  private sendSeat(client: Client): void {
    const mine = this.sessionSeats(client);
    if (mine.length > 0) client.send('seat', { seat: mine[0]!.seat, seats: mine.map((s) => s.seat) });
  }

  private lobby(): LobbyMsg {
    return {
      code: this.code, rules: { ...this.rules }, botDifficulty: this.botDifficulty, phase: this.phase, coop: this.coop,
      host: this.seats.find((s) => this.isHost(s))?.seat ?? 0,
      seats: this.seats.map(({ seat, name, defId, team, ready, connected, bot }) => ({ seat, name, defId, team, ready, connected, bot })),
    };
  }

  private stageIds(): string[] {
    return this.data.stages.map((s) => s.id);
  }

  private sendLobby(): void {
    const msg = this.lobby();
    this.broadcast('lobby', msg);
    // A seat number can change only in the lobby; tell each human which seat is theirs.
    if (this.phase === 'lobby') for (const c of this.clients) this.sendSeat(c);
  }

  /** `campaign`: a co-op campaign stage (every seat plays on team 0), else an arena match under the lobby rules. */
  private beginMatch(campaign: CampaignMatch | null = null): void {
    const seed = randomInt(2 ** 32);
    if (this.rules.mode === 'ffa') for (const s of this.seats) s.team = s.seat;
    // the lobby keeps its choice (Random stays Random for the rematch); the match gets a concrete stage
    const stage = campaign
      ? stageById(this.data, this.data.campaign.stages[campaign.stage]!.stage)
      : stageById(this.data, resolveStage(this.rules.stageId, this.stageIds(), randomInt(2 ** 32) / 2 ** 32));
    this.start = {
      seed, stageId: stage.id, startTick: 0,
      seats: this.seats.map((s) => ({ seat: s.seat, defId: s.defId, team: campaign ? 0 : s.team })),
      rules: { ...this.rules, ...this.data.forceRules, stageId: stage.id },
      ...(campaign ? { campaign } : {}),
    };
    this.overAt = -1;
    const registry = matchRegistry(this.start, this.data.registry, this.data.npcs, this.data.campaign);
    this.match = new ServerMatch(this.start, stage, registry, this.data.campaign);
    for (const s of this.seats) {
      if (s.bot) s.mind = createBotMind(createRng(this.botSeed(s.seat)), this.botDifficulty);
    }
    this.phase = 'match';
    this.lock();
    this.broadcast('start', this.start);
    for (const c of this.clients) this.sendSeat(c);
    this.lastTime = performance.now();
    this.setSimulationInterval(() => this.pump(), TICK_MS);
  }

  /** Runs due ticks (at most MAX_CATCHUP_TICKS per call; a longer stall is dropped, not replayed). */
  private pump(): void {
    const m = this.match!;
    const now = performance.now();
    let due = Math.floor((now - this.lastTime) / TICK_MS);
    if (due <= 0) return;
    this.lastTime = due > MAX_CATCHUP_TICKS ? now : this.lastTime + due * TICK_MS;
    due = Math.min(due, MAX_CATCHUP_TICKS);
    for (let i = 0; i < due; i++) {
      const t0 = performance.now();
      const next = m.world.tick + 1;
      for (const s of this.seats) {
        if (s.bot && s.mind) m.receive(s.seat, { fromTick: next, frames: [botInput(m.world, s.seat, s.mind)] });
      }
      const out = m.step();
      this.broadcast('tick', out.inputs);
      if (out.checksum) this.broadcast('checksum', out.checksum);
      if (out.snapshot) this.broadcast('snapshot', out.snapshot);
      tickStats.record(performance.now() - t0);
      if (m.world.over && this.overAt < 0) this.overAt = m.world.tick;
      const grace = m.world.campaign?.outcome === 'clear' ? STAGE_CLEAR_GRACE_TICKS : GRACE_TICKS_AFTER_OVER;
      if (this.overAt >= 0 && m.world.tick >= this.overAt + grace) {
        this.setSimulationInterval(undefined);
        const c = m.world.campaign;
        const of = this.data.campaign.stages.length;
        // a cleared co-op stage goes straight on to the next one, with the shared lives left
        if (c && c.outcome === 'clear' && c.stage + 1 < of) { this.beginMatch({ stage: c.stage + 1, difficulty: c.difficulty, lives: c.lives }); return; }
        this.results = { result: m.world.result!, ...(c ? { campaign: { cleared: c.outcome === 'clear', stage: c.stage, of } } : {}) };
        this.phase = 'results';
        this.broadcast('results', this.results);
        this.sendLobby();
        return;
      }
    }
  }

  private resync(client: Client): void {
    this.sendSeat(client);
    client.send('start', this.start);
    client.send('snapshot', this.match!.snapshot());
    if (this.results) client.send('results', this.results);
  }
}
