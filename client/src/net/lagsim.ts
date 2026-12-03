export interface LagParams { latencyMs: number; jitterMs: number; loss: number }

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);

/** `?lag=150&jitter=30&loss=0.02` -> params (lag clamped 0..1000 ms, jitter 0..1000 ms, loss 0..0.5); null when no `lag`/`jitter`/`loss` present. */
export function parseLagParams(search: string): LagParams | null {
  const q = new URLSearchParams(search);
  if (!q.has('lag') && !q.has('jitter') && !q.has('loss')) return null;
  const num = (k: string) => Number(q.get(k) ?? 0);
  return {
    latencyMs: clamp(num('lag'), 0, 1000),
    jitterMs: clamp(num('jitter'), 0, 1000),
    loss: clamp(num('loss'), 0, 0.5),
  };
}

/**
 * Lag injection for one direction of a connection, shaped like a WebSocket/TCP stream: every message wrapped by the same
 * instance goes through ONE ordered stream (latency +- jitter, but never reordered: jitter shows up as head-of-line delay),
 * so messages of different types keep their relative order (a tick cannot overtake the snapshot sent before it).
 * Downstream (server -> client) streams are lossless; only the upstream stream (client -> server inputs, which carry
 * redundant frames) is `lossy`, where a message is dropped when rand < loss.
 */
export class OrderedLag {
  private readonly queue: { ready: boolean; run: () => void }[] = [];
  private lastAt = 0;

  constructor(
    private readonly opts: LagParams, private readonly rand: () => number, private readonly lossy: boolean,
    private readonly now: () => number = () => performance.now(),
  ) {}

  wrap<T>(deliver: (m: T) => void): (m: T) => void {
    return (m: T) => {
      if (this.lossy && this.rand() < this.opts.loss) return;
      const now = this.now();
      const at = Math.max(this.lastAt, now + Math.max(0, this.opts.latencyMs + (this.rand() * 2 - 1) * this.opts.jitterMs));
      this.lastAt = at;
      const item = { ready: false, run: () => deliver(m) };
      this.queue.push(item);
      // the queue (not timer resolution) decides delivery order
      setTimeout(() => { item.ready = true; this.flush(); }, at - now);
    };
  }

  private flush(): void {
    while (this.queue[0]?.ready) this.queue.shift()!.run();
  }
}
