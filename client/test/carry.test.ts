import { describe, it, expect } from 'vitest';
import { ITEM_KINDS, ITEM_SPECS, addFighter, createWorld, newItem, pickUp, type Fighter, type ItemKind, type World } from '@bf/shared';
import { REGISTRY, loadStage } from '../src/gameData';
import { RIG } from '../src/roster';
import { FRAME_SETS, carryHeight, handOffset, marksHand } from '../src/render/frames';
import { isHeldKind } from '../src/render/itemArt';
import { CARRY_STEP, carriesOverhead, carryBob, fighterPose, spritePose } from '../src/render/pose';

const holding = (kind: ItemKind, state: Fighter['state']): [World, Fighter] => {
  const w = createWorld(loadStage(), 1);
  const f = addFighter(w, REGISTRY.kael!, 0, 0);
  pickUp(f, newItem(w, kind, 0, 0));
  f.state = state;
  return [w, f];
};

describe('carrying a crate', () => {
  it('raises the arms while standing, moving or jumping, but not in a hurt, or with a weapon', () => {
    for (const s of ['idle', 'walk', 'jump'] as const) expect(carriesOverhead(...holding('crate', s)), s).toBe(true);
    expect(carriesOverhead(...holding('crate', 'hurt'))).toBe(false);
    for (const k of ['sword', 'rock', 'ball', 'shuriken', 'net'] as const) expect(carriesOverhead(...holding(k, 'idle')), k).toBe(false);
  });
  it('sprites show the arms-up frame; the rig keeps its walking legs and only lifts the arms', () => {
    const [, f] = holding('crate', 'walk');
    expect(spritePose(f, 'walk1', () => true, true)).toBe('holdOverhead:walk');
    expect(spritePose(f, 'walk1', (p) => p === 'holdOverhead', true)).toBe('holdOverhead');
    expect(spritePose(holding('crate', 'idle')[1], 'idle', () => true, true)).toBe('holdOverhead');
    const walk = fighterPose(RIG, f), carry = fighterPose(RIG, f, true);
    expect(carry.armFrontUpper).toBe(RIG.poses.holdOverhead!.armFrontUpper);
    expect(carry.legFrontUpper).toBe(walk.legFrontUpper);
  });
  it('holds light items overhead too when the art marks no hand, and every playable fighter marks one', () => {
    for (const s of ['idle', 'run'] as const) expect(carriesOverhead(...holding('rock', s), true), s).toBe(true);
    expect(carriesOverhead(...holding('sword', 'idle'), true)).toBe(false);
    for (const [id, set] of FRAME_SETS) if (!id.startsWith('npc-')) expect(marksHand(set), id).toBe(true);
  });
  it('bobs once per step', () => {
    expect(carryBob(0)).toBe(0);
    expect(carryBob(CARRY_STEP / 2)).toBeCloseTo(3);
    expect(carryBob(CARRY_STEP)).toBeCloseTo(0);
  });
  it('every fighter with legs and marked hands has a walk under the crate, its hands marked in each frame', () => {
    for (const [id, set] of FRAME_SETS) {
      if (id === 'pyra' || !marksHand(set)) continue; // she floats; enemies without marked hands keep the still arms-up frame
      const walk = set.poses['holdOverhead:walk']?.cycle, plain = set.poses.walk1!.cycle!;
      expect(walk?.frames.length, id).toBe(plain.frames.length);
      expect(walk!.step, id).toBe(plain.step);
      for (const n of walk!.frames) expect(set.frames[n]!.grip, `${id} ${n}`).toBeDefined();
    }
  });
  it('every item is drawn either overhead or in the hand', () => {
    for (const k of ITEM_KINDS) if (['throw', 'weapon'].includes(ITEM_SPECS[k].use)) expect(isHeldKind(k), k).toBe(!ITEM_SPECS[k].heavy);
  });
  it('every sprite fighter has raised hands at or above head height', () => {
    for (const [id, set] of FRAME_SETS) expect(carryHeight(set), id).toBeGreaterThan(75);
  });
});

describe('handOffset (glow and held weapons sit on the drawn hand)', () => {
  const f = { image: 'a', size: [100, 100] as [number, number], anchor: [50, 100] as [number, number], air: false };
  it('is measured from the feet anchor and turns with the frame', () => {
    expect(handOffset({ ...f, grip: [80, 40, 0] })).toEqual([30, -60]);
    const [x, y] = handOffset({ ...f, grip: [80, 40, 0] }, 90)!;
    expect(x).toBeCloseTo(60); expect(y).toBeCloseTo(30);
  });
  it('is null when the frame marks no hand', () => expect(handOffset(f)).toBeNull());
});
