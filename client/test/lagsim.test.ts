import { describe, it, expect, vi, afterEach } from 'vitest';
import { OrderedLag, parseLagParams, type LagParams } from '../src/net/lagsim';

describe('parseLagParams', () => {
  it('returns null when absent', () => {
    expect(parseLagParams('')).toBeNull();
    expect(parseLagParams('?scene=rig')).toBeNull();
  });
  it('parses lag, jitter, loss', () => {
    expect(parseLagParams('?lag=150&jitter=30&loss=0.02')).toEqual({ latencyMs: 150, jitterMs: 30, loss: 0.02 });
    expect(parseLagParams('?lag=80')).toEqual({ latencyMs: 80, jitterMs: 0, loss: 0 });
  });
  it('clamps to 0..1000 ms and 0..0.5 loss', () => {
    expect(parseLagParams('?lag=5000&jitter=-4&loss=0.9')).toEqual({ latencyMs: 1000, jitterMs: 0, loss: 0.5 });
  });
  it('treats junk as 0', () => {
    expect(parseLagParams('?lag=abc')).toEqual({ latencyMs: 0, jitterMs: 0, loss: 0 });
  });
});

describe('OrderedLag', () => {
  afterEach(() => vi.useRealTimers());
  const mk = (p: LagParams, rand: () => number, lossy = false) => new OrderedLag(p, rand, lossy, () => Date.now());
  const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]!; };

  it('delivers in order after the latency', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    const send = mk({ latencyMs: 100, jitterMs: 0, loss: 0 }, () => 0.5).wrap<number>((m) => got.push(m));
    send(1); vi.advanceTimersByTime(10); send(2); vi.advanceTimersByTime(10); send(3);
    vi.advanceTimersByTime(79);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(2);
    expect(got).toEqual([1]);
    vi.advanceTimersByTime(100);
    expect(got).toEqual([1, 2, 3]);
  });

  it('with jitter, delivery falls within latency +- jitter (lower bound)', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    mk({ latencyMs: 100, jitterMs: 30, loss: 0 }, () => 0).wrap<number>((m) => got.push(m))(1); // rand 0 -> -jitter
    vi.advanceTimersByTime(69); expect(got).toEqual([]);
    vi.advanceTimersByTime(2); expect(got).toEqual([1]);
  });

  it('upper jitter bound: rand ~1 delivers at latency + jitter', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    mk({ latencyMs: 100, jitterMs: 30, loss: 0 }, () => 0.999999).wrap<number>((m) => got.push(m))(1);
    vi.advanceTimersByTime(125); expect(got).toEqual([]);
    vi.advanceTimersByTime(6); expect(got).toEqual([1]);
  });

  it('never reorders under jitter, across message types sharing one stream', () => {
    vi.useFakeTimers();
    const got: string[] = [];
    // first message draws +jitter (130 ms), the next two draw -jitter (70 ms): without ordering they would overtake it
    const lag = mk({ latencyMs: 100, jitterMs: 30, loss: 0 }, seq(1, 0, 0));
    const tick = lag.wrap<string>((m) => got.push(`tick:${m}`));
    const snapshot = lag.wrap<string>((m) => got.push(`snapshot:${m}`));
    const start = lag.wrap<string>((m) => got.push(`start:${m}`));
    snapshot('a'); tick('b'); start('c');
    vi.advanceTimersByTime(129); expect(got).toEqual([]);
    vi.advanceTimersByTime(5);
    expect(got).toEqual(['snapshot:a', 'tick:b', 'start:c']);
  });

  it('downstream (not lossy) never drops, even at the maximum loss setting', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    const send = mk({ latencyMs: 10, jitterMs: 0, loss: 0.5 }, () => 0.1, false).wrap<number>((m) => got.push(m));
    for (let i = 0; i < 20; i++) send(i);
    vi.advanceTimersByTime(100);
    expect(got).toHaveLength(20);
  });

  it('upstream (lossy) drops a message when rand < loss, and keeps the rest in order', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    const send = mk({ latencyMs: 10, jitterMs: 0, loss: 0.5 }, seq(0.1, 0.9, 0.5, 0.9, 0.5), true).wrap<number>((m) => got.push(m));
    send(1); send(2); send(3);
    vi.advanceTimersByTime(100);
    expect(got).toEqual([2, 3]);
  });
});
