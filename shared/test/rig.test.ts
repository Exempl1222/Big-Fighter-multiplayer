import { describe, it, expect } from 'vitest';
import { lerpPose, solveRig } from '../src/rig';
import type { RigDef } from '../src/schema';

const twoPartRig: RigDef = {
  id: 't',
  parts: [
    { name: 'root', parent: null, offset: [0, 0], pivot: [0, 0], length: 10, width: 2, shape: 'rect', layer: 0 },
    { name: 'child', parent: 'root', offset: [10, 0], pivot: [0, 0], length: 10, width: 2, shape: 'rect', layer: 1 },
  ],
  poses: {},
};

describe('rig', () => {
  it('lerpPose halfway', () => {
    expect(lerpPose({ a: 0, b: 90 }, { a: 90, b: 90 }, 0.5)).toEqual({ a: 45, b: 90 });
  });
  it('lerpPose treats missing keys as 0', () => {
    expect(lerpPose({ a: 10 }, { b: 20 }, 0.5)).toEqual({ a: 5, b: 10 });
  });
  it('child follows rotated parent', () => {
    const t = solveRig(twoPartRig, { root: 90, child: 0 }, 1, 1);
    const child = t.find(p => p.name === 'child')!;
    expect(child.x).toBeCloseTo(0); expect(child.y).toBeCloseTo(10); expect(child.angle).toBe(90);
  });
  it('child angle accumulates', () => {
    const t = solveRig(twoPartRig, { root: 30, child: 15 }, 1, 1);
    expect(t.find(p => p.name === 'child')!.angle).toBe(45);
  });
  it('facing -1 mirrors x and angle', () => {
    const r = solveRig(twoPartRig, { root: 30, child: 0 }, 1, 1);
    const l = solveRig(twoPartRig, { root: 30, child: 0 }, -1, 1);
    expect(l[1].x).toBeCloseTo(-r[1].x); expect(l[1].angle).toBeCloseTo(-r[1].angle);
    expect(l[1].y).toBeCloseTo(r[1].y);
  });
  it('scale multiplies positions', () => {
    const a = solveRig(twoPartRig, {}, 1, 1).find(p => p.name === 'child')!;
    const b = solveRig(twoPartRig, {}, 1, 2).find(p => p.name === 'child')!;
    expect(b.x).toBeCloseTo(a.x * 2);
  });
  it('sorts by layer', () => {
    const rig: RigDef = { ...twoPartRig, parts: [{ ...twoPartRig.parts[0], layer: 5 }, { ...twoPartRig.parts[1], layer: 1 }] };
    expect(solveRig(rig, {}, 1, 1).map(p => p.name)).toEqual(['child', 'root']);
  });
  it('rootY lowers the root before scale and is lerped', () => {
    const t = solveRig(twoPartRig, { rootY: -4 }, 1, 2);
    const root = t.find(p => p.name === 'root')!;
    const child = t.find(p => p.name === 'child')!;
    expect(root.y).toBeCloseTo(-8); expect(child.y).toBeCloseTo(-8);
    expect(lerpPose({ rootY: 0 }, { rootY: -10 }, 0.5)).toEqual({ rootY: -5 });
  });
});

describe('lerpPose: the torso takes the short way round (tumbles)', () => {
  it('a turn past 360 degrees continues on instead of unwinding', () => {
    expect(lerpPose({ torso: -320 }, { torso: -20 }, 1).torso).toBeCloseTo(-380);
    expect(lerpPose({ torso: -320 }, { torso: -20 }, 0.5).torso).toBeCloseTo(-350);
    expect(lerpPose({ torso: -20 }, { torso: -320 }, 0.5).torso).toBeCloseTo(10); // -300 is +60 the short way
    expect(lerpPose({ torso: 90, arm: 170 }, { torso: -38, arm: -120 }, 0.5)).toEqual({ torso: 26, arm: 25 }); // ordinary poses unchanged
  });
});
