import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FX_ANIMS, PROJECTILE_ANIMS, PROJECTILE_BURSTS, PROJECTILE_FISSURES, burstFrame, castIndex, eruptHeight, fissure, FISSURE_STEP, fxAnimFrame, fxAnimOrigin, fxAnimScale, type FxAnim } from '../src/render/fxAnim';
import { ELEMENT_FX } from '../src/render/elementFx';
import { RIME_SPIKES, RIME_TICKS, SWOOSH_LOOKS, copies, rimeFrame, strikeElement, swooshFrame, swooshLook } from '../src/render/swooshArt';
import type { Projectile } from '@bf/shared';
import { EXTRA_DEFS, REGISTRY } from '../src/gameData';

const a: FxAnim = { cell: [100, 200], frames: 12, fps: 10, body: [20, 40, 60, 150] };

/** Every projectile in the game by key, bosses' included. */
const DEFS = Object.assign({}, ...[...Object.values(REGISTRY), ...Object.values(EXTRA_DEFS)].map((c) => c.projectiles ?? {})) as Record<string, { w: number; h: number }>;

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
  it('drawn projectiles exist, and their art covers about the width of the hit box', () => {
    for (const [key, look] of Object.entries(PROJECTILE_ANIMS)) {
      const d = DEFS[key]!, fx = FX_ANIMS[look.name];
      expect(d, key).toBeDefined();
      if (look.floor) continue; // laid flat at the box's own width
      const one = fx.body[2]! * fxAnimScale(fx, d.h * (look.height ?? 1)), sides = (look.flock ?? []).map(([x, , k]) => [x - (one * k) / 2, x + (one * k) / 2]).flat();
      const width = Math.max(one / 2, ...sides) - Math.min(-one / 2, ...sides);
      expect(width / d.w, key).toBeGreaterThan(0.55);
      // one that leads streams behind its front edge; a tiny shot may be drawn a few px bigger so it can be seen
      if (!look.leads) expect(width - d.w, key).toBeLessThan(Math.max(16, d.w * 0.55));
    }
  });
  it('no projectile in the game is left to the code shapes', () => {
    for (const key of Object.keys(DEFS)) expect(key in PROJECTILE_ANIMS || key in PROJECTILE_BURSTS || key in PROJECTILE_FISSURES, key).toBe(true);
  });
  it('every element strikes with art that exists, and Solstice keeps her two colours', () => {
    for (const { shape } of Object.values(ELEMENT_FX)) for (const n of SWOOSH_LOOKS[shape].names) expect(FX_ANIMS[n], n).toBeDefined();
    expect(swooshLook('flames', 'fire').names).toEqual(['flameGreen']);
    expect(swooshLook('flames', 'ember').names).toEqual(['flame']);
    expect(swooshLook('spikes', 'ice').names).toContain('iceSpike1');
    expect(swooshLook('claws', strikeElement('shadow', false)).names).toEqual(['claws']); // Vesh's bare claws
    expect(swooshLook('claws', strikeElement('shadow', true)).names).toEqual(['maceArc']); // Malcor's mace
  });
  it('Rime Ring: its ice is whole while it hurts, cracked once it is safe, and gone before the effect ends', () => {
    const hurts = EXTRA_DEFS['solstice']!.moves['rimeRing']!.frames[1]!.ticks, p = FX_ANIMS.iceSpike1.phases!, broken = p.thrust + p.hold;
    for (const s of RIME_SPIKES) {
      expect(rimeFrame(p, hurts - 1 + 2 - s.at, hurts - 1)).toBeGreaterThanOrEqual(1); // up before the hit is over
      expect(rimeFrame(p, hurts - 1 + 2 - s.at, hurts - 1)).toBeLessThan(broken);
      expect(rimeFrame(p, hurts + 3 + 2 - s.at, hurts + 3)).toBe(broken);
      expect(rimeFrame(p, RIME_TICKS + 2 - s.at, RIME_TICKS)).toBeNull();
      expect(Math.hypot(s.x, s.dz)).toBeLessThanOrEqual(1); // never drawn past the reach of the hit
    }
    const mean = (f: (x: number) => boolean) => { const a = RIME_SPIKES.filter((s) => f(s.x) && s.dz <= 0.25); return a.reduce((n, s) => n + s.size, 0) / a.length; };
    expect(mean((x) => x > 0)).toBeGreaterThan(mean((x) => x < 0)); // thrown forward, not an even circle
  });
  it('a strike plays from its first picture to its last as the hit goes on', () => {
    expect([0.1, 0.5, 1].map((t) => swooshFrame('crescent', t))).toEqual([0, 2, 4]);
    expect(swooshFrame('rock1', 1)).toBe(FX_ANIMS.rock1.phases!.thrust); // stands whole, never the shatter
    expect([copies(100, 90), copies(420, 100), copies(900, 40)]).toEqual([1, 4, 5]);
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
    for (const [key, looks] of Object.entries(PROJECTILE_BURSTS)) for (const l of looks) {
      const d = DEFS[key]!, fx = FX_ANIMS[l.name];
      const half = (fx.body[2]! * fxAnimScale(fx, l.height)) / 2;
      expect(half - l.dx, l.name).toBeGreaterThanOrEqual(d.w / 2); // covers the back edge
      expect(half + l.dx, l.name).toBeGreaterThanOrEqual(d.w / 2); // and the front
      expect(half + l.dx - d.w / 2, l.name).toBeLessThanOrEqual(26); // the leaning tip may overhang a little
      expect(l.height, l.name).toBeLessThanOrEqual(d.h * 1.05);
    }
  });
  it('a fissure leaves its slabs where they came up, both ways, and drops the old ones', () => {
    const at = (age: number, vx: number) => fissure({ x: 500 + vx * age, vx, age });
    expect(at(0, 8)).toEqual([{ k: 0, x: 500, since: 2 }]);
    const later = at(8, 8); // 64 px along: slabs at 0, 30 and 60 (90 is still ahead)
    expect(later.map((s) => s.x)).toEqual([500 + 2 * FISSURE_STEP, 500 + FISSURE_STEP, 500]);
    expect(at(8, -8).map((s) => s.x)).toEqual([500 - 2 * FISSURE_STEP, 500 - FISSURE_STEP, 500]);
    expect(at(60, 8).every((s) => s.since < 13)).toBe(true);
    expect(at(60, 8).some((s) => s.k === 0)).toBe(false);
  });
  it('an erupting strike is up within 3 ticks and gone by its last', () => {
    expect(eruptHeight(0, 20)).toBeLessThan(0.5);
    expect(eruptHeight(4, 16)).toBe(1);
    expect(eruptHeight(19, 1)).toBeLessThan(0.3);
  });
});
