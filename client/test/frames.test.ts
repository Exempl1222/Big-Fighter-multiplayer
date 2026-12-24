import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { FRAME_SETS, cycleFrame, cyclePhase, overlayFrame, frameErrors, type FrameCycle } from '../src/render/frames';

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

describe('cycle playback', () => {
  const walk: FrameCycle = { frames: ['a', 'b', 'c', 'd'], ticks: 5, bob: 1, step: 15 };
  it('a cycle with a step plays by distance travelled, at any speed', () => {
    expect(cycleFrame(walk, cyclePhase(walk, 0, 14))).toBe('a');
    expect(cycleFrame(walk, cyclePhase(walk, 999, 15))).toBe('b'); // ticks do not matter once the distance is known
    expect(cycleFrame(walk, cyclePhase(walk, 0, 61))).toBe('a'); // 4 frames x 15 px, then loops
  });
  it('falls back to ticks without a distance or a step', () => {
    expect(cycleFrame(walk, cyclePhase(walk, 10))).toBe('c');
    const shield: FrameCycle = { frames: ['up', 'hold'], ticks: 3, bob: 0, once: true };
    expect(cycleFrame(shield, cyclePhase(shield, 100, 500))).toBe('hold');
  });
  it('every walk and run cycle of a grounded fighter plays by distance', () => {
    for (const [id, set] of FRAME_SETS) {
      if (id === 'pyra') continue; // floats: the glide is timed
      for (const p of ['walk1', 'walk2', 'run1', 'run2']) expect(set.poses[p]?.cycle?.step, `${id} ${p}`).toBeGreaterThan(0);
    }
  });
});

describe('pose overlays', () => {
  it('plays the intro once, then loops', () => {
    const o = { intro: ['a', 'b'], frames: ['c', 'd'], ticks: 3 };
    expect([0, 3, 6, 9, 12].map((t) => overlayFrame(o, t))).toEqual(['a', 'b', 'c', 'd', 'c']);
  });
  it('Pyra: the glides light one palm (slow) and both hands (fast), and her guard carries the shield', () => {
    const set = FRAME_SETS.get('pyra')!;
    for (const n of set.poses['walk1']!.cycle!.frames) expect(set.frames[n]!.fire, n).toHaveLength(1);
    for (const n of set.poses['run1']!.cycle!.frames) expect(set.frames[n]!.fire, n).toHaveLength(2);
    for (const p of ['defend', 'defend:hit']) expect(set.poses[p]!.over, p).toBeDefined();
    for (const n of ['flame1', 'flame2', 'flame3', 'flame4', 'jet1', 'jet2', 'jet3', 'jet4']) expect(set.fx![n], n).toBeDefined();
  });
});
