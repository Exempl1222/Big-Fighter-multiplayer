import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FX_ANIMS, PROJECTILE_ANIMS, fxAnimFrame, fxAnimOrigin, fxAnimScale, type FxAnim } from '../src/render/fxAnim';
import { REGISTRY } from '../src/gameData';

const a: FxAnim = { cell: [100, 200], frames: 12, fps: 10, body: [20, 40, 60, 150] };

describe('animated effects', () => {
  it('the frame depends on sim ticks alone, holds for the art\'s frame time and loops', () => {
    expect([0, 2, 3, 6].map((t) => fxAnimFrame(a, t))).toEqual([0, 0, 1, 2]); // 10 fps at 30 ticks a second
    expect(fxAnimFrame(a, 36)).toBe(0);
    expect(fxAnimFrame(a, -1)).toBe(0);
  });
  it('the body, not the loose bits round it, is fitted to the height and stood on the ground', () => {
    expect(fxAnimScale(a, 75)).toBe(0.5);
    expect(fxAnimOrigin(a)).toEqual([0.5, 0.95]);
  });
  it('every sheet matches its metadata', () => {
    for (const [name, fx] of Object.entries(FX_ANIMS)) {
      const file = new URL(`../../assets/fxanim/${name}.png`, import.meta.url);
      expect(existsSync(file), name).toBe(true);
      const png = readFileSync(file), w = png.readUInt32BE(16), h = png.readUInt32BE(20);
      expect(w % fx.cell[0]!, name).toBe(0);
      expect(h % fx.cell[1]!, name).toBe(0);
      expect((w / fx.cell[0]!) * (h / fx.cell[1]!), name).toBeGreaterThanOrEqual(fx.frames);
      expect(Math.max(w, h), name).toBeLessThanOrEqual(4096); // older phones' texture limit
    }
  });
  it('drawn projectiles exist and their art is about as wide as the hit box', () => {
    const defs = Object.assign({}, ...Object.values(REGISTRY).map((c) => c.projectiles ?? {})) as Record<string, { w: number; h: number }>;
    for (const [key, name] of Object.entries(PROJECTILE_ANIMS)) {
      const d = defs[key]!, fx = FX_ANIMS[name];
      const width = fx.body[2]! * fxAnimScale(fx, d.h);
      expect(width / d.w, key).toBeGreaterThan(0.75);
      expect(width / d.w, key).toBeLessThan(1.35);
    }
  });
});
