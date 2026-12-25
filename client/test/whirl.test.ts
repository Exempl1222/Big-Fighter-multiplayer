import { describe, expect, it } from 'vitest';
import type { Fighter, World } from '@bf/shared';
import { Whirl, whirlHold, whirlOffset } from '../src/render/whirl';
import { effectsFor, type FxContext } from '../src/fx';

const wind = (over = {}) => ({ defKey: 'tornado', armed: true, team: 0, x: 300, y: 0, z: 50, age: 20, def: { w: 70, h: 120, ttl: 75, zRange: 40 }, ...over });
const body = (id: number, over = {}) => ({ id, team: 1, state: 'fall', x: 300, y: 10, z: 50, ...over }) as unknown as Fighter;
const world = (fighters: Fighter[], projectiles: unknown[], tick = 0) => ({ fighters, projectiles, tick }) as unknown as World;

describe('fighters caught in a whirlwind', () => {
  it('holds only enemies it has hit, near its middle, and lets go as it ends', () => {
    const w = world([], [wind()]);
    expect(whirlHold(w, body(1))).toBe(1);
    expect(whirlHold(w, body(1, { x: 335 }))).toBeCloseTo(0.5);
    for (const out of [{ team: 0 }, { state: 'idle' }, { x: 400 }, { z: 120 }, { y: 200 }]) expect(whirlHold(w, body(1, out))).toBe(0);
    expect(whirlHold(world([], [wind({ age: 74 })]), body(1))).toBeLessThan(0.1);
    expect(whirlHold(world([], [wind({ defKey: 'geyser' })]), body(1))).toBe(0);
  });
  it('keeps three neighbours apart and never draws them far from their real place', () => {
    for (let tick = 0; tick < 80; tick++) {
      const [a, b, c] = [1, 2, 3].map((id) => whirlOffset(id, tick, 1));
      for (const o of [a!, b!, c!]) expect(Math.hypot(o.dx, o.dy)).toBeLessThan(24);
      expect(Math.max(a!.dx, b!.dx, c!.dx) - Math.min(a!.dx, b!.dx, c!.dx)).toBeGreaterThan(20);
    }
  });
  it('eases on and off, and drawing a tick twice moves nobody', () => {
    const whirl = new Whirl(), f = body(1);
    let last = 0;
    for (let t = 1; t < 60; t++) {
      const w = world([f], t < 30 ? [wind()] : [], t);
      whirl.update(w);
      const { dx } = whirl.offset(1);
      expect(Math.abs(dx - last)).toBeLessThan(11);
      whirl.update(w);
      expect(whirl.offset(1).dx).toBe(dx);
      last = dx;
    }
    expect(Math.abs(last)).toBeLessThan(1);
  });
  it('hits land as one small gust, not a special-hit burst', () => {
    const ctx = { accentOf: () => 1, position: () => ({ x: 0, y: 0, z: 0 }), bodyHeight: () => 80, isSpecialHit: () => true } as unknown as FxContext;
    const hit = { type: 'hit', attacker: 0, target: 1, damage: 12, defended: false, x: 0, y: 0, z: 0, element: 'wind', knockdown: true } as const;
    const bursts = (source: string) => effectsFor({ ...hit, source }, ctx).filter((e) => e.kind === 'burst');
    expect(bursts('tornado')).toHaveLength(1);
    expect(bursts('tornado')[0]).toMatchObject({ size: 0.6 });
    expect(bursts('geyser').length).toBeGreaterThan(1);
    const flash = (source: string) => effectsFor({ ...hit, source }, ctx).find((e) => e.kind === 'flash');
    expect(flash('tornado')).toHaveProperty('tint'); // soft tint
    expect(flash('geyser')).not.toHaveProperty('tint'); // solid white
  });
});
