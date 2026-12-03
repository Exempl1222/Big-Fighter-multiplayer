import { Client, type Room } from '@colyseus/sdk';
import type { ChecksumMsg, ClientInput, LobbyMsg, MatchStart, SnapshotMsg, TickInputs } from '@bf/shared';
import { LagSim, parseLagParams } from './lagsim';

export const DEFAULT_SERVER_URL = 'ws://localhost:2567';
/** How long a dropped connection may keep trying to come back before the client gives up. */
export const RECONNECT_GIVE_UP_MS = 30_000;
const PING_EVERY_MS = 1000;

/** Server URL from `?server=`, then VITE_SERVER_URL, then the local default. */
export function serverUrl(search: string): string {
  return new URLSearchParams(search).get('server') || import.meta.env.VITE_SERVER_URL || DEFAULT_SERVER_URL;
}

export interface NetEvents {
  lobby: LobbyMsg; seat: { seat: number }; start: MatchStart;
  tick: TickInputs; checksum: ChecksumMsg; snapshot: SnapshotMsg;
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
  lobby: LobbyMsg | null = null;
  started: MatchStart | null = null;
  /** Round-trip time in ms (SDK ping, plus the simulated lag in both directions when `?lag=` is on). */
  rtt = 0;
  connected = true;
  /** True once the room has ended for good (left, kicked, or reconnection failed). */
  closed = false;

  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly backlog: { type: MatchType; payload: unknown }[] = [];
  private readonly lag: LagSim | null;
  private readonly extraRtt: number;
  private readonly pingTimer: ReturnType<typeof setInterval>;
  private readonly conn = new Set<() => void>();
  private readonly sendInputWrapped: (m: ClientInput) => void;

  private constructor(readonly room: Room, search: string) {
    const lag = parseLagParams(search);
    this.lag = lag ? new LagSim(lag, Math.random) : null;
    this.extraRtt = lag ? lag.latencyMs * 2 : 0;
    this.sendInputWrapped = this.lag ? this.lag.wrap((m: ClientInput) => this.room.send('input', m)) : (m) => this.room.send('input', m);

    room.reconnection.maxRetries = 40;
    room.reconnection.maxDelay = 2000;
    room.reconnection.minUptime = 0;

    for (const type of ['lobby', 'seat', 'start', 'tick', 'checksum', 'snapshot'] as const) {
      const isMatch = (MATCH_TYPES as readonly string[]).includes(type);
      const deliver = (payload: unknown) => this.dispatch(type, payload);
      const handler = isMatch && this.lag ? this.lag.wrap(deliver) : deliver;
      room.onMessage(type, handler);
    }
    room.onDrop(() => { this.connected = false; this.emitConn(); });
    room.onReconnect(() => { this.connected = true; this.emitConn(); });
    room.onLeave(() => { this.connected = false; this.closed = true; this.emitConn(); });
    this.pingTimer = setInterval(() => room.ping((ms) => { this.rtt = ms + this.extraRtt; }), PING_EVERY_MS);
  }

  static async host(url: string, search: string, name?: string): Promise<NetClient> {
    return new NetClient(await new Client(url).create('match', name ? { name } : {}), search);
  }

  static async join(url: string, search: string, code: string, name?: string): Promise<NetClient> {
    return new NetClient(await new Client(url).joinById(code, name ? { name } : {}), search);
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

  send(type: 'pick', payload: { defId: string }): void;
  send(type: 'ready', payload: { ready: boolean }): void;
  send(type: 'team', payload: { team: number }): void;
  send(type: 'addBot', payload?: { defId?: string }): void;
  send(type: 'begin'): void;
  send(type: string, payload?: unknown): void {
    if (!this.closed) this.room.send(type, payload ?? {});
  }

  sendInput(m: ClientInput): void {
    if (!this.closed && this.connected) this.sendInputWrapped(m);
  }

  leave(): void {
    clearInterval(this.pingTimer);
    this.closed = true;
    void this.room.leave(true).catch(() => { /* already gone */ });
  }

  private dispatch(type: keyof NetEvents, payload: unknown): void {
    if (type === 'lobby') this.lobby = payload as LobbyMsg;
    else if (type === 'seat') this.seat = (payload as { seat: number }).seat;
    else if (type === 'start') this.started = payload as MatchStart;
    const set = this.listeners.get(type);
    if (set && set.size > 0) { for (const fn of [...set]) fn(payload); return; }
    if ((MATCH_TYPES as readonly string[]).includes(type) && this.backlog.length < BACKLOG_MAX) this.backlog.push({ type: type as MatchType, payload });
  }

  private emitConn(): void {
    if (this.closed) clearInterval(this.pingTimer);
    for (const fn of [...this.conn]) fn();
  }
}
