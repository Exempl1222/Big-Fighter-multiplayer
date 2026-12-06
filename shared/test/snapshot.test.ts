import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  Button, InputBuffer, addFighter, applyStatus, checksumWorld, createWorld, pickUp, restoreWorld, snapshotWorld, step,
  validateCharacter, validateRig, validateStage, type CharacterDef, type CharacterRegistry, type World, type WorldSnapshot,
} from '../src';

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

const defs = ['morrow', 'tide', 'rook', 'echo', 'wren', 'pyra'].map(char);
const registry: CharacterRegistry = Object.fromEntries(defs.map((d) => [d.id, d]));

const D = Button.Defend, A = Button.Attack, J = Button.Jump;
const R = Button.Right, DN = Button.Down, UP = Button.Up;

/** Scripted inputs per fighter id, keyed by tick (driven, not hand-set): commands are Defend, direction, Attack. */
const script: Record<number, Record<number, number>> = {
  0: { 1: D, 2: D | R, 3: D | R | A },                      // Morrow D>A seekerOrbs (homing)
  1: { 1: D, 2: D | DN, 3: D | DN | A },                    // Tide DvA icePillar
  2: { 1: D, 2: D | DN, 3: D | DN | A },                    // Rook DvA deployTurret
  3: { 1: D, 2: D | UP, 3: D | UP | A },                    // Echo D^A echoClone (a fighting clone helper)
  4: { 1: D, 2: D | UP, 3: D | UP | A, 4: A, 5: A, 6: A, 7: A, 8: A, 9: A, 10: A, 11: A, 12: A, 13: A, 14: A }, // Wren D^A chargedShot, attack held
  5: { 12: D, 13: D | R },                                  // Pyra: half-entered command (Defend, forward, no finisher)
};
const SETUP_TICKS = 14;

function midMatch(): World {
  const w = createWorld(stage, 12345);
  const spots: [number, number, number][] = [[400, 100, 0], [700, 100, 1], [450, 120, 0], [800, 110, 1], [380, 80, 0], [750, 130, 1]];
  defs.forEach((d, i) => {
    const f = addFighter(w, d, spots[i]![2], i % 2);
    f.x = spots[i]![0]; f.z = spots[i]![1]; f.facing = spots[i]![2] === 0 ? 1 : -1;
  });
  // direct state setup: a burn on Echo, and Pyra holds the crate
  applyStatus(w.fighters[3]!, { kind: 'burn', ticks: 200, amount: 0 });
  const crate = w.items[0]!;
  crate.x = w.fighters[5]!.x; crate.z = w.fighters[5]!.z;
  pickUp(w.fighters[5]!, crate);
  for (let t = 1; t <= SETUP_TICKS; t++) {
    const inputs: Record<number, number> = {};
    for (const id of Object.keys(script)) inputs[+id] = script[+id]![t] ?? 0;
    step(w, inputs);
    if (t === 4) applyStatus(w.fighters[0]!, { kind: 'shield', ticks: 400, amount: 80 }); // direct: ward only shields allies in range
  }
  return w;
}

/** Deterministic pseudo-random inputs (no Math.random): same for every world given the tick. */
const noise = (tick: number, id: number): number => {
  let s = (Math.imul(tick + 1, 0x9e3779b1) ^ Math.imul(id + 7, 0x85ebca6b)) >>> 0;
  s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) >>> 0;
  const r = s >>> 24;
  const dirs = [0, R, Button.Left, UP, DN, R | A, D | R | A, D | DN | A, J, D | R | J, A, D];
  return dirs[r % dirs.length]!;
};
const drive = (w: World, n: number) => {
  for (let i = 0; i < n; i++) {
    const inputs: Record<number, number> = {};
    for (const f of w.fighters) inputs[f.id] = noise(w.tick, f.id);
    step(w, inputs);
  }
};
const sims = (w: World) => ({ snap: snapshotWorld(w), events: w.events });

