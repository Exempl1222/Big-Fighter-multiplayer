import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FX_ANIMS, PROJECTILE_ANIMS, PROJECTILE_BURSTS, burstFrame, castIndex, fxAnimFrame, fxAnimOrigin, fxAnimScale, type FxAnim } from '../src/render/fxAnim';
import type { Projectile } from '@bf/shared';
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
  it('a cast numbers its strikes outward, and a second cast starts again', () => {
    const q = (id: number, age = 3, ownerId = 0) => ({ id, age, ownerId, defKey: 'icePillar' }) as Projectile;
    const all = [q(4, 9), q(5), q(6), q(7), q(8), q(9, 3, 1)];
    expect(all.map((p) => castIndex(all, p))).toEqual([0, 0, 1, 2, 3, 0]);
  });
  it('a burst waits as tips, is mostly out the tick it arms, holds, then shatters to its last tick', () => {
    const ph = { thrust: 3, hold: 6, shatter: 4 };
    expect(burstFrame(ph, -1, 20)).toBe(0);
    expect([0, 1, 2, 3, 7, 8].map((t) => burstFrame(ph, t, 10))).toEqual([1, 2, 3, 4, 8, 3]);
    expect([3, 2, 1, 0].map((left) => burstFrame(ph, 12, left))).toEqual([9, 10, 11, 12]);
  });
  it('burst art stands over its hit box and does not promise reach past it', () => {
    const tide = REGISTRY.tide!.projectiles!;
    for (const [key, looks] of Object.entries(PROJECTILE_BURSTS)) for (const l of looks) {
      const d = tide[key]!, fx = FX_ANIMS[l.name];
      const half = (fx.body[2]! * fxAnimScale(fx, l.height)) / 2;
      expect(half - l.dx, l.name).toBeGreaterThanOrEqual(d.w / 2); // covers the back edge
      expect(half + l.dx, l.name).toBeGreaterThanOrEqual(d.w / 2); // and the front
      expect(half + l.dx - d.w / 2, l.name).toBeLessThanOrEqual(26); // the leaning tip may overhang a little
      expect(l.height, l.name).toBeLessThanOrEqual(d.h * 1.05);
    }
  });
});
