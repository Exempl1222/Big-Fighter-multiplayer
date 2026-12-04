import { describe, it, expect } from 'vitest';
import { AURAS, auraFor, glowPulse, parseExtras } from '../src/render/aura';
import { ROSTER } from '../src/roster';

describe('extras', () => {
  it('parses the ?extras experiment switch', () => {
    expect(parseExtras('a')).toEqual({ gear: false, aura: true });
    expect(parseExtras('b')).toEqual({ gear: true, aura: false });
    expect(parseExtras('none')).toEqual({ gear: false, aura: false });
    expect(parseExtras(null)).toEqual({ gear: true, aura: true });
  });
  it('every fighter element has its own aura', () => {
    const elements = ROSTER.map((d) => d.theme.element);
    for (const e of elements) expect(AURAS[e], e).toBeDefined();
    expect(new Set(elements.map((e) => auraFor(e).glow)).size).toBe(elements.length); // all ten glow differently
  });
  it('aura particles stay inside the 24-sprite pool budget', () => {
    for (const a of Object.values(AURAS)) expect((a.rate * a.life) / 1000).toBeLessThanOrEqual(24);
  });
  it('fist glow breathes between 0.45 and 0.75', () => {
    for (let t = 0; t < 5000; t += 37) {
      expect(glowPulse(t)).toBeGreaterThanOrEqual(0.45);
      expect(glowPulse(t)).toBeLessThanOrEqual(0.75);
    }
  });
});
