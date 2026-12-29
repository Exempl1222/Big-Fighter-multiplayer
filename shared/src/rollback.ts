import { TICK_HZ } from './constants';
import type { CampaignDef } from './campaign';
import { createMatchWorld } from './match';
import {
  CHECKSUM_EVERY, DEFAULT_INPUT_DELAY, LEAD_MARGIN_TICKS, REDUNDANT_INPUTS, SNAPSHOT_EVERY,
  type ChecksumMsg, type ClientInput, type MatchStart, type SnapshotMsg, type TickInputs,
} from './net';
import type { StageDef } from './schema';
import { checksumWorld, restoreWorld, snapshotWorld, type CharacterRegistry } from './snapshot';
import { step, type World } from './world';

const DEFAULT_MAX_ROLLBACK = 20;
/** TickInputs / checksums further than this past confirmedTick are dropped (bounds memory; the next snapshot recovers). */
const MAX_PENDING_TICKS = 300;
/** Confirmed inputs and own checksums kept behind confirmedTick, so an older snapshot can be replayed forward. */
const HISTORY_TICKS = 2 * SNAPSHOT_EVERY;

const sameInputs = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * GGPO-style client prediction against the authoritative ServerMatch (tick convention: see net.ts).
 *
 * Two worlds: `confirmedWorld` at `confirmedTick` is advanced only by server TickInputs (or replaced by a
 * snapshot); `world` is the predicted present. A remote seat is predicted to repeat its last confirmed input;
 * my own seat(s) use what I recorded with tickLocal / tickLocals. When a confirmed tick differs from what the present used,
 * reconcile() rebuilds the present from the confirmed state and re-predicts up to the present tick.
 * With no local seats it only watches. Pure: no clocks or I/O; the owner calls tickLocal per fixed step (stepsFor times), the on* handlers as
 * messages arrive, then reconcile().
 */
export class RollbackClient {
  readonly stats = { rollbacks: 0, maxDepth: 0, mismatches: 0 };
  private present: World;
  private confirmed: World;
  private readonly seats: number;
  private readonly maxRollback: number;
  private readonly inputDelay: number;
  /** My recorded input by seat, then by tick (one entry per local seat: two players can share a browser). */
  private readonly mine = new Map<number, Map<number, number>>();
  private readonly mySeats: readonly number[];
  /** Inputs the present world used, for ticks in (confirmedTick, world.tick]. */
  private readonly predicted = new Map<number, number[]>();
  /** Confirmed inputs not yet applied (ticks > confirmedTick, waiting for a gap to fill). */
  private readonly pending = new Map<number, number[]>();
  /** Applied confirmed inputs, ticks in (confirmedTick - HISTORY_TICKS, confirmedTick]. */
  private readonly history = new Map<number, number[]>();
  private readonly ownSums = new Map<number, number>();
  private readonly serverSums = new Map<number, number>();
  private lastConfirmed: number[];
  private dirtyFrom: number | null = null;
  private mismatchTick: number | null = null;

  constructor(
    start: MatchStart, mySeat: number | readonly number[], private readonly stage: StageDef,
    private readonly registry: CharacterRegistry, opts: { maxRollback?: number; inputDelay?: number; campaign?: CampaignDef } = {},
  ) {
    this.confirmed = createMatchWorld(start, stage, registry, opts.campaign);
    this.present = this.restore(this.confirmed);
    this.seats = this.confirmed.fighters.length;
    this.mySeats = typeof mySeat === 'number' ? [mySeat] : [...mySeat];
    if (new Set(this.mySeats).size !== this.mySeats.length) throw new Error(`bad local seats ${this.mySeats.join(',')}`);
    for (const s of this.mySeats) {
      if (!Number.isInteger(s) || s < 0 || s >= this.seats) throw new Error(`no seat ${s}`);
      this.mine.set(s, new Map());
    }
    this.maxRollback = opts.maxRollback ?? DEFAULT_MAX_ROLLBACK;
    this.inputDelay = opts.inputDelay ?? DEFAULT_INPUT_DELAY;
    this.lastConfirmed = new Array<number>(this.seats).fill(0);
  }

