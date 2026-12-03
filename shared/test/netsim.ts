import { createRng } from '../src';

/**
 * Test-only deterministic link: each message is delivered latencyMs +- jitterMs after `at` (simulated ms), or
 * dropped with probability `loss`. `{ reliable: true }` models a reliable ordered stream (WebSocket/TCP):
 * never dropped, and never delivered before an earlier reliable message to the same destination `to` (one ordered stream per connection).
 */
export class NetSim {
  private readonly rng;
  private q: { at: number; seq: number; run: () => void }[] = [];
  private seq = 0;
  private readonly lastReliableAt = new Map<unknown, number>();
  constructor(private readonly opts: { latencyMs: number; jitterMs: number; loss: number; seed: number }) {
    this.rng = createRng(opts.seed);
  }

  send<T>(at: number, deliver: (m: T) => void, m: T, o: { reliable?: boolean; to?: unknown } = {}): void {
    const lost = this.rng.next() < this.opts.loss; // always draw, so the stream does not depend on `reliable`
    const jitter = (this.rng.next() * 2 - 1) * this.opts.jitterMs;
    if (lost && !o.reliable) return;
    let when = at + Math.max(0, this.opts.latencyMs + jitter);
    if (o.reliable) { when = Math.max(when, this.lastReliableAt.get(o.to) ?? 0); this.lastReliableAt.set(o.to, when); }
    this.q.push({ at: when, seq: this.seq++, run: () => deliver(m) });
  }

  /** Deliver everything due at or before nowMs, in (time, send) order. */
  advance(nowMs: number): void {
    const due = this.q.filter((e) => e.at <= nowMs).sort((a, b) => a.at - b.at || a.seq - b.seq);
    if (due.length === 0) return;
    this.q = this.q.filter((e) => e.at > nowMs);
    for (const e of due) e.run();
  }
}
