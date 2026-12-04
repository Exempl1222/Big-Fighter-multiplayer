/** Bounded record of server tick durations (ms), for the netload exit test. */
export interface TickSummary { count: number; meanMs: number; p95Ms: number; maxMs: number }

export class TickStats {
  private readonly ms: number[] = [];

  constructor(private readonly cap = 200_000) {}

  record(ms: number): void {
    if (this.ms.length < this.cap) this.ms.push(ms);
  }

  summary(): TickSummary {
    const n = this.ms.length;
    if (n === 0) return { count: 0, meanMs: 0, p95Ms: 0, maxMs: 0 };
    const sorted = [...this.ms].sort((a, b) => a - b);
    const sum = sorted.reduce((a, b) => a + b, 0);
    return { count: n, meanMs: sum / n, p95Ms: sorted[Math.ceil(0.95 * n) - 1]!, maxMs: sorted[n - 1]! };
  }
}

/** Process-wide instance written by MatchRoom.pump and printed by main.ts when netload writes "stats" to its stdin. */
export const tickStats = new TickStats();

/** Wall-clock marks (Date.now()) the netload tool reads: when the server last accepted a reconnection. */
export const marks: { rejoinAt: number | null } = { rejoinAt: null };