  /** Predicted present. Replaced (not mutated) by reconcile(): re-read it after every reconcile. */
  get world(): World { return this.present; }
  /** Server-confirmed state at confirmedTick. Read-only for owners (e.g. confirmed-only KO banner). */
  get confirmedWorld(): World { return this.confirmed; }
  get confirmedTick(): number { return this.confirmed.tick; }
  /** A server checksum disagreed with the confirmed state; cleared by adopting a snapshot at or after that tick. */
  get needsSnapshot(): boolean { return this.mismatchTick !== null; }

  /** Record my input for tick world.tick + 1 + inputDelay, step the present once (unless stalled: more than
   *  maxRollback ahead of confirmedTick), and return the last REDUNDANT_INPUTS frames to send. Single local seat. */
  tickLocal(frame: number): ClientInput {
    return this.tickLocals([frame])[0]!;
  }

  /** tickLocal for every local seat at once: `frames[i]` is the input of the i-th seat given to the constructor.
   *  Returns one ClientInput per local seat, in the same order. */
  tickLocals(frames: readonly number[]): ClientInput[] {
    const target = this.present.tick + 1 + this.inputDelay;
    this.mySeats.forEach((s, i) => this.mine.get(s)!.set(target, Math.trunc(frames[i] ?? 0) & 127));
    if (this.present.tick - this.confirmed.tick < this.maxRollback) this.advancePresent();
    const fromTick = Math.max(1, target - REDUNDANT_INPUTS + 1);
    return this.mySeats.map((s) => {
      const mine = this.mine.get(s)!;
      const out: number[] = [];
      for (let t = fromTick; t <= target; t++) out.push(mine.get(t) ?? 0);
      for (const t of mine.keys()) if (t < fromTick && t <= this.confirmed.tick) mine.delete(t);
      return { fromTick, frames: out };
    });
  }

  onTickInputs(m: TickInputs): void {
    if (m.tick <= this.confirmed.tick || m.tick > this.confirmed.tick + MAX_PENDING_TICKS) return;
    this.pending.set(m.tick, Array.from({ length: this.seats }, (_, i) => m.inputs[i] ?? 0));
    this.applyPending();
  }

  /** Step the confirmed world through every contiguous pending tick; mark a rollback where the present guessed wrong. */
  private applyPending(): void {
    for (let t = this.confirmed.tick + 1; ; t++) {
      const inputs = this.pending.get(t);
      if (!inputs) break;
      this.pending.delete(t);
      this.stepConfirmed(inputs);
      this.lastConfirmed = inputs;
      const p = this.predicted.get(t);
      this.predicted.delete(t);
      if (!p || !sameInputs(p, inputs)) this.markDirty(t); // !p: the present is behind confirmed (jump forward)
    }
  }

  onChecksum(m: ChecksumMsg): void {
    if (m.tick > this.confirmed.tick) {
      if (m.tick <= this.confirmed.tick + MAX_PENDING_TICKS) this.serverSums.set(m.tick, m.sum);
      return;
    }
    const own = this.ownSums.get(m.tick);
    if (own !== undefined) this.compareSum(m.tick, m.sum, own);
  }

