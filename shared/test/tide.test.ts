import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, FREEZE_SHATTER_BONUS, addFighter, createWorld, hasStatus, step, validateCharacter, validateRig, validateStage,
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

const D = Button.Defend, A = Button.Attack, J = Button.Jump, R = Button.Right, DN = Button.Down;
const cmd = (dir: number, end: number) => [D, D | dir, D | dir | end];
const idle = (n: number) => Array.from({ length: n }, () => 0);

/** Tide (id 0, facing right) and a Brakka dummy (id 1) `dx` px ahead; Tide has full MP. */
function duel(dx: number): { w: World; t: Fighter; f: Fighter } {
  const w = createWorld(stage, 3);
  const t = addFighter(w, char('tide'), 0, 0);
  const f = addFighter(w, char('brakka'), 1, 1);
  f.x = t.x + dx; f.z = t.z; f.facing = -1; t.facing = 1;
  t.mp = 300;
  return { w, t, f };
}
const run = (w: World, inputs: number[]) => { for (const i of inputs) step(w, { 0: i }); };
const events = (w: World) => w.events;

/** Freeze `f` with a pillar cast (the pillar stands 70 px ahead). */
function freeze(): { w: World; t: Fighter; f: Fighter } {
  const s = duel(70);
  run(s.w, cmd(DN, A));
  for (let i = 0; i < 40 && !hasStatus(s.f, 'freeze'); i++) run(s.w, [0]);
  expect(hasStatus(s.f, 'freeze')).toBe(true);
  return s;
}

describe('freeze', () => {
  it('holds the fighter in place: no slide, no walking, no attacking', () => {
    const { w, f } = freeze();
    const x = f.x;
    for (let i = 0; i < 30; i++) step(w, { 1: Button.Left | A });
    expect(f.x).toBe(x);
    expect(f.state).toBe('hurt');
    expect(hasStatus(f, 'freeze')).toBe(true);
    expect(f.moveId).toBeNull();
  });

  it('thaws after its duration straight back to idle', () => {
    const { w, f } = freeze();
    for (let i = 0; i < 60; i++) step(w, {});
    expect(hasStatus(f, 'freeze')).toBe(false);
    expect(f.state).toBe('idle');
  });

  it('shatter: the next undefended hit adds the bonus, removes the freeze, knocks down and pushes a shatter event', () => {
    const { w, t, f } = freeze();
    // let the pillars expire so only Tide's punch lands
    for (let i = 0; i < 30; i++) step(w, {});
    expect(hasStatus(f, 'freeze')).toBe(true);
    t.x = f.x - 40; t.z = f.z; t.facing = 1;
    const hp = f.hp;
    let sawShatter = false, hit: Extract<ReturnType<typeof events>[number], { type: 'hit' }> | undefined;
    for (let i = 0; i < 8; i++) {
      step(w, { 0: i === 0 ? A : 0 });
      for (const e of events(w)) {
        if (e.type === 'shatter') { sawShatter = true; expect(e.id).toBe(f.id); }
        if (e.type === 'hit') hit = e;
      }
      if (hit) break;
    }
    expect(hit).toBeDefined();
    expect(sawShatter).toBe(true);
    expect(hit!.knockdown).toBe(true);
    expect(hit!.damage).toBe(25 + FREEZE_SHATTER_BONUS); // attack1 + bonus
    expect(hp - f.hp).toBe(25 + FREEZE_SHATTER_BONUS);
    expect(hasStatus(f, 'freeze')).toBe(false);
    expect(f.state).toBe('fall');
  });

  it('a knockdown hit does not freeze', () => {
    const { w, t, f } = duel(70);
    f.fall = 200; // still over the knockdown threshold when the pillar erupts, after decay
    run(w, cmd(DN, A));
    for (let i = 0; i < 30; i++) run(w, [0]);
    expect(t.mp).toBeLessThan(300);
    expect(hasStatus(f, 'freeze')).toBe(false);
    expect(f.state === 'fall' || f.state === 'lying' || f.state === 'getUp').toBe(true);
  });

  it('an airborne target is knocked down, not frozen', () => {
    const { w, f } = duel(70);
    f.y = 30; f.vy = 4;
    run(w, cmd(DN, A));
    for (let i = 0; i < 12; i++) run(w, [0]);
    expect(hasStatus(f, 'freeze')).toBe(false);
  });
});

describe('Ice Pillars', () => {
  it('erupt one after another, a row moving away from Tide, 3-4 ticks apart', () => {
    const { w, t } = duel(600);
    run(w, cmd(DN, A));
    const armedAt: number[] = [];
    const seen = new Set<number>();
    for (let i = 0; i < 30; i++) {
      run(w, [0]);
      for (const p of w.projectiles.filter((q) => q.defKey === 'icePillar')) {
        if (p.armed && !seen.has(p.id)) { seen.add(p.id); armedAt.push(w.tick); }
      }
    }
    const pillars = w.projectiles.filter((p) => p.defKey === 'icePillar').sort((a, b) => a.id - b.id);
    expect(pillars).toHaveLength(4);
    expect(pillars.map((p) => p.x - t.x)).toEqual([70, 130, 190, 250]);
    expect(armedAt).toHaveLength(4);
    expect(armedAt.slice(1).map((v, i) => v - armedAt[i]!)).toEqual([3, 4, 4]); // pillar 1 arms on its spawn tick, which already counts one tick of pillar 2's delay
    expect(pillars.every((p) => p.def.stationary && p.def.hit!.status!.kind === 'freeze')).toBe(true);
  });

  it('unarmed pillars hit nobody: a foe at the far end is struck only when its pillar erupts', () => {
    const { w, f } = duel(250);
    const first: number[] = [];
    run(w, cmd(DN, A));
    for (let i = 0; i < 30; i++) {
      run(w, [0]);
      if (events(w).some((e) => e.type === 'hit' && e.target === f.id)) first.push(i);
    }
    expect(first).toHaveLength(1);
    expect(f.hp).toBe(f.def.stats.hp - 30);
    expect(hasStatus(f, 'freeze')).toBe(true);
    // it took the 4th pillar: 8 + 12 ticks of delay after the cast frames, well after the first pillar
    expect(first[0]!).toBeGreaterThan(14);
  });
});

describe('Tidal Wave', () => {
  it('carries a foe along and re-hits it every 6 ticks without spending pierce', () => {
    const { w, t, f } = duel(100);
    run(w, cmd(R, J));
    const x0 = f.x;
    let hitTicks: number[] = [];
    for (let i = 0; i < 50; i++) {
      step(w, {});
      if (events(w).some((e) => e.type === 'hit' && e.target === f.id)) hitTicks.push(w.tick);
    }
    expect(hitTicks.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < hitTicks.length; i++) expect(hitTicks[i]! - hitTicks[i - 1]!).toBeGreaterThanOrEqual(6);
    expect(f.x).toBeGreaterThan(x0 + 30);
    expect(f.hp).toBe(f.def.stats.hp - hitTicks.length * 19);
    const wave = w.projectiles.find((p) => p.defKey === 'tidalWave');
    expect(wave === undefined || wave.hitsLeft === 8 - 1).toBe(true); // one distinct target spent pierce once
  });
});
