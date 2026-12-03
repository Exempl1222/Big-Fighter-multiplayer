import { describe, expect, it } from 'vitest';
import { TickStats } from '../src/tickstats';

describe('TickStats', () => {
  it('reports count, mean, p95 and max over recorded tick durations', () => {
    const s = new TickStats();
    for (let i = 1; i <= 100; i++) s.record(i / 10); // 0.1 .. 10 ms
    const r = s.summary();
    expect(r.count).toBe(100);
    expect(r.maxMs).toBe(10);
    expect(r.p95Ms).toBe(9.5);
    expect(r.meanMs).toBeCloseTo(5.05, 5);
  });

  it('is bounded and empty-safe', () => {
    const s = new TickStats(10);
    expect(s.summary()).toEqual({ count: 0, meanMs: 0, p95Ms: 0, maxMs: 0 });
    for (let i = 0; i < 25; i++) s.record(1);
    expect(s.summary().count).toBe(10);
  });
});
