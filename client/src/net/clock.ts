import { TICK_HZ, TICK_MS } from '@bf/shared';

/**
 * Estimates the server's tick for RollbackClient.stepsFor: the newest TickInputs tick seen, extrapolated by the
 * wall time since it arrived, plus one-way latency (rtt / 2), because that tick was already old when it got here.
 * Same formula the soak test uses (`lastSeen + oneWayTicks`).
 */
export class ServerClock {
  private tick = -1;
  private at: number | null = null;

  /** Before the first TickInputs: count from the moment the match started. */
  anchor(nowMs: number): void {
    if (this.at === null) this.at = nowMs;
  }

  /** A TickInputs (or snapshot) for `tick` arrived at `nowMs`. Only newer ticks move the anchor. */
  seen(tick: number, nowMs: number): void {
    if (tick <= this.tick) return;
    this.tick = tick;
    this.at = nowMs;
  }

  estimate(nowMs: number, rttMs: number): number {
    const elapsed = this.at === null ? 0 : Math.max(0, nowMs - this.at) / TICK_MS;
    return Math.max(0, this.tick) + elapsed + (rttMs * TICK_HZ) / 2000;
  }
}

/**
 * ORs buttons into the frame handed to tickLocal until a call actually advances the world, so a short tap is not
 * lost while the client is stalled (tickLocal overwrites the same target tick's input when it does not advance).
 */
export class TapAccumulator {
  private pending = 0;

  frame(read: number): number {
    this.pending |= read;
    return this.pending;
  }

  commit(advanced: boolean): void {
    if (advanced) this.pending = 0;
  }
}