describe('snapshot', () => {
  it('mid-match fixture covers every state the brief names', () => {
    const w = midMatch();
    expect(w.projectiles.some((p) => p.def.homing)).toBe(true);
    expect(w.projectiles.some((p) => p.defKey === 'icePillar')).toBe(true);
    expect(w.helpers.some((h) => h.kind === 'turret')).toBe(true);
    expect(w.helpers.some((h) => h.kind === 'clone')).toBe(true);
    expect(w.fighters.some((f) => f.statuses.some((s) => s.kind === 'burn'))).toBe(true);
    expect(w.fighters.some((f) => f.statuses.some((s) => s.kind === 'shield'))).toBe(true);
    expect(w.items.some((i) => i.heldBy !== null)).toBe(true);
    expect(w.fighters[4]!.chargeTicks).toBeGreaterThan(0);
    expect(w.fighters[5]!.input.toJSON().frames.length).toBeGreaterThan(0);
  });

  it('snapshot is JSON-safe (JSON round-trip deep-equals)', () => {
    const s = snapshotWorld(midMatch());
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('carries the combo state (chainBranch, juggle) on fighters and clone bodies, through restore', () => {
    const w = midMatch();
    w.fighters[0]!.chainBranch = 'attack3'; w.fighters[1]!.juggle = 3;
    const s = snapshotWorld(w);
    expect(s.fighters.map((f) => [f.chainBranch, f.juggle]).slice(0, 2)).toEqual([['attack3', 0], [null, 3]]);
    for (const h of s.helpers) if (h.kind === 'clone') expect([h.body.chainBranch, h.body.juggle]).toEqual([null, 0]);
    const r = restoreWorld(JSON.parse(JSON.stringify(s)) as WorldSnapshot, stage, registry);
    expect([r.fighters[0]!.chainBranch, r.fighters[1]!.juggle]).toEqual(['attack3', 3]);
    expect(snapshotWorld(r)).toEqual(s);
  });

  it('carries the move instance (moveSeq) and a basic shot link (Projectile.link) through restore', () => {
    const w = midMatch();
    w.fighters[4]!.moveSeq = 7;
    w.projectiles[0]!.link = 7;
    const s = snapshotWorld(w);
    expect(s.fighters[4]!.moveSeq).toBe(7);
    expect(s.projectiles[0]!.link).toBe(7);
    for (const p of s.projectiles.slice(1)) expect(p.link).toBe(-1); // nothing in the fixture is fired by a cancellable basic
    for (const h of s.helpers) if (h.kind === 'clone') expect(typeof h.body.moveSeq).toBe('number');
    const r = restoreWorld(JSON.parse(JSON.stringify(s)) as WorldSnapshot, stage, registry);
    expect(r.fighters[4]!.moveSeq).toBe(7);
    expect(r.projectiles[0]!.link).toBe(7);
    expect(snapshotWorld(r)).toEqual(s);
  });

  it('snapshot is a deep copy', () => {
    const w = midMatch();
    const s = snapshotWorld(w);
    const before = JSON.stringify(s);
    w.fighters[0]!.x += 99; w.fighters[0]!.history[0]!.x += 1; w.fighters[0]!.statuses.push({ kind: 'slow', ticks: 1, amount: 0 });
    w.fighters[5]!.input.push(Button.Attack); w.projectiles[0]!.x += 5; w.items[0]!.x += 5;
    for (const h of w.helpers) if (h.kind === 'clone') { h.body.x += 3; h.queue.push(1); }
    expect(JSON.stringify(s)).toBe(before);
  });

  it('restore then step 300 ticks equals never-serialised world', () => {
    const a = midMatch();
    const restored = restoreWorld(JSON.parse(JSON.stringify(snapshotWorld(a))) as WorldSnapshot, stage, registry);
    expect(restored.events).toEqual([]);
    expect(snapshotWorld(restored)).toEqual(snapshotWorld(a));
    for (let i = 0; i < 300; i++) {
      drive(a, 1); drive(restored, 1);
      if (i % 50 === 49) expect(snapshotWorld(restored)).toEqual(snapshotWorld(a));
    }
    expect(sims(restored)).toEqual(sims(a));
    expect(restored.tick).toBe(a.tick);
  });

  it('checksum equal for equal worlds and differs after one tick of different input', () => {
    const a = midMatch(), b = midMatch();
    expect(checksumWorld(a)).toBe(checksumWorld(b));
    expect(Number.isInteger(checksumWorld(a))).toBe(true);
    step(a, { 0: Button.Right }); step(b, { 0: Button.Left });
    expect(checksumWorld(a)).not.toBe(checksumWorld(b));
  });

  it('restored world keeps fighters[i].id === i', () => {
    const r = restoreWorld(snapshotWorld(midMatch()), stage, registry);
    r.fighters.forEach((f, i) => expect(f.id).toBe(i));
    r.items.forEach((it, i) => expect(it.id).toBe(i));
  });

  it('InputBuffer toJSON/fromJSON round-trips including consumed press bits', () => {
    const b = new InputBuffer();
    for (const f of [D, D | R, D | R | A]) b.push(f);
    b.matchCommand(1);
    const c = InputBuffer.fromJSON(JSON.parse(JSON.stringify(b.toJSON())));
    expect(c.toJSON()).toEqual(b.toJSON());
    expect(c.pressed(A)).toBe(b.pressed(A));
  });

  it('no Math.hypot/sin/cos/tan/atan/exp/log/pow in shared/src except rig.ts', () => {
    const dir = new URL('../src/', import.meta.url);
    const bad = /Math\.(hypot|sin|cos|tan|atan2?|asin|acos|exp|log\d*|pow|cbrt|sinh|cosh|tanh)\b/;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.ts') || file === 'rig.ts') continue;
      const src = readFileSync(new URL(file, dir), 'utf8');
      expect(bad.test(src), file).toBe(false);
      expect(/\*\*/.test(src.replace(/\/\*\*[\s\S]*?\*\//g, '')), `${file} uses **`).toBe(false);
    }
  });
});

describe('dataVersion', () => {
  it('is stable under key and registry order, and changes with the data', async () => {
    const { dataVersion } = await import('../src');
    const a = { kael: { id: 'kael', hp: 100, nested: { x: 1, y: 2 } }, brakka: { id: 'brakka', hp: 120, nested: { x: 3, y: 4 } } } as any;
    const b = { brakka: { nested: { y: 4, x: 3 }, hp: 120, id: 'brakka' }, kael: { nested: { y: 2, x: 1 }, id: 'kael', hp: 100 } } as any;
    const stage = { id: 's', width: 10, spawns: [{ x: 1, z: 2 }] } as any;
    const stage2 = { spawns: [{ z: 2, x: 1 }], width: 10, id: 's' } as any;
    const other = { id: 'r', width: 20, spawns: [] } as any;
    expect(dataVersion(a, [stage, other])).toBe(dataVersion(b, [other, stage2]));
    expect(dataVersion(a, [stage])).toBeGreaterThanOrEqual(0);
    expect(dataVersion(a, [stage, other])).not.toBe(dataVersion(a, [stage]));
    b.kael.hp = 101;
    expect(dataVersion(a, [stage])).not.toBe(dataVersion(b, [stage]));
    expect(dataVersion(a, [{ ...stage, width: 11 }])).not.toBe(dataVersion(a, [stage]));
  });
});
