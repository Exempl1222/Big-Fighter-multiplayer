import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, addFighter, createWorld, restoreWorld, snapshotWorld, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type World,
} from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rigR.value);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
};
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;

const D = Button.Defend, J = Button.Jump, R = Button.Right;
const idle = (n: number) => Array.from({ length: n }, () => ({}));
const run = (w: World, frames: Record<number, number>[]) => { for (const fr of frames) step(w, fr); };
const castFrames = [D, D | Button.Down, D | Button.Down | J].map((c) => ({ 0: c })); // DvJ Glyph Trap

/** Morrow (id 0, facing right) and a foe (id 1) `dx` px ahead; the foe never acts. */
function duel(dx: number): { w: World; m: Fighter; f: Fighter } {
  const w = createWorld(stage, 3);
  const m = addFighter(w, char('morrow'), 0, 0);
  const f = addFighter(w, char('kael'), 1, 1);
  f.x = m.x + dx; f.z = m.z; f.facing = -1;
  return { w, m, f };
}
const glyphs = (w: World) => w.projectiles.filter((p) => p.defKey === 'glyph');

describe('Morrow: Glyph Trap', () => {
  it('casts after a 12-tick wind-up, then the glyph waits on the floor 90 px ahead without moving', () => {
    const { w, m } = duel(600);
    run(w, castFrames);
    run(w, idle(8));
    expect(glyphs(w)).toHaveLength(0); // still winding up
    run(w, idle(10));
    const [g] = glyphs(w);
    expect(g).toBeDefined();
    const x0 = g!.x;
    expect(x0).toBe(m.x + 90);
    expect(g!.y).toBe(0);
    run(w, idle(200));
    expect(glyphs(w)).toHaveLength(1);
    expect(glyphs(w)[0]!.x).toBe(x0);
  });

  it('is consumed by the first enemy that touches it and launches them', () => {
    const { w, f } = duel(90);
    run(w, castFrames);
    run(w, idle(25));
    expect(glyphs(w)).toHaveLength(0);
    expect(f.def.stats.hp - f.hp).toBe(55);
    expect(['fall', 'lying', 'getUp']).toContain(f.state);
  });

  it('an enemy stepping onto a waiting glyph triggers it; the owner standing on it does not', () => {
    const { w, m, f } = duel(600);
    run(w, castFrames);
    run(w, idle(20));
    expect(glyphs(w)).toHaveLength(1);
    const gx = glyphs(w)[0]!.x;
    m.x = gx; run(w, idle(5));
    expect(glyphs(w)).toHaveLength(1);
    f.x = gx; f.z = m.z;
    run(w, idle(2));
    expect(glyphs(w)).toHaveLength(0);
    expect(f.hp).toBeLessThan(f.def.stats.hp);
  });

  it('a third glyph removes the oldest (maxActive 2)', () => {
    const { w, m } = duel(900);
    const place = (x: number) => { m.x = x; m.mp = 200; run(w, castFrames); run(w, idle(30)); };
    place(100); place(300);
    const [a, b] = glyphs(w);
    expect(glyphs(w)).toHaveLength(2);
    place(500);
    const ids = glyphs(w).map((p) => p.id);
    expect(ids).toHaveLength(2);
    expect(ids).not.toContain(a!.id);
    expect(ids).toContain(b!.id);
  });

  it('snapshot round trip with glyphs on the floor keeps the sim identical', () => {
    const { w } = duel(900);
    run(w, castFrames); run(w, idle(30));
    expect(glyphs(w)).toHaveLength(1);
    const reg = { morrow: char('morrow'), kael: char('kael') };
    const w2 = restoreWorld(snapshotWorld(w), stage, reg);
    expect(snapshotWorld(w2)).toEqual(snapshotWorld(w));
    w.fighters[1]!.x = glyphs(w)[0]!.x; w2.fighters[1]!.x = w.fighters[1]!.x;
    run(w, idle(10)); run(w2, idle(10));
    expect(snapshotWorld(w2)).toEqual(snapshotWorld(w));
    expect(glyphs(w2)).toHaveLength(0);
  });
});
