import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateRig } from '../src/schema';
import { solveRig } from '../src/rig';
import type { RigDef } from '../src/schema';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));

describe('data files', () => {
  it('humanoid rig passes validateRig', () => {
    const r = validateRig(load('../../data/rigs/humanoid.json'));
    expect(r.ok ? [] : r.errors).toEqual([]);
  });
  it('humanoid idle stands about 90px tall', () => {
    const r = validateRig(load('../../data/rigs/humanoid.json'));
    if (!r.ok) throw new Error('invalid');
    const head = solveRig(r.value, r.value.poses.idle, 1, 1).find(p => p.name === 'head')!;
    expect(head.y + 9).toBeGreaterThan(84);
    expect(head.y + 9).toBeLessThan(96);
  });
  describe('humanoid ground contact', () => {
    const rig = (): RigDef => {
      const r = validateRig(load('../../data/rigs/humanoid.json'));
      if (!r.ok) throw new Error('invalid');
      return r.value;
    };
    // lowest y over every part's origin and far end (limbs hang down, torso/head extend up)
    const lowest = (r: RigDef, pose: string): number => {
      const parts = new Map(r.parts.map(p => [p.name, p]));
      let min = Infinity;
      for (const t of solveRig(r, r.poses[pose], 1, 1)) {
        const part = parts.get(t.name)!;
        const dir = t.name === 'torso' || t.name === 'head' ? 1 : -1;
        const rad = (t.angle * Math.PI) / 180;
        min = Math.min(min, t.y, t.y + dir * part.length * Math.cos(rad));
      }
      return min;
    };
    it('no pose goes below the floor', () => {
      const r = rig();
      for (const name of Object.keys(r.poses)) expect(lowest(r, name), name).toBeGreaterThanOrEqual(-1);
    });
    it('new poses pass ground-contact', () => {
      const r = rig();
      for (const name of ['cast', 'castUp', 'bowDraw', 'bowRelease', 'slashWide', 'counterStance', 'kneel', 'dive', 'lunge']) {
        expect(r.poses[name], name).toBeDefined();
        expect(lowest(r, name), name).toBeGreaterThanOrEqual(-1);
      }
      for (const name of ['cast', 'bowDraw', 'bowRelease', 'slashWide', 'counterStance', 'kneel']) {
        expect(lowest(r, name), name).toBeLessThanOrEqual(3);
      }
    });
    it('grounded poses touch the floor', () => {
      const r = rig();
      for (const name of ['idle', 'walk1', 'walk2', 'run1', 'run2', 'defend', 'crouch', 'lying',
        'pushGather', 'pushPalms', 'windPalm', 'barrierRaise', 'groundRaise', 'orbHold', 'orbToss', 'powerFlex',
        'glitchTwitch', 'spreadArms', 'bowAimHigh', 'bowFullDraw',
        'grabReach', 'suplexArch', 'stomp', 'palmDown', 'handsToHead', 'groundPunch', 'bowSkyward']) {
        expect(lowest(r, name), name).toBeLessThanOrEqual(3);
      }
    });
  });
});
