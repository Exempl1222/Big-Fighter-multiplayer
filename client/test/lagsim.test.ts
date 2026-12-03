import { describe, it, expect, vi, afterEach } from 'vitest';
import { LagSim, parseLagParams } from '../src/net/lagsim';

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

describe('LagSim', () => {
  afterEach(() => vi.useRealTimers());

  it('with loss 0 delivers in order after the latency', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    const sim = new LagSim({ latencyMs: 100, jitterMs: 0, loss: 0 }, () => 0.5);
    const send = sim.wrap<number>((m) => got.push(m));
    send(1); vi.advanceTimersByTime(10); send(2); vi.advanceTimersByTime(10); send(3);
    vi.advanceTimersByTime(79);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(2);
    expect(got).toEqual([1]);
    vi.advanceTimersByTime(100);
    expect(got).toEqual([1, 2, 3]);
  });

  it('with jitter, delivery falls within latency +- jitter', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    const sim = new LagSim({ latencyMs: 100, jitterMs: 30, loss: 0 }, () => 0); // rand 0 -> -jitter
    sim.wrap<number>((m) => got.push(m))(1);
    vi.advanceTimersByTime(69); expect(got).toEqual([]);
    vi.advanceTimersByTime(2); expect(got).toEqual([1]);
  });

  it('upper jitter bound: rand ~1 delivers at latency + jitter', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    const sim = new LagSim({ latencyMs: 100, jitterMs: 30, loss: 0 }, () => 0.999999);
    sim.wrap<number>((m) => got.push(m))(1);
    vi.advanceTimersByTime(125); expect(got).toEqual([]);
    vi.advanceTimersByTime(6); expect(got).toEqual([1]);
  });

  it('drops a message when rand < loss', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    const sim = new LagSim({ latencyMs: 10, jitterMs: 0, loss: 0.5 }, () => 0.1);
    sim.wrap<number>((m) => got.push(m))(1);
    vi.advanceTimersByTime(100);
    expect(got).toEqual([]);
  });
});
