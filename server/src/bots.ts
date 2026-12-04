/**
 * Headless network clients for the netload exit test (tools/netload.mjs). Each one is a real Colyseus client: it
 * joins a room by code, picks a random fighter, readies, and then plays through the same MatchSession /
 * RollbackClient / ServerClock / TapAccumulator sequence the browser's OnlineVersusScene uses, over the same
 * client-side OrderedLag (the browser's `?lag=` simulator). (These are not the server-side AI seats from `addBot`; those have no network connection.)
 *
 * CLI: tsx src/bots.ts --url ws://127.0.0.1:2567 [--host --expect 8 | --join CODE] --seed N --seconds 60
 *        [--lag 150 --jitter 30 --loss 0.02] [--dropAt 20] [--name Bot1]
 * Prints `CODE <code>` (host), `STARTED`, `DROPPED`, `SYNCED <ms>` and finally `REPORT <json>`.
 */
import { Client, type Room } from '@colyseus/sdk';
import {
  Button, FixedStepper, MAX_CATCHUP_STEPS, RollbackClient, TICK_MS, checksumWorld, createRng, matchRegistry,
  type ArenaRules, type ChecksumMsg, type LobbyMsg, type MatchResult, type MatchStart, type ResultsMsg, type Rng, type SnapshotMsg,
  type TeamPreset, type TickInputs, type World,
  botInput, createBotMind, type BotMind,
} from '@bf/shared';
import { OrderedLag, type LagParams } from '../../client/src/net/lagsim';
import { ServerClock, TapAccumulator } from '../../client/src/net/clock';
import { MatchSession, type NetMsg } from '../../client/src/net/session';
import { gameDataVersion, loadGameData, stageById } from './data';

const PING_EVERY_MS = 1000;
const CODE_ACCEPT_MS = 15_000;
const LOBBY_TIMEOUT_MS = 60_000;
const CLOSE_MAY_TRY_RECONNECT = 4010;
/** Record a confirmed-state checksum at every CHECK_EVERY-th confirmed tick (for cross-client comparison). */
const CHECK_EVERY = 10;

export interface BotOptions {
  url: string;
  name: string;
  seed: number;
  /** Seconds of match to play, counted from the match start. */
  seconds: number;
  lag: LagParams;
  /** Host a room (and begin once `expect` seats are all ready) instead of joining. */
  host?: { expect: number };
  join?: string;
  /** Drop the connection this many seconds into the match (the SDK then reconnects on its own). */
  dropAtSeconds?: number;
  /** Share of time spent fighting (the server-side AI's chase-and-attack); the rest is wandering, so 8 bots do not end the match in 30 s. */
  aggression?: number;
  /** Host only: lobby settings sent on joining, before anyone readies. */
  preset?: TeamPreset;
  rules?: Partial<ArenaRules>;
  /** Play until the server's results arrive and this client's confirmed world has its own result (`seconds` is then a cap),
   *  then stay connected until the room is back in the lobby (someone chose Rematch) or REMATCH_WAIT_MS pass. */
  untilResults?: boolean;
  log?: (line: string) => void;
}

const REMATCH_WAIT_MS = 30_000;

export interface BotReport {
  name: string;
  seat: number;
  defId: string;
  matchSeconds: number;
  matchOver: boolean;
  confirmedTick: number;
  presentTick: number;
  stats: { rollbacks: number; maxDepth: number; mismatches: number };
  needsSnapshot: boolean;
  rollbacksPerSec: number;
  rebuilds: number;
  resimTicks: number;
  resimPerSec: number;
  meanDepth: number;
  stalls: number;
  stepsRun: number;
  bytesDown: number;
  bytesUp: number;
  downPerSec: number;
  upPerSec: number;
  /** Largest gap between consecutive local steps' wall times (ms): a proxy for event-loop stalls. */
  maxStepGapMs: number;
  dropped: boolean;
  /** Drop -> synced: socket reconnected, resync snapshot adopted, and confirmedTick equal to the newest tick received. */
  reconnectSyncMs: number | null;
  /** Date.now() at the drop and at in-sync (netload subtracts the server's rejoin time to get rejoin -> in sync). */
  dropAtEpoch: number | null;
  syncedAtEpoch: number | null;
  /** needsSnapshot (a checksum mismatch not yet repaired by a snapshot) sampled every loop turn: episodes and the longest one. */
  mismatchEpisodes: number;
  mismatchMaxMs: number;
  /** [confirmedTick, checksumWorld(confirmedWorld)] at ticks this client landed on exactly. */
  checks: [number, number][];
  /** untilResults: the confirmed world's result, the server's results message, and the rematch lobby if one came. */
  result?: MatchResult | null;
  serverResult?: MatchResult | null;
  rematchSeats?: number | null;
}

