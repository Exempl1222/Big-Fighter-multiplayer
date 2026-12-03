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

/** Client-side lag injection for manual testing: wrap a delivery callback to delay (and maybe drop) each message by one-way
 *  latency +- jitter via setTimeout. Wrap both the send and receive callbacks to delay both directions. Not order-preserving under jitter. */
export class LagSim {
  constructor(private readonly opts: LagParams, private readonly rand: () => number) {}

  wrap<T>(deliver: (m: T) => void): (m: T) => void {
    return (m: T) => {
      if (this.rand() < this.opts.loss) return;
      const delay = Math.max(0, this.opts.latencyMs + (this.rand() * 2 - 1) * this.opts.jitterMs);
      setTimeout(() => deliver(m), delay);
    };
  }
}
