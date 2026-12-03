import { describe, expect, it } from 'vitest';
import { HP_SLIVER, hpFraction } from '../src/hpbar';

describe('hpFraction', () => {
  it('shows the predicted fraction while the fighter is alive in the confirmed world', () => {
    expect(hpFraction(50, 100, false)).toBe(0.5);
    expect(hpFraction(100, 100, false)).toBe(1);
  });
  it('never draws an empty bar from a predicted KO the confirmed world has not seen: a small sliver instead', () => {
    expect(hpFraction(0, 100, false)).toBe(HP_SLIVER);
    expect(hpFraction(-30, 100, false)).toBe(HP_SLIVER);
    expect(hpFraction(1, 1000, false)).toBe(HP_SLIVER);
    expect(HP_SLIVER).toBeGreaterThan(0);
    expect(HP_SLIVER).toBeLessThan(0.1);
  });
  it('is empty once the fighter is KO\'d in the confirmed world', () => {
    expect(hpFraction(0, 100, true)).toBe(0);
    expect(hpFraction(-5, 100, true)).toBe(0);
  });
});
