import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { FRAME_SETS, frameErrors } from '../src/render/frames';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigPoses = Object.keys(load('../../data/rigs/humanoid.json').poses);

describe('sprite frames', () => {
  it('Kael has a frame set', () => expect(FRAME_SETS.has('kael')).toBe(true));
  for (const [id, set] of FRAME_SETS) {
    const used = new Set<string>();
    for (const m of Object.values(load(`../../data/characters/${id}.json`).moves as Record<string, { frames: { pose: string }[] }>)) for (const f of m.frames) used.add(f.pose);
    it(`${id}: every frame resolves and every pose the moves use has art (todo poses borrow a frame)`, () => {
      expect(frameErrors(set, rigPoses, [...used])).toEqual([]);
    });
    it(`${id}: todo poses are real poses with a frame`, () => {
      for (const p of set.todo) expect(set.poses[p], p).toBeDefined();
    });
  }
});

import { spritePose } from '../src/render/pose';
import type { Fighter } from '@bf/shared';

describe('spritePose (pseudo poses)', () => {
  const has = (p: string) => ['jump:rise', 'jump:fall', 'getUp:rise', 'defend:hit'].includes(p);
  const f = (o: Partial<Fighter>) => o as Fighter;
  it('jump by vertical speed', () => {
    expect(spritePose(f({ state: 'jump', vy: 8 }), 'jump', has)).toBe('jump:rise');
    expect(spritePose(f({ state: 'jump', vy: -8 }), 'jump', has)).toBe('jump:fall');
    expect(spritePose(f({ state: 'jump', vy: 0 }), 'jump', has)).toBe('jump');
  });
  it('plain wake-up and blocked hit', () => {
    expect(spritePose(f({ state: 'getUp', moveId: 'getUp' }), 'crouch', has)).toBe('getUp:rise');
    expect(spritePose(f({ state: 'getUp', moveId: 'getUpRoll' }), 'rollA', has)).toBe('rollA');
    expect(spritePose(f({ state: 'defend', hitstop: 3 }), 'defend', has)).toBe('defend:hit');
  });
  it('falls back to the rig pose when the set has no art for it', () => {
    expect(spritePose(f({ state: 'jump', vy: 8 }), 'jump', () => false)).toBe('jump');
  });
});
