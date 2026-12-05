import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { isLaunch, type SimEvent } from '@bf/shared';
import { effectsFor, fxHash, launchVelocity, particleVelocity, PARTICLE_GRAVITY, type FxContext, type ParticleStyle } from '../src/fx';

const ctx: FxContext = { accentOf: () => 0x11aa33, position: () => ({ x: 0, y: 0, z: 0 }), bodyHeight: () => 80, isSpecialHit: () => true };
const hit = (o: Partial<Extract<SimEvent, { type: 'hit' }>> = {}): SimEvent => ({
  type: 'hit', attacker: 0, target: 1, damage: 55, defended: false, x: 0, y: 40, z: 0, element: 'shadow', knockdown: true, ...o,
});
const particles = (e: SimEvent) => effectsFor(e, ctx).filter((f) => f.kind === 'particles') as Extract<ReturnType<typeof effectsFor>[number], { kind: 'particles' }>[];

describe('launchers throw their particles upward', () => {
  it('isLaunch: mostly-upward knockback with a real lift', () => {
    expect(isLaunch(3, 10)).toBe(true); // Nightfall Rise, Phoenix Rise, Rising Edge
    expect(isLaunch(0, 13)).toBe(true); // Wildsong
    expect(isLaunch(14, 8)).toBe(false); // Steam Vent: a blast outward
    expect(isLaunch(3, 6)).toBe(false); // jump attacks pop, they do not launch
  });

  it('every launching special in the data counts (Vesh, Pyra, Sable, Brakka, Kael)', () => {
    const k = (n: string, m: string) => {
      const c = JSON.parse(readFileSync(new URL(`../../data/characters/${n}.json`, import.meta.url), 'utf8'));
      return c.moves[m].frames.find((f: { hitbox?: unknown }) => f.hitbox).hitbox.knockback as [number, number];
    };
    for (const [n, m] of [['vesh', 'nightfallRise'], ['pyra', 'phoenixRise'], ['sable', 'risingEdge'], ['brakka', 'seismicUppercut'], ['kael', 'spinKick']]) {
      const [x, y] = k(n!, m!);
      expect(isLaunch(x, y), `${n} ${m}`).toBe(true);
    }
  });

  it('a launch hit marks its impact particles `up` (the knockdown dust stays on the floor); a plain hit does not', () => {
    const impact = particles(hit({ launch: true })).filter((p) => p.style !== 'puff');
    expect(impact.length).toBeGreaterThan(0);
    expect(impact.every((p) => p.up === true)).toBe(true);
    expect(particles(hit()).some((p) => p.up)).toBe(false);
  });

  it('launchVelocity sends every style up and stays narrow, even shadow smoke and falling styles', () => {
    for (const st of ['smoke', 'spark', 'rock', 'leaf', 'ember', 'pixel'] as ParticleStyle[]) {
      for (let i = 0; i < 20; i++) {
        const mag = fxHash(i), base = particleVelocity(st, fxHash(i + 99), mag);
        const v = launchVelocity(base, mag);
        // still rising after a quarter second under the style's gravity
        expect(v.vy - (PARTICLE_GRAVITY[st] ?? 0) * 0.25, st).toBeGreaterThan(0);
        expect(Math.abs(v.vx)).toBeLessThan(v.vy);
      }
    }
  });
});

import { roundTiles } from '../src/render/elementDraw';

describe('effects cover their hitbox', () => {
  it('round shapes tile across wide boxes, one per box-height of width', () => {
    expect(roundTiles(420, 110)).toBe(4); // Steam Vent: four gears end to end, not one in the middle
    expect(roundTiles(120, 150)).toBe(1); // Phoenix Rise: tall, one shape
    expect(roundTiles(2000, 10)).toBe(6); // capped
  });
});
