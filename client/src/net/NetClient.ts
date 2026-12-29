import { Client, type Room } from '@colyseus/sdk';
import type { ArenaRules, BotDifficulty, BracketMsg, TourneySide, ChecksumMsg, Difficulty, ClientInput, LobbyMsg, MatchStart, ResultsMsg, SeatMsg, SnapshotMsg, TeamPreset, TickInputs } from '@bf/shared';
import { clientDataVersion } from '../gameData';
import { OrderedLag, parseLagParams } from './lagsim';

export const DEFAULT_SERVER_URL = 'ws://localhost:2567';
/** How long a dropped connection may keep trying to come back before the client gives up. */
export const RECONNECT_GIVE_UP_MS = 30_000;
const PING_EVERY_MS = 1000;

/** Server URL from `?server=`, then VITE_SERVER_URL, then the local default. */
export function serverUrl(search: string): string {
  return new URLSearchParams(search).get('server') || import.meta.env.VITE_SERVER_URL || DEFAULT_SERVER_URL;
}

/** Options for create/join: the data hash (the server refuses a mismatch) and the optional name. */
const joinOptions = (name?: string) => ({ dataVersion: clientDataVersion(), ...(name ? { name } : {}) });

export interface NetEvents {
  lobby: LobbyMsg; seat: SeatMsg; start: MatchStart;
  tick: TickInputs; checksum: ChecksumMsg; snapshot: SnapshotMsg; results: ResultsMsg; bracket: BracketMsg;
}
type MatchType = 'tick' | 'checksum' | 'snapshot';
const MATCH_TYPES: readonly MatchType[] = ['tick', 'checksum', 'snapshot'];
const BACKLOG_MAX = 600;

type Listener = (payload: any) => void;

/**
 * Thin wrapper over a Colyseus room: typed message listeners, the latest lobby/seat/start, ping, connection state and
 * optional `?lag=` injection. Match messages that arrive while no scene is listening (the lobby -> match scene hop)
 * are kept in a bounded backlog that the match scene drains.
 */
export class NetClient {
  seat: number | null = null;
  /** Every seat this connection owns, by local player (index 0 = P1 on this machine, 1 = P2). */
  seats: number[] = [];
  lobby: LobbyMsg | null = null;
  started: MatchStart | null = null;
  /** The server's result of the current match, once it has ended. Cleared when the room returns to the lobby. */
  results: ResultsMsg | null = null;
  /** The bracket while the room plays a tournament, and when it arrived (performance.now). Cleared when the room returns to the lobby. */
  bracket: BracketMsg | null = null;
  bracketAt = 0;
  /** Round-trip time in ms (SDK ping, plus the simulated lag in both directions when `?lag=` is on). */
  rtt = 0;
  connected = true;
  /** True once the room has ended for good (left, kicked, or reconnection failed). */
  closed = false;

  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly backlog: { type: MatchType; payload: unknown }[] = [];
  /** `?lag=`: one ordered, lossless stream for everything the server sends; one lossy ordered stream for inputs. */
  private readonly down: OrderedLag | null;
  private readonly extraRtt: number;
  private readonly pingTimer: ReturnType<typeof setInterval>;
  private readonly conn = new Set<() => void>();
  private readonly sendInputWrapped: (m: ClientInput) => void;

  private constructor(readonly room: Room, search: string) {
    const lag = parseLagParams(search);
    this.down = lag ? new OrderedLag(lag, Math.random, false) : null;
    this.extraRtt = lag ? lag.latencyMs * 2 : 0;
    this.sendInputWrapped = lag ? new OrderedLag(lag, Math.random, true).wrap((m: ClientInput) => this.room.send('input', m)) : (m) => this.room.send('input', m);

    room.reconnection.maxRetries = 40;
    room.reconnection.maxDelay = 2000;
    room.reconnection.minUptime = 0;

    for (const type of ['lobby', 'seat', 'start', 'tick', 'checksum', 'snapshot', 'results', 'bracket'] as const) {
      const deliver = (payload: unknown) => this.dispatch(type, payload);
      room.onMessage(type, this.down ? this.down.wrap(deliver) : deliver);
    }
    room.onDrop(() => { this.connected = false; this.emitConn(); });
    room.onReconnect(() => { this.connected = true; this.emitConn(); });
    room.onLeave(() => { this.connected = false; this.closed = true; this.emitConn(); });
    // first measurement right away (the clock and the lead target need an rtt), then once a second
    const ping = () => room.ping((ms) => { this.rtt = ms + this.extraRtt; });
    ping();
    this.pingTimer = setInterval(ping, PING_EVERY_MS);
  }