/** Alternates 2-4 s phases: fight (the AI's input) or wander (held directions, an occasional Defend, no attacks). */
class Script {
  private left = 0;
  private fight = false;
  private frame = 0;
  constructor(private readonly rng: Rng, private readonly aggression: number) {}

  next(world: World, seat: number, mind: BotMind): number {
    if (--this.left <= 0) {
      this.left = 60 + Math.floor(this.rng.next() * 60);
      this.fight = this.rng.next() < this.aggression;
      const r = this.rng.next();
      this.frame = (r < 0.35 ? Button.Left : r < 0.7 ? Button.Right : 0) | (this.rng.next() < 0.3 ? Button.Up : this.rng.next() < 0.3 ? Button.Down : 0) | (this.rng.next() < 0.15 ? Button.Defend : 0);
    }
    return this.fight ? botInput(world, seat, mind) : this.frame;
  }
}

export async function runBot(opts: BotOptions): Promise<BotReport> {
  const log = opts.log ?? (() => {});
  const data = loadGameData();
  const { registry, stages } = data;
  const rng = createRng(opts.seed);
  // Same shape as the browser's `?lag=`: everything the server sends goes through one ordered, lossless stream (like a TCP
  // connection); only the inputs sent upstream (redundant, so loss is survivable) can be lost.
  const downLag = new OrderedLag(opts.lag, rng.next, false);
  const upLag = new OrderedLag(opts.lag, rng.next, true);
  const extraRtt = opts.lag.latencyMs * 2;

  const client = new Client(opts.url);
  const joinOpts = { name: opts.name, dataVersion: gameDataVersion(data) };
  const room: Room = opts.host ? await client.create('match', joinOpts) : await client.joinById(opts.join!, joinOpts);
  log(`joined ${room.roomId} as ${opts.name}`);

  // ---- bytes, counted on the SDK connection so they survive reconnects -----------------------------------------
  let bytesDown = 0;
  let bytesUp = 0;
  const conn = room.connection;
  const origSend = conn.send.bind(conn);
  conn.send = (data: ArrayBufferLike | ArrayBufferView) => { bytesUp += data.byteLength; origSend(data as never); };
  const origOnMessage = conn.events.onmessage!;
  conn.events.onmessage = (ev: MessageEvent) => {
    const d = ev.data as ArrayBuffer | string;
    bytesDown += typeof d === 'string' ? Buffer.byteLength(d) : d.byteLength;
    origOnMessage(ev);
  };
  room.reconnection.maxRetries = 40;
  room.reconnection.maxDelay = 2000;
  room.reconnection.minUptime = 0;

  // ---- state ------------------------------------------------------------------------------------------------
  let seat = -1;
  let lobby: LobbyMsg | null = null;
  let started: MatchStart | null = null;
  let resyncStart: MatchStart | null = null;
  let connected = true;
  let closed = false;
  let rtt = 0;
  const defId = Object.keys(registry)[Math.floor(rng.next() * Object.keys(registry).length)]!;
  let session: MatchSession<RollbackClient> | null = null;
  const clock = new ServerClock();
  const taps = new TapAccumulator();
  const stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
  const mind = createBotMind(createRng((opts.seed ^ 0x5bd1e995) >>> 0));
  const script = new Script(createRng((opts.seed ^ 0x2545f491) >>> 0), opts.aggression ?? 0.4);
  let matchStartAt = 0;
  let stalls = 0;
  let stepsRun = 0;
  let lastStepAt = 0;
  let maxStepGapMs = 0;
  let lastSeenTick = 0;
  let dropAt = 0;
  let dropped = false;
  let reconnectSyncMs: number | null = null;
  let dropAtEpoch: number | null = null;
  let syncedAtEpoch: number | null = null;
  let mismatchEpisodes = 0;
  let mismatchMaxMs = 0;
  let mismatchSince: number | null = null;
  /** The server's post-reconnect `start` arrived (in-flight lagged ticks from before the drop must not count as synced). */
  let sawResync = false;
  const checks: [number, number][] = [];
  let lastCheck = -1;
  let sentBegin = false;
  let serverResult: MatchResult | null = null;
  let rematchSeats: number | null = null;

  room.onMessage('seat', downLag.wrap((m: { seat: number }) => { seat = m.seat; }));
  room.onMessage('lobby', downLag.wrap((m: LobbyMsg) => {
    lobby = m;
    if (m.phase === 'lobby' && serverResult && rematchSeats === null) rematchSeats = m.seats.length;
    // a host rules change clears ready flags: ready again while still waiting for the match
    if (!started && m.phase === 'lobby' && m.seats.some((x) => x.seat === seat && !x.ready)) room.send('ready', { ready: true });
    maybeBegin();
  }));
  room.onMessage('results', downLag.wrap((m: ResultsMsg) => { serverResult = m.result; log('RESULTS'); }));
  room.onMessage('start', downLag.wrap((m: MatchStart) => {
    if (!started) {
      started = m;
      // create the session now, so ticks that follow `start` immediately are not lost (the browser uses a backlog)
      session = new MatchSession(() => new RollbackClient(resyncStart ?? m, seat, stageById(data, m.stageId), matchRegistry(m, registry, data.npcs, data.campaign), { campaign: data.campaign }));
      clock.anchor(performance.now());
      matchStartAt = performance.now();
      log('STARTED');
      return;
    }
    resyncStart = m; // resent after a reconnect
    if (dropped) sawResync = true;
    session?.beginResync();
  }));
  for (const type of ['tick', 'checksum', 'snapshot'] as const) {
    room.onMessage(type, downLag.wrap((payload: TickInputs | ChecksumMsg | SnapshotMsg) => handle({ type, payload } as NetMsg)));
  }
  room.onDrop(() => { connected = false; });
  room.onReconnect(() => { connected = true; });
  room.onLeave(() => { connected = false; closed = true; });
  const pingTimer = setInterval(() => room.ping((ms: number) => { rtt = ms + extraRtt; }), PING_EVERY_MS);

  const send = upLag.wrap((m: unknown) => { if (!closed && connected) room.send('input', m); });

  function maybeBegin(): void {
    if (!opts.host || sentBegin || !lobby) return;
    const rulesIn = !opts.rules || Object.entries(opts.rules).every(([k, v]) => lobby!.rules[k as keyof ArenaRules] === v);
    if (rulesIn && lobby.seats.length >= opts.host.expect && lobby.seats.every((s) => s.bot || s.ready)) {
      sentBegin = true;
      log('begin');
      room.send('begin', {});
    }
  }

  function handle(msg: NetMsg): void {
    if (!session) return;
    const out = session.process([msg]);
    const now = performance.now();
    for (const t of out.seenTicks) { clock.seen(t, now); lastSeenTick = Math.max(lastSeenTick, t); }
    if (out.seenTicks.length > 0 && !session.isResyncing) resyncStart = null;
    const rb = session.rb;
    if (sawResync && reconnectSyncMs === null && !session.isResyncing && msg.type === 'tick' && rb.confirmedTick === msg.payload.tick) {
      reconnectSyncMs = now - dropAt;
      syncedAtEpoch = Date.now();
      log(`SYNCED ${Math.round(reconnectSyncMs)}`);
    }
    const c = rb.confirmedTick;
    if (!session.isResyncing && c % CHECK_EVERY === 0 && c !== lastCheck && msg.type === 'tick' && msg.payload.tick === c) {
      lastCheck = c;
      checks.push([c, checksumWorld(rb.confirmedWorld)]);
    }
  }

  function fixedStep(now: number): void {
    const s = session!;
    const rb = s.rb;
    const n = rb.stepsFor(clock.estimate(now, rtt), rtt);
    for (let k = 0; k < n; k++) {
      const before = s.rb.world.tick;
      const msg = s.rb.tickLocal(taps.frame(script.next(s.rb.world, seat, mind)));
      const advanced = s.rb.world.tick > before;
      taps.commit(advanced);
      if (!advanced) stalls++;
      else stepsRun++;
      send(msg);
      if (lastStepAt) maxStepGapMs = Math.max(maxStepGapMs, now - lastStepAt);
      lastStepAt = now;
    }
  }

  // ---- lobby ----------------------------------------------------------------------------------------------------
  const t0 = performance.now();
  if (opts.host && opts.preset) room.send('preset', { preset: opts.preset });
  if (opts.host && opts.rules) room.send('rules', { rules: opts.rules });
  room.send('pick', { defId });
  room.send('ready', { ready: true });
  while (!started) {
    if (closed || performance.now() - t0 > LOBBY_TIMEOUT_MS) throw new Error(`${opts.name}: lobby timed out`);
    await new Promise((r) => setTimeout(r, 20));
  }
  if (seat < 0) throw new Error(`${opts.name}: no seat`);

  // ---- match loop (setInterval stands in for the browser's per-frame update) -------------------------------------
  let last = performance.now();
  await new Promise<void>((resolve) => {
    const loop = setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      if (opts.dropAtSeconds !== undefined && !dropped && now - matchStartAt >= opts.dropAtSeconds * 1000) {
        dropped = true;
        dropAt = now;
        dropAtEpoch = Date.now();
        log('DROPPED');
        room.connection.close(CLOSE_MAY_TRY_RECONNECT);
      }
      const bad = session!.rb.needsSnapshot;
      if (bad && mismatchSince === null) { mismatchSince = now; mismatchEpisodes++; }
      if (mismatchSince !== null) {
        mismatchMaxMs = Math.max(mismatchMaxMs, now - mismatchSince);
        if (!bad) mismatchSince = null;
      }
      if (!closed && connected && !session!.isResyncing) stepper.advance(dt, () => fixedStep(now));
      const finished = opts.untilResults && serverResult !== null && session!.rb.confirmedWorld.result !== null;
      if (finished || now - matchStartAt >= opts.seconds * 1000 || (closed && !dropped)) { clearInterval(loop); resolve(); }
    }, 8);
  });
  const secs = (performance.now() - matchStartAt) / 1000;
  if (opts.untilResults && serverResult) {
    const until = performance.now() + REMATCH_WAIT_MS;
    while (rematchSeats === null && !closed && performance.now() < until) await new Promise((r) => setTimeout(r, 50));
  }
  clearInterval(pingTimer);

  const s = session as unknown as MatchSession<RollbackClient>;
  const report: BotReport = {
    name: opts.name, seat, defId, matchSeconds: secs, matchOver: s.rb.world.over,
    confirmedTick: s.rb.confirmedTick, presentTick: s.rb.world.tick,
    stats: { ...s.rb.stats }, needsSnapshot: s.rb.needsSnapshot,
    rollbacksPerSec: s.rb.stats.rollbacks / secs,
    rebuilds: s.counters.rebuilds, resimTicks: s.counters.resimTicks,
    resimPerSec: s.counters.resimTicks / secs,
    meanDepth: s.counters.rebuilds > 0 ? s.counters.resimTicks / s.counters.rebuilds : 0,
    stalls, stepsRun, bytesDown, bytesUp, downPerSec: bytesDown / secs, upPerSec: bytesUp / secs,
    maxStepGapMs, dropped, reconnectSyncMs, dropAtEpoch, syncedAtEpoch, mismatchEpisodes, mismatchMaxMs, checks,
    ...(opts.untilResults ? { result: s.rb.confirmedWorld.result, serverResult, rematchSeats } : {}),
  };
  void room.leave(true).catch(() => {});
  return report;
}

