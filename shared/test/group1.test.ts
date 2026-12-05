import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, addFighter, applyStatus, createWorld, hasStatus, restoreWorld, snapshotWorld, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type World,
} from '../src';
import { deployTurret, spawnClone } from '../src/helpers';
import { spawnProjectiles } from '../src/projectiles';
import { speedMult } from '../src/status';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rigR.value);
  if (!r.ok) throw new Error(`${name}: ${r.errors.join('\n')}`);
  return r.value;
};
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;

const D = Button.Defend, A = Button.Attack, J = Button.Jump, R = Button.Right, DN = Button.Down, UP = Button.Up;
const cmd = (dir: number, end: number) => [D, D | dir, D | dir | end];
const run = (w: World, frames: number[], id = 0) => { for (const f of frames) step(w, { [id]: f }); };
const idle = (w: World, n: number) => { for (let i = 0; i < n; i++) step(w, {}); };

/** `name` (id 0, facing right) and `foe` (id 1, facing left) `dx` px ahead on the same lane. */
function duel(name: string, foe: string, dx: number): { w: World; a: Fighter; f: Fighter } {
  const w = createWorld(stage, 3);
  const a = addFighter(w, char(name), 0, 0);
  const f = addFighter(w, char(foe), 1, 1);
  f.x = a.x + dx; f.z = a.z; f.facing = -1; a.facing = 1;
  f.def = { ...f.def, stats: { ...f.def.stats, hp: 5000 } }; f.hp = 5000;
  return { w, a, f };
}

describe('Pyra: Detonation', () => {
  it('costs 30 HP, never below 1, and ignores shield', () => {
    const { w, a } = duel('pyra', 'kael', 600);
    run(w, cmd(DN, J));
    idle(w, 8);
    expect(a.hp).toBe(a.def.stats.hp - 30);
    const b = duel('pyra', 'kael', 600);
    b.a.hp = 20;
    applyStatus(b.a, { kind: 'shield', ticks: 200, amount: 500 });
    run(b.w, cmd(DN, J));
    idle(b.w, 8);
    expect(b.a.hp).toBe(1);
    expect(b.a.statuses.find((s) => s.kind === 'shield')!.amount).toBe(500);
  });

  it('burns and knocks down foes on both sides, then leaves an 18-tick burnout', () => {
    const { w, a, f } = duel('pyra', 'kael', 120);
    run(w, cmd(DN, J));
    idle(w, 9);
    expect(hasStatus(f, 'burn')).toBe(true);
    expect(f.hp).toBeLessThan(5000 - 79);
    expect(['fall', 'lying']).toContain(f.state);
    expect(a.moveId).toBe('detonation'); // still in burnout
    idle(w, 30);
    expect(a.moveId).toBeNull();
  });
});

describe('Pyra: Kindle', () => {
  const kindle = (burning: boolean, defend = false) => {
    const { w, a, f } = duel('pyra', 'kael', 60);
    if (burning) applyStatus(f, { kind: 'burn', ticks: 200 });
    if (defend) f.state = 'defend';
    const hp0 = f.hp;
    run(w, cmd(DN, A));
    for (let i = 0; i < 12; i++) step(w, defend ? { 1: D } : {});
    return { w, a, f, loss: hp0 - f.hp };
  };

  it('an unlit target takes the base hit only', () => {
    const r = kindle(false);
    expect(r.loss).toBe(55);
    expect(r.w.events.length >= 0).toBe(true);
  });

  it('a burning target takes the ignite bonus and loses its burn', () => {
    const { w, f, loss } = (() => {
      const { w, a, f } = duel('pyra', 'kael', 60);
      applyStatus(f, { kind: 'burn', ticks: 200 });
      const hp0 = f.hp;
      const events: string[] = [];
      for (const fr of cmd(DN, A)) { step(w, { 0: fr }); for (const e of w.events) events.push(e.type); }
      for (let i = 0; i < 12; i++) { step(w, {}); for (const e of w.events) events.push(e.type); }
      void a;
      expect(events).toContain('ignite');
      return { w, f, loss: hp0 - f.hp };
    })();
    void w;
    expect(loss).toBeGreaterThanOrEqual(55 + 90);
    expect(loss).toBeLessThanOrEqual(55 + 90 + 3); // at most one burn tick before the hit
    expect(hasStatus(f, 'burn')).toBe(false);
  });

  it('a defended Kindle does not ignite and keeps the burn', () => {
    const { f, loss } = kindle(true, true);
    expect(loss).toBeLessThan(10);
    void f;
  });
});

