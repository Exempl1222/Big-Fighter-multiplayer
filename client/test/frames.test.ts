import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { ITEM_MOVES } from '@bf/shared';
import { FRAME_SETS, artFor, artId, cycleFrame, cyclePhase, overlayFrame, frameErrors, posedIn, framesFor, sideFrame, type FrameCycle } from '../src/render/frames';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigPoses = Object.keys(load('../../data/rigs/humanoid.json').poses);

describe('sprite frames', () => {
  it('Kael has a frame set', () => expect(FRAME_SETS.has('kael')).toBe(true));
  for (const [id, set] of FRAME_SETS) {
    const used = new Set<string>();
    type Kit = { moves?: Record<string, { frames?: { pose: string }[] }> };
    // campaign bosses live in data/bosses, enemies (npc-<name>) in data/npcs/<name>.json, and their later phases overlay moves of their own
    const def = load([`../../data/npcs/${id.replace(/^npc-/, '')}.json`, `../../data/bosses/${id}.json`, `../../data/characters/${id}.json`].find((p) => existsSync(new URL(p, import.meta.url)))!) as Kit & { phaseKits?: Record<string, Kit> };
    for (const kit of [def, ...Object.values(def.phaseKits ?? {})]) for (const m of Object.values(kit.moves ?? {})) for (const f of m.frames ?? []) used.add(f.pose);
    it(`${id}: every frame resolves and every pose the moves use has art (todo poses borrow a frame)`, () => {
      expect(frameErrors(set, rigPoses, [...used])).toEqual([]);
    });
    it(`${id}: todo poses are real poses with a frame`, () => {
      for (const p of set.todo) expect(set.poses[p], p).toBeDefined();
    });
  }
});

describe('no fighter is ever without a drawing', () => {
  const itemPoses = new Set(Object.values(ITEM_MOVES).flatMap((m) => m.frames.map((f) => f.pose)));
  it('every pack shows every pose of the shared item moves, its own drawing or a stand-in made for it', () => {
    for (const [id, set] of FRAME_SETS) for (const p of itemPoses) if (p !== 'idle') expect(posedIn(set, p), `${id} ${p}`).not.toBe('idle');
  });
  it('a Hollowed mini-boss wears the roster fighter\'s sprites', () => {
    expect(artId('hollow-brakka')).toBe('brakka');
    expect(artFor('hollow-brakka')).toBe(framesFor('brakka'));
    expect(() => artFor('nobody')).toThrow();
  });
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

describe('boss art', () => {
  const p1 = framesFor('solstice')!, p2 = framesFor('solstice@2')!;
  it('both phases find the pack: phase 2 has the same poses in its own colours, and every image exists', () => {
    expect(p1).toBeTruthy();
    expect(p2.poses).toBe(p1.poses);
    expect(p2.frames['idle1']!.image).toBe('idle1_phase2');
    expect(frameErrors(p2, rigPoses, [])).toEqual([]);
    expect(framesFor('solstice@2')).toBe(p2); // same object every call: MatchView rebuilds a view when it changes
  });
  it('Malcor keeps his art through the phase change, with one crop for both looks', () => {
    const m1 = framesFor('malcor')!, m2 = framesFor('malcor@2')!;
    expect(m2.poses).toBe(m1.poses);
    expect(m2.frames['idle1']).toEqual({ ...m1.frames['idle1'], image: 'idle1_phase2' });
    expect(frameErrors(m2, rigPoses, ['malcorCollapseRest'])).toEqual([]);
    for (const p of ['intro:sit', 'intro:rise', 'intro:turn']) expect(m1.poses[p], p).toBeDefined(); // the Stage 6 throne intro
  });
  it('Malcor: wind-ups that open a move swing through a second drawing before the hit', () => {
    const at = (p: string, t: number) => { const c = framesFor('malcor')!.poses[p]!.cycle!; return cycleFrame(c, cyclePhase(c, t)); };
    expect([0, 1, 2, 3].map((t) => at('malcorSmashWind', t))).toEqual(['smashWind', 'smashWind', 'smashMid', 'smashMid']);
    expect([0, 25, 26, 29].map((t) => at('groundRaise', t))).toEqual(['collapseWind', 'collapseWind', 'collapseMid', 'collapseMid']);
  });
  it('a phase without its own look keeps the base art; an unknown fighter has none', () => {
    expect(framesFor('kael@2')).toBe(framesFor('kael'));
    expect(framesFor('nobody@2')).toBeNull();
  });
  it('Solstice shows her other side when she faces left, and each hand keeps its element', () => {
    for (const n of Object.keys(p1.frames).filter((k) => !k.endsWith('_flank'))) {
      expect(sideFrame(p1, n, 1)!.image, n).toBe(n);
      expect(sideFrame(p1, n, -1)!.image, n).toBe(`${n}_flank`);
    }
    expect(sideFrame(p1, 'solsticeEmberCross', 1)!.fire!.map((h) => h[3])).toEqual(['ice', 'ember']); // near hand first
    expect(sideFrame(p1, 'solsticeFrostJab', -1)!.fire!.map((h) => h[3])).toEqual(['ember', 'ice']);
  });
  it('a fighter with one side is mirrored', () => {
    const k = framesFor('kael')!;
    expect(sideFrame(k, 'idle1', -1)).toBe(k.frames['idle1']);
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
