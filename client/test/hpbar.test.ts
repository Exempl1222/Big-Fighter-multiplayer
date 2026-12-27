import { describe, expect, it } from 'vitest';
import { HP_SLIVER, barColor, hpFraction, sampleLabel } from '../src/hpbar';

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

describe('barColor', () => {
  it('lifts a colour too dark to read as a full bar and leaves the rest alone', () => {
    expect(barColor(0x3a3a52)).toBe(0x62628a); // Vesh
    expect(barColor(0x2ecc71)).toBe(0x2ecc71);
  });
});

describe('sampleLabel (mimic HUD tag)', () => {
  const def = (mimic: boolean) => ({ mimic } as never);
  it('names what a mimic holds, and nothing for everyone else', () => {
    expect(sampleLabel({ def: def(true), sample: null })).toBe('no sample');
    expect(sampleLabel({ def: def(true), sample: { kind: 'projectile', from: 1, key: 'galeShot' } })).toBe('GALE SHOT');
    expect(sampleLabel({ def: def(true), sample: { kind: 'hit', name: 'crescentSlash', element: 'steel', hit: { damage: 1, knockback: [0, 0], hitstun: 1, fall: 0 } } })).toBe('CRESCENT SLASH');
    expect(sampleLabel({ def: def(false), sample: null })).toBe('');
  });
});
