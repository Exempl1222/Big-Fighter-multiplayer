import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, addFighter, createWorld, hasStatus, restoreWorld, snapshotWorld, step, validateCharacter, validateRig, validateStage,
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

const D = Button.Defend, J = Button.Jump, A = Button.Attack, UP = Button.Up;
const mark = [D, D | UP, D | UP | J]; // D^J Night Mark
const idle = (n: number) => Array.from({ length: n }, () => ({}));
const run = (w: World, frames: Record<number, number>[]) => { for (const fr of frames) step(w, fr); };
const as = (id: number, inputs: number[]) => inputs.map((i) => ({ [id]: i }));

/** Vesh (id 0, team 0) and a Kael foe (id 1, team 1) 30 px ahead. */
function duel(): { w: World; v: Fighter; t: Fighter } {
  const w = createWorld(stage, 5);
  const v = addFighter(w, char('vesh'), 0, 0);
  const t = addFighter(w, char('kael'), 1, 1);
  t.x = v.x + 30; t.z = v.z; t.facing = -1; v.facing = 1;
  return { w, v, t };
}
const markOf = (f: Fighter) => f.statuses.find((s) => s.kind === 'mark');
/** Marks the target, lets everything settle, then puts Vesh back in reach with the target at full health. */
function marked() {
  const d = duel();
  run(d.w, as(0, mark)); run(d.w, idle(40));
  d.v.x = d.t.x - 30; d.v.z = d.t.z; d.v.facing = 1; d.t.hp = d.t.def.stats.hp;
  return d;
}

describe('Vesh: Night Mark', () => {
  it('marks the target with Vesh\'s id for 180 ticks and deals the base 20', () => {
    const { w, t } = duel();
    run(w, as(0, mark));
    run(w, idle(6));
    expect(t.def.stats.hp - t.hp).toBe(20);
    expect(markOf(t)).toMatchObject({ kind: 'mark', amount: 0 });
    expect(markOf(t)!.ticks).toBeGreaterThan(160);
  });

  it('his next hit deals x1.5 and silences for 60 ticks, then clears the mark', () => {
    const { w, t } = marked();
    run(w, as(0, [A]));
    run(w, idle(8));
    expect(t.def.stats.hp - t.hp).toBe(30); // attack1 20 x 1.5
    expect(markOf(t)).toBeUndefined();
    const sil = t.statuses.find((s) => s.kind === 'silence')!;
    expect(sil).toBeDefined();
    expect(sil.ticks).toBeLessThanOrEqual(60);
    expect(sil.ticks).toBeGreaterThan(40);
  });

  it('emits exactly one markPop event on the payoff', () => {
    const { w, t } = marked();
    const pops: unknown[] = [];
    for (const fr of [{ 0: A }, ...idle(8)]) { step(w, fr); pops.push(...w.events.filter((e) => e.type === 'markPop')); }
    expect(pops).toHaveLength(1);
    expect(pops[0]).toMatchObject({ type: 'markPop', id: t.id });
  });

  it('another attacker\'s hit ignores the mark: normal damage, mark stays, no silence', () => {
    const w = createWorld(stage, 5);
    const v = addFighter(w, char('vesh'), 0, 0);
    const t = addFighter(w, char('kael'), 1, 1);
    const o = addFighter(w, char('kael'), 0, 0); // Vesh's teammate, id 2
    t.x = v.x + 30; t.z = v.z; t.facing = -1;
    run(w, as(0, mark)); run(w, idle(40));
    v.x -= 400;
    o.x = t.x - 30; o.z = t.z; o.facing = 1; t.hp = t.def.stats.hp;
    const base = char('kael').moves.attack1!.frames.reduce((s, f) => s + (f.hitbox?.damage ?? 0), 0);
    run(w, as(2, [A])); run(w, idle(10));
    expect(t.def.stats.hp - t.hp).toBe(base);
    expect(markOf(t)).toBeDefined();
    expect(hasStatus(t, 'silence')).toBe(false);
  });

  it('snapshot round trip carries the mark (attacker id intact) and the sim stays identical', () => {
    const { w, v, t } = duel();
    const m = addFighter(w, char('morrow'), 1, 1);
    m.x = 900; m.z = 110; m.facing = -1; m.mp = 200;
    run(w, as(0, mark));
    run(w, as(2, [D, D | Button.Down, D | Button.Down | J])); // Morrow lays a glyph while Vesh's mark ticks
    run(w, idle(30));
    expect(markOf(t)).toBeDefined();
    expect(w.projectiles.some((p) => p.defKey === 'glyph')).toBe(true);
    const reg = { vesh: char('vesh'), morrow: char('morrow'), kael: char('kael') };
    const w2 = restoreWorld(snapshotWorld(w), stage, reg);
    expect(markOf(w2.fighters[1]!)).toEqual(markOf(t));
    expect(snapshotWorld(w2)).toEqual(snapshotWorld(w));
    v.x = t.x - 30; w2.fighters[0]!.x = v.x;
    run(w, as(0, [A])); run(w2, as(0, [A]));
    run(w, idle(30)); run(w2, idle(30));
    expect(snapshotWorld(w2)).toEqual(snapshotWorld(w));
    expect(markOf(w2.fighters[1]!)).toBeUndefined(); // paid off in both
  });
});