  /** Adopt when m.tick >= confirmedTick, or when a mismatch is pending and the snapshot is at or after it
   *  (older confirmed inputs are replayed on top). A snapshot identical to the confirmed state changes nothing. */
  onSnapshot(m: SnapshotMsg): void {
    const old = this.confirmed.tick;
    if (m.tick < old && (this.mismatchTick === null || m.tick < this.mismatchTick)) return;
    if (m.tick < old) for (let t = m.tick + 1; t <= old; t++) if (!this.history.has(t)) return; // cannot replay
    const w = restoreWorld(m.snap, this.stage, this.registry);
    if (m.tick === old && this.mismatchTick === null && checksumWorld(w) === checksumWorld(this.confirmed)) return;
    if (m.tick === old && this.mismatchTick === null) this.stats.mismatches++; // divergence the checksums missed
    if (this.mismatchTick !== null && m.tick >= this.mismatchTick) this.mismatchTick = null;
    this.confirmed = w;
    for (const t of this.ownSums.keys()) if (t <= m.tick) this.ownSums.delete(t);
    if (m.tick < old) {
      for (let t = m.tick + 1; t <= old; t++) this.stepConfirmed(this.history.get(t)!);
    } else {
      for (const map of [this.pending, this.serverSums, this.predicted]) for (const t of map.keys()) if (t <= m.tick) map.delete(t);
      if (m.tick > old) this.history.clear();
      // the restored input buffers end with the input each seat used at m.tick
      this.lastConfirmed = w.fighters.map((f) => f.input.toJSON().frames.at(-1) ?? 0);
      this.applyPending();
    }
    this.markDirty(m.tick + 1);
  }

  /** Rebuild the present from the confirmed state if anything differed. Returns how many present ticks were
   *  discarded (0 when nothing differed, or when the present was only behind and jumped forward). */
  reconcile(): { rolledBack: number } {
    if (this.dirtyFrom === null) return { rolledBack: 0 };
    const from = this.dirtyFrom;
    this.dirtyFrom = null;
    const oldTick = this.present.tick;
    const target = Math.max(oldTick, this.confirmed.tick);
    this.present = this.restore(this.confirmed);
    this.present.events = JSON.parse(JSON.stringify(this.confirmed.events)) as World['events'];
    this.predicted.clear();
    while (this.present.tick < target) this.advancePresent();
    const depth = Math.max(0, oldTick - from + 1);
    if (depth > 0) {
      this.stats.rollbacks++;
      this.stats.maxDepth = Math.max(this.stats.maxDepth, depth);
    }
    return { rolledBack: depth };
  }

  /** tickLocal calls for this fixed-step slot: keep world.tick ≈ server tick + one-way latency + LEAD_MARGIN_TICKS. */
  stepsFor(serverTickEstimate: number, rttMs: number): 0 | 1 | 2 {
    const target = serverTickEstimate + Math.ceil((rttMs * TICK_HZ) / 2000) + LEAD_MARGIN_TICKS;
    const d = this.present.tick - target;
    return d < -1 ? 2 : d > 1 ? 0 : 1;
  }

  private restore(w: World): World {
    return restoreWorld(snapshotWorld(w), this.stage, this.registry);
  }

  private advancePresent(): void {
    const t = this.present.tick + 1;
    const known = t <= this.confirmed.tick ? this.history.get(t) : this.pending.get(t);
    const inputs = known ?? this.lastConfirmed.map((v, i) => { const m = this.mine.get(i); return m ? m.get(t) ?? 0 : v; });
    if (t > this.confirmed.tick) this.predicted.set(t, inputs);
    step(this.present, inputs);
  }

  private stepConfirmed(inputs: number[]): void {
    step(this.confirmed, inputs);
    const t = this.confirmed.tick;
    this.history.set(t, inputs);
    this.history.delete(t - HISTORY_TICKS);
    if (t % CHECKSUM_EVERY !== 0) return;
    const own = checksumWorld(this.confirmed);
    this.ownSums.set(t, own);
    this.ownSums.delete(t - HISTORY_TICKS);
    const srv = this.serverSums.get(t);
    if (srv === undefined) return;
    this.serverSums.delete(t);
    this.compareSum(t, srv, own);
  }

  private compareSum(tick: number, server: number, own: number): void {
    if (server === own || this.mismatchTick !== null) return; // one count per divergence episode
    this.stats.mismatches++;
    this.mismatchTick = tick;
  }

  private markDirty(tick: number): void {
    this.dirtyFrom = this.dirtyFrom === null ? tick : Math.min(this.dirtyFrom, tick);
  }
}
