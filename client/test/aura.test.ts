import { describe, it, expect } from 'vitest';
import { AURAS, auraFor, glowPulse } from '../src/render/aura';
import { ROSTER } from '../src/roster';

describe('auras', () => {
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