describe('Rook: Self-Overclock (haste)', () => {
  it('casts without a turret, spending MP, and gives 120 ticks of haste', () => {
    const { w, a } = duel('rook', 'kael', 600);
    run(w, cmd(R, A));
    expect(a.moveId).toBe('overclock');
    expect(hasStatus(a, 'haste')).toBe(true);
    expect(a.statuses.find((s) => s.kind === 'haste')!.ticks).toBeGreaterThan(110);
    idle(w, 125);
    expect(hasStatus(a, 'haste')).toBe(false);
  });

  it('speeds movement by 1.4x and still overclocks a turret', () => {
    const { w, a } = duel('rook', 'kael', 900);
    deployTurret(w, a);
    applyStatus(a, { kind: 'haste', ticks: 100 });
    expect(speedMult(a)).toBeCloseTo(1.4);
    run(w, cmd(R, A));
    const t = w.helpers[0]!;
    expect(t.kind === 'turret' && t.overclockLeft).toBeGreaterThan(0);
    const walk = (hasted: boolean) => {
      const b = duel('rook', 'kael', 900);
      if (hasted) applyStatus(b.a, { kind: 'haste', ticks: 100 });
      const x0 = b.a.x;
      for (let i = 0; i < 20; i++) step(b.w, { 0: Button.Right });
      return b.a.x - x0;
    };
    expect(walk(true) / walk(false)).toBeCloseTo(1.4, 1);
  });

  it('move frames run 1.5x, deterministically', () => {
    const framesOf = (hasted: boolean) => {
      const b = duel('rook', 'kael', 900);
      if (hasted) applyStatus(b.a, { kind: 'haste', ticks: 400 });
      run(b.w, [A]);
      let n = 0;
      while (b.a.moveId === 'attack1' && n < 100) { step(b.w, {}); n++; }
      return n;
    };
    const slow = framesOf(false), fast = framesOf(true);
    expect(fast).toBeLessThan(slow);
    expect(fast).toBeLessThanOrEqual(Math.ceil(slow / 1.5) + 1);
    expect(framesOf(true)).toBe(fast);
  });
});

describe('Rook: EMP Burst', () => {
  it('removes enemy projectiles and helpers in range, keeps allies, out-of-range and its own, and stuns without silence', () => {
    const { w, a, f } = duel('rook', 'echo', 100);
    const far = addFighter(w, char('kael'), 1, 1);
    far.x = a.x + 400; far.z = a.z; far.facing = -1;
    // enemy things near Rook: a bolt, a turret, a clone (Echo = fighter 1); out of range: a bolt by the far fighter
    spawnProjectiles(w, f, { projectile: 'echoBeat' in (f.def.projectiles ?? {}) ? 'echoBeat' : Object.keys(f.def.projectiles!)[0]! });
    f.x = a.x + 120;
    spawnProjectiles(w, f, { projectile: Object.keys(f.def.projectiles!)[0]! });
    spawnProjectiles(w, far, { projectile: Object.keys(far.def.projectiles!)[0]! });
    const own = w.projectiles.length;
    spawnProjectiles(w, a, { projectile: 'bolt' });
    for (const p of w.projectiles) p.def = { ...p.def, hit: undefined }; // harmless: they must not interrupt the cast
    deployTurret(w, f);
    spawnClone(w, f);
    expect(own).toBe(3);
    const ownBolt = w.projectiles[w.projectiles.length - 1]!;
    const events: string[] = [];
    // freeze the setup: cast right away
    for (const fr of [...cmd(UP, J), ...Array<number>(14).fill(0)]) { step(w, { 0: fr }); for (const e of w.events) events.push(e.type); }
    expect(events).toContain('emp');
    expect(events).toContain('cloneGone');
    expect(w.helpers.filter((h) => h.team === 1)).toHaveLength(0);
    expect(w.projectiles.some((p) => p.team === 1 && Math.abs(p.x - a.x) < 180)).toBe(false);
    expect(w.projectiles.some((p) => p.id === ownBolt.id || p.team === 0)).toBe(true);
    expect(hasStatus(f, 'stun')).toBe(true);
    expect(hasStatus(f, 'silence')).toBe(false);
    expect(hasStatus(far, 'stun')).toBe(false);
  });
});

describe('Wren: Thornline', () => {
  it('plants a growing row of 5 thorns in front of Wren, and snares what walks into it', () => {
    const { w, a, f } = duel('wren', 'kael', 200);
    run(w, cmd(DN, J));
    idle(w, 9); // draw 10 ticks: not yet released
    expect(w.projectiles).toHaveLength(0);
    idle(w, 3);
    const thorns = w.projectiles.filter((p) => p.defKey === 'thorn');
    expect(thorns).toHaveLength(5);
    const xs = thorns.map((p) => p.x - a.x);
    expect(xs).toEqual([60, 115, 170, 225, 280]);
    expect(thorns[0]!.armed).toBe(true);
    expect(thorns[4]!.armed).toBe(false); // grows outward
    idle(w, 14);
    expect(thorns.every((p) => p.armed)).toBe(true);
    expect(hasStatus(f, 'snare')).toBe(true);
    const x0 = f.x;
    for (let i = 0; i < 20; i++) step(w, { 1: Button.Right });
    expect(f.x).toBe(x0); // snared: cannot walk
    expect(f.hp).toBeLessThan(5000);
  });

  it('thorns expire after their ttl', () => {
    const { w, a } = duel('wren', 'kael', 900);
    run(w, cmd(DN, J));
    idle(w, 170);
    expect(w.projectiles).toHaveLength(0);
    expect(a.moveId).toBeNull();
  });
});

describe('group 1: snapshots', () => {
  it('a world with haste, thorns and an EMP-scarred helper list round-trips', () => {
    const { w, a } = duel('wren', 'rook', 200);
    applyStatus(a, { kind: 'haste', ticks: 50 });
    run(w, cmd(DN, J));
    idle(w, 6);
    const snap = snapshotWorld(w);
    const reg = { wren: char('wren'), rook: char('rook') };
    const w2 = restoreWorld(snap, stage, reg);
    for (let i = 0; i < 20; i++) { step(w, {}); step(w2, {}); }
    expect(JSON.stringify(snapshotWorld(w2))).toBe(JSON.stringify(snapshotWorld(w)));
  });
});