// ---- CLI ---------------------------------------------------------------------------------------------------------

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const num = (n: string, d: number) => (arg(argv, n) !== undefined ? Number(arg(argv, n)) : d);
  const name = arg(argv, 'name') ?? 'Bot';
  const opts: BotOptions = {
    url: arg(argv, 'url') ?? 'ws://127.0.0.1:2567',
    name,
    seed: num('seed', 1),
    seconds: num('seconds', 60),
    lag: { latencyMs: num('lag', 0), jitterMs: num('jitter', 0), loss: num('loss', 0) },
    host: argv.includes('--host') ? { expect: num('expect', 2) } : undefined,
    join: arg(argv, 'join'),
    aggression: arg(argv, 'aggression') !== undefined ? num("aggression", 0.4) : undefined,
    dropAtSeconds: arg(argv, 'dropAt') !== undefined ? num('dropAt', 20) : undefined,
    preset: arg(argv, 'preset') as TeamPreset | undefined,
    rules: arg(argv, 'rules') !== undefined ? JSON.parse(arg(argv, 'rules')!) as Partial<ArenaRules> : undefined,
    untilResults: argv.includes('--untilResults'),
    log: (l) => console.log(l),
  };
  if (!opts.host && !opts.join) throw new Error('give --host or --join CODE');
  const codeTimer = opts.host ? setTimeout(() => { console.log('ERROR no room code'); process.exit(2); }, CODE_ACCEPT_MS) : null;
  const origLog = opts.log!;
  opts.log = (l) => {
    if (l.startsWith('joined ')) { if (codeTimer) clearTimeout(codeTimer); if (opts.host) console.log(`CODE ${l.split(' ')[1]}`); }
    else origLog(l);
  };
  const report = await runBot(opts);
  console.log(`REPORT ${JSON.stringify(report)}`);
  process.exit(0);
}

if (process.argv[1] && /bots\.[tj]s$/.test(process.argv[1])) {
  main().catch((e) => { console.log(`ERROR ${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
}
