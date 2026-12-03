import { describe, expect, test } from 'vitest';
import { createRng, FixedStepper } from '../src/index';

describe('rng', () => {
  test('same seed, same sequence', () => {
    const a = createRng(42), b = createRng(42);
    expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
  });
  test('values in [0,1), different seeds differ, state resumes', () => {
    const a = createRng(1);
    for (let i = 0; i < 1000; i++) { const v = a.next(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
    expect(createRng(1).next()).not.toBe(createRng(2).next());
    const r = createRng(7); r.next();
    const resumed = createRng(r.state());
    expect(resumed.next()).toBe(r.next());
  });
});

describe('FixedStepper', () => {
  test('stepper runs whole steps and carries remainder', () => {
    const s = new FixedStepper(1000 / 30, 5); let n = 0;
    expect(s.advance(50, () => n++)).toBe(1);
    expect(s.advance(20, () => n++)).toBe(1);
    expect(n).toBe(2);
  });
  test('stepper caps catch-up after tab was hidden', () => {
    const s = new FixedStepper(1000 / 30, 5); let n = 0;
    expect(s.advance(10_000, () => n++)).toBe(5);
    expect(s.advance(0, () => n++)).toBe(0);
    expect(n).toBe(5);
  });
});
