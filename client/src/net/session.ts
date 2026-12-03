import type { ChecksumMsg, SimEvent, SnapshotMsg, TickInputs, World } from '@bf/shared';
import { KoAnnouncer, outcomeOf, type Outcome } from './outcome';
import { EventDedupe, Smoother } from './smooth';

/** The slice of RollbackClient the session uses (so tests can fake it). */
export interface RollbackLike {
  readonly world: World;
  readonly confirmedWorld: World;
  readonly confirmedTick: number;
  onTickInputs(m: TickInputs): void;
  onChecksum(m: ChecksumMsg): void;
  onSnapshot(m: SnapshotMsg): void;
  reconcile(): unknown;
}

export type NetMsg =
  | { type: 'tick'; payload: TickInputs }
  | { type: 'checksum'; payload: ChecksumMsg }
  | { type: 'snapshot'; payload: SnapshotMsg };

export interface FxEvent { event: SimEvent; world: World }

export interface SessionOut {
  /** Cosmetic events not seen before (may come from predicted ticks). */
  fx: FxEvent[];
  /** KO toasts, from the CONFIRMED world only. */
  kos: string[];
  /** Set once, the first time the CONFIRMED world is over. */
  outcome: Outcome | null;
  /** Server ticks seen in these messages (for the clock). */
  seenTicks: number[];
}

/**
 * Everything that happens after server messages arrive, without Phaser: apply them to the RollbackClient,
 * reconcile, feed the smoother with sim-position corrections, de-duplicate cosmetic events, and read the
 * confirmed-only KO / outcome. After a reconnect (`beginResync`) the next snapshot replaces the client with a
 * fresh one; that jump is not smoothed (spawn -> snapshot is not a correction).
 */
export class MatchSession<R extends RollbackLike = RollbackLike> {
  rb: R;
  smoother = new Smoother();
  private readonly dedupe = new EventDedupe();
  private readonly kos = new KoAnnouncer();
  private ended = false;
  private resyncing = false;
  /** Rebuilds of the predicted present from the confirmed state, and the ticks re-simulated by them (netload reads these). */
  readonly counters = { rebuilds: 0, resimTicks: 0 };

  constructor(private readonly make: () => R) {
    this.rb = make();
  }

  get isResyncing(): boolean { return this.resyncing; }
  get isEnded(): boolean { return this.ended; }

  /** The server resent `start` after a reconnect: ignore ticks until its snapshot arrives. */
  beginResync(): void { this.resyncing = true; }

  process(msgs: readonly NetMsg[]): SessionOut {
    const out: SessionOut = { fx: [], kos: [], outcome: null, seenTicks: [] };
    let skipSmoothing = false;
    for (const m of msgs) {
      if (m.type === 'tick') {
        if (this.resyncing) continue;
        out.seenTicks.push(m.payload.tick);
        this.rb.onTickInputs(m.payload);
      } else if (m.type === 'checksum') {
        if (!this.resyncing) this.rb.onChecksum(m.payload);
      } else {
        if (this.resyncing) {
          this.rb = this.make();
          this.resyncing = false;
          this.smoother = new Smoother();
          skipSmoothing = true;
        }
        out.seenTicks.push(m.payload.tick);
        this.rb.onSnapshot(m.payload);
      }
    }
    const old = this.rb.world;
    const before = old.fighters.map((f) => ({ x: f.x, y: f.y, z: f.z }));
    this.rb.reconcile();
    const now = this.rb.world;
    if (now !== old) {
      this.counters.rebuilds++;
      this.counters.resimTicks += Math.max(0, now.tick - this.rb.confirmedTick);
      if (!skipSmoothing) {
        now.fighters.forEach((f, i) => {
          const b = before[i];
          if (b && (b.x !== f.x || b.y !== f.y || b.z !== f.z)) this.smoother.correct(String(f.id), b, f);
        });
      }
      this.feed(now.tick, now, now, out);
    }
    const c = this.rb.confirmedWorld;
    this.feed(c.tick, c, now, out);
    out.kos.push(...this.kos.fresh(c));
    const oc = outcomeOf(c);
    if (oc && !this.ended) { this.ended = true; out.outcome = oc; }
    return out;
  }

  /** Events of the predicted present after a local tickLocal step. */
  predicted(): FxEvent[] {
    const w = this.rb.world;
    const out: SessionOut = { fx: [], kos: [], outcome: null, seenTicks: [] };
    this.feed(w.tick, w, w, out);
    return out.fx;
  }

  private feed(tick: number, from: World, at: World, out: SessionOut): void {
    for (const event of this.dedupe.acceptTick(tick, from.events)) out.fx.push({ event, world: at });
  }
}