  static async host(url: string, search: string, name?: string): Promise<NetClient> {
    return new NetClient(await new Client(url).create('match', joinOptions(name)), search);
  }

  static async join(url: string, search: string, code: string, name?: string): Promise<NetClient> {
    return new NetClient(await new Client(url).joinById(code, joinOptions(name)), search);
  }

  get code(): string { return this.room.roomId; }

  on<K extends keyof NetEvents>(type: K, fn: (m: NetEvents[K]) => void): () => void {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(fn);
    return () => { set.delete(fn); };
  }

  /** Called whenever `connected` or `closed` changes. */
  onConnection(fn: () => void): () => void {
    this.conn.add(fn);
    return () => { this.conn.delete(fn); };
  }

  /** Match messages received while nothing was listening for them, oldest first. Empties the backlog. */
  drainBacklog(): { type: MatchType; payload: unknown }[] {
    return this.backlog.splice(0);
  }

  send(type: 'pick', payload: { defId: string; local?: number }): void;
  send(type: 'ready', payload: { ready: boolean; local?: number }): void;
  send(type: 'team', payload: { team: number; local?: number }): void;
  send(type: 'addLocal', payload: { defId?: string }): void;
  send(type: 'removeLocal'): void;
  send(type: 'addBot', payload?: { defId?: string }): void;
  send(type: 'begin'): void;
  send(type: 'fill', payload: Record<string, never>): void;
  send(type: 'preset', payload: { preset: TeamPreset }): void;
  send(type: 'rules', payload: { rules: Partial<ArenaRules> }): void;
  send(type: 'botDifficulty', payload: { difficulty: BotDifficulty }): void;
  send(type: 'removeBot', payload: { seat: number }): void;
  send(type: 'botPick', payload: { seat: number; defId: string }): void;
  send(type: 'randomBots', payload: Record<string, never>): void;
  send(type: 'rematch'): void;
  send(type: 'coop', payload: { difficulty: Difficulty | null }): void;
  send(type: 'tourney', payload: { side: TourneySide | null }): void;
  send(type: string, payload?: unknown): void {
    if (!this.closed) this.room.send(type, payload ?? {});
  }

  /** `local`: which of this connection's seats the input is for (0 = its first). */
  sendInput(m: ClientInput, local = 0): void {
    if (!this.closed && this.connected) this.sendInputWrapped(local ? { ...m, local } : m);
  }

  leave(): void {
    clearInterval(this.pingTimer);
    this.closed = true;
    void this.room.leave(true).catch(() => { /* already gone */ });
  }

  private dispatch(type: keyof NetEvents, payload: unknown): void {
    if (type === 'lobby') {
      this.lobby = payload as LobbyMsg;
      // rematch: the room is a lobby again, so the last match is over for this client too
      if (this.lobby.phase === 'lobby' && (this.started || this.results || this.bracket)) { this.started = null; this.bracket = null; this.results = null; this.backlog.length = 0; }
    } else if (type === 'results') this.results = payload as ResultsMsg;
    else if (type === 'seat') {
      const m = payload as SeatMsg;
      this.seat = m.seat;
      this.seats = Array.isArray(m.seats) && m.seats.length > 0 ? m.seats : [m.seat];
    }
    else if (type === 'bracket') { this.bracket = payload as BracketMsg; this.bracketAt = performance.now(); }
    else if (type === 'start') { this.started = payload as MatchStart; this.backlog.length = 0; } // what is left is an older match's
    const set = this.listeners.get(type);
    if (set && set.size > 0) { for (const fn of [...set]) fn(payload); return; }
    if ((MATCH_TYPES as readonly string[]).includes(type) && this.backlog.length < BACKLOG_MAX) this.backlog.push({ type: type as MatchType, payload });
  }

  private emitConn(): void {
    if (this.closed) clearInterval(this.pingTimer);
    for (const fn of [...this.conn]) fn();
  }
}
