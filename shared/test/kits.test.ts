import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import {
  BURN_DAMAGE, Button, MP_MAX, MP_REGEN_PER_TICK, addFighter, createWorld, hasStatus, step, validateCharacter, validateRig,
  validateStage, type CharacterDef, type Fighter, type MoveDef, type World,
} from '../src';
import { isInvulnerable } from '../src/fighter';
import { testChar } from './fixtures';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const rig = rigR.value;
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rig);
  if (!r.ok) throw new Error(`${name}: ${r.errors.join('\n')}`);
  return r.value;
};
const stageParse = validateStage(load('../../data/stages/training-yard.json'));
if (!stageParse.ok) throw new Error('stage invalid');
const stage = stageParse.value;

const D = Button.Defend, A = Button.Attack, J = Button.Jump;
const DIR = { '>': Button.Right, v: Button.Down, '^': Button.Up } as const;
type Cmd = 'D>A' | 'DvA' | 'D^A' | 'D>J' | 'DvJ' | 'D^J';
/** Defend, then a direction, then Attack/Jump: three consecutive frames, exactly like the input tests. */
const frames = (cmd: Cmd): number[] => {
  const dir = DIR[cmd[1] as keyof typeof DIR];
  return [D, D | dir, D | dir | (cmd[2] === 'A' ? A : J)];
};

/** Hit-point sponge with idle-only moves: the dummy never acts, so every effect on it comes from the kit. */
const dummyDef = (): CharacterDef => testChar({ stats: { hp: 5000 } });
const dummyHp = dummyDef().stats.hp;

interface Spot { dx: number; dz?: number }
interface Ctx {
  w: World; a: Fighter; dummies: Fighter[]; x0: number; z0: number; mp0: number; move: MoveDef; def: CharacterDef;
  /** hit events by the attacker so far (setup included) */ hits: number;
  /** summed damage of those hit events */ dealt: number;
  /** attacker x after every step so far, index = step number */ xs: number[];
  /** attacker mp just before the cast tick (the third command frame) */ mpBefore: number;
  /** step one tick as the attacker (input) and, if the row has a foe, as team 1's first fighter (foeInput) */ tick: (input: number, foeInput?: number) => void;
}

/** Attacker (id 0, spawn 0 facing right) plus one dummy per spot (team 1) at the given offsets from the attacker. */
function arena(def: CharacterDef, spots: Spot[], foe?: () => CharacterDef): { w: World; a: Fighter; dummies: Fighter[] } {
  const w = createWorld(stage, 1);
  const a = addFighter(w, def, 0, 0);
  const dummies = spots.map((s, i) => {
    const d = addFighter(w, i === 0 && foe ? foe() : dummyDef(), 1, 1);
    d.x = a.x + s.dx; d.z = a.z + (s.dz ?? 0); d.facing = -1;
    return d;
  });
  return { w, a, dummies };
}
const tickAll = (w: World, input = 0) => step(w, { 0: input });

interface Row {
  label: string; fighter: string; cmd: Cmd; moveId: string; mp: number;
  spots: Spot[]; ticks: number;
  /** replaces the idle-only dummy at spots[0] (e.g. a real fighter that attacks) */ foe?: { def: () => CharacterDef; input: (i: number) => number };
  /** attacker input on post-cast tick i (default 0: a tap) */ input?: (i: number) => number;
  /** runs before the cast, stepping the world through c.tick */ setup?: (c: Ctx) => void;
  /** MP the special gives back on the cast tick */ refund?: number;
  /** called every tick after stepping (e.g. to keep a dummy in reach) */ each?: (c: Ctx) => void;
  /** asserts the primary effect after `ticks` more ticks */ check: (c: Ctx) => void;
}

const hpLoss = (d: Fighter) => d.def.stats.hp - d.hp;
const hitEvents = (w: World) => w.events.flatMap((e) => (e.type === 'hit' ? [e] : []));
const frameWithHitbox = (m: MoveDef) => m.frames.filter((f) => f.hitbox).map((f) => f.hitbox!);
const sumHits = (m: MoveDef) => frameWithHitbox(m).reduce((s, h) => s + h.damage, 0);
const invulnTicks = (m: MoveDef) => m.frames.filter((f) => f.invuln).reduce((s, f) => s + f.ticks, 0);
const pin = (i: number, dx: number) => (c: Ctx) => { c.dummies[i]!.x = c.a.x + dx; };

/** Rook deploys a turret, waits for the move to finish, and the cast row then runs against a live turret. */
const deployFirst = (c: Ctx) => {
  for (const f of frames('DvA')) c.tick(f);
  for (let i = 0; i < 30; i++) c.tick(0);
};
/** Run (double-tap right, then hold) and pin the first dummy `gap` px ahead: the running-grab rows cast straight after. */
const runInto = (gap: number) => (c: Ctx) => {
  for (const f of [Button.Right, 0, Button.Right, Button.Right, Button.Right, Button.Right, Button.Right]) c.tick(f);
  expect(c.a.state).toBe('run');
  c.dummies[0]!.x = c.a.x + gap;
};
const rows: Row[] = [
  // ---- Kael
  { label: 'Kael D>A Gale Shot', fighter: 'kael', cmd: 'D>A', moveId: 'galeShot', mp: 50, spots: [{ dx: 200 }], ticks: 40,
    check: ({ def, dummies }) => {
      const p = def.projectiles!.galeShot!;
      expect(p).toMatchObject({ speed: 11, ttl: 60, hit: { damage: 55, knockback: [6, 3], hitstun: 12, fall: 30 } });
      expect(hpLoss(dummies[0]!)).toBe(p.hit!.damage);
    } },
  { label: 'Kael D^A Updraft (spinKick)', fighter: 'kael', cmd: 'D^A', moveId: 'spinKick', mp: 80, spots: [{ dx: 30 }], ticks: 20,
    check: ({ move, dummies }) => {
      const h = frameWithHitbox(move)[0]!;
      expect(move.frames.every((f) => f.vy === undefined)).toBe(true); // a grounded launcher: the target flies, not Kael
      expect(h).toMatchObject({ damage: 60, knockback: [4, 9], fall: 60 });
      expect(hpLoss(dummies[0]!)).toBe(h.damage);
      expect(['fall', 'lying']).toContain(dummies[0]!.state); // fall 60 knocks down
    } },
  { label: 'Kael D>J Cyclone Dash', fighter: 'kael', cmd: 'D>J', moveId: 'cyclone', mp: 150, spots: [{ dx: 40 }], ticks: 40,
    each: pin(0, 40),
    check: ({ move, dummies, hits }) => {
      const hbs = frameWithHitbox(move);
      expect(hbs).toHaveLength(3);
      expect(hbs.map((h) => h.damage)).toEqual([36, 36, 36]);
      expect(hbs.map((h) => h.rehit)).toEqual([4, 4, 4]);
      expect(hbs[2]!.fall).toBe(60);
      expect(move.frames.filter((f) => f.vx === 10).reduce((s, f) => s + f.ticks, 0)).toBe(12);
      expect(hpLoss(dummies[0]!)).toBe(sumHits(move));
      expect(hits).toBe(3);
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
    } },
  // ---- Brakka
  { label: 'Brakka D>A Boulder Toss', fighter: 'brakka', cmd: 'D>A', moveId: 'boulderToss', mp: 75, spots: [{ dx: 120 }], ticks: 40,
    check: ({ def, dummies }) => {
      const p = def.projectiles!.boulder!;
      expect(p).toMatchObject({ speed: 8, vy: 9, gravity: true, hit: { damage: 70, knockback: [7, 6], fall: 100 } });
      expect(hpLoss(dummies[0]!)).toBe(p.hit!.damage);
    } },
  { label: 'Brakka DvA Ground Slam', fighter: 'brakka', cmd: 'DvA', moveId: 'groundSlam', mp: 150, spots: [{ dx: -50 }], ticks: 30,
    check: ({ move, dummies }) => {
      const h = frameWithHitbox(move)[0]!;
      expect(h).toMatchObject({ x: -180, w: 360, zRange: 60, damage: 120, knockback: [3, 9], fall: 100 });
      expect(hpLoss(dummies[0]!)).toBe(h.damage);
    } },
  { label: 'Brakka DvJ Fault Line', fighter: 'brakka', cmd: 'DvJ', moveId: 'faultLine', mp: 100, spots: [{ dx: 120 }, { dx: 200 }], ticks: 50,
    check: ({ def, dummies }) => {
      const p = def.projectiles!.faultLine!;
      expect(p).toMatchObject({ speed: 8, h: 20, pierce: 6, ttl: 120, hit: { damage: 70, knockback: [2, 8], fall: 60 } });
      expect(p.spawn?.y).toBe(0);
      for (const d of dummies) expect(hpLoss(d)).toBe(p.hit!.damage); // pierces: both dummies hit
    } },
  // ---- Morrow
  { label: 'Morrow D>A Seeker Orbs', fighter: 'morrow', cmd: 'D>A', moveId: 'seekerOrbs', mp: 80, spots: [{ dx: 250 }], ticks: 80,
    check: ({ def, move, dummies }) => {
      const spawn = move.frames.find((f) => f.spawn)!.spawn!;
      const p = def.projectiles![spawn.projectile]!;
      expect(spawn).toMatchObject({ count: 2, zSpread: 10 });
      expect(spawn.vzSpread ?? 0).toBe(0);
      expect(p).toMatchObject({ speed: 7, homing: 0.25, ttl: 90, hit: { damage: 28, hitstun: 12 } });
      expect(hpLoss(dummies[0]!)).toBe(2 * p.hit!.damage);
    } },
  { label: 'Morrow D^A Starfall', fighter: 'morrow', cmd: 'D^A', moveId: 'starfall', mp: 150, spots: [{ dx: 300 }], ticks: 90,
    check: ({ def, dummies, move }) => {
      const p = def.projectiles!.starfall!;
      expect(move.frames[0]!.requires).toBe('target');
      expect(p).toMatchObject({ target: 'nearestEnemy', delay: 30, fallFrom: 300, vy: -18, w: 130, zRange: 45, hit: { damage: 100, fall: 100 } });
      expect(p.ttl).toBeGreaterThan(p.delay! + Math.ceil(p.fallFrom! / -p.vy!));
      expect(hpLoss(dummies[0]!)).toBe(p.hit!.damage);
    } },
  { label: 'Morrow DvJ Glyph Trap (floor trap, launches the first enemy)', fighter: 'morrow', cmd: 'DvJ', moveId: 'glyphTrap', mp: 60, spots: [{ dx: 90 }], ticks: 20,
    check: ({ def, move, dummies, w }) => {
      expect(def.projectiles!.glyph).toMatchObject({ speed: 0, pierce: 1, maxActive: 2, ttl: 450, hit: { damage: 55, knockback: [2, 9], hitstun: 14, fall: 100 } });
      expect(def.projectiles!.glyph!.stationary).toBeUndefined();
      expect(move.frames[0]!.ticks).toBe(12);
      expect(hpLoss(dummies[0]!)).toBe(55);
      expect(['fall', 'lying', 'getUp']).toContain(dummies[0]!.state);
      expect(w.projectiles).toHaveLength(0); // consumed
    } },
  { label: 'Morrow D^J Ward (self)', fighter: 'morrow', cmd: 'D^J', moveId: 'ward', mp: 100, spots: [], ticks: 2,
    check: ({ a, move }) => {
      const ally = move.frames.find((f) => f.allyStatus)!.allyStatus!;
      expect(ally).toEqual({ status: { kind: 'shield', ticks: 150, amount: 80 }, range: 200 });
      const s = a.statuses.find((x) => x.kind === 'shield')!;
      expect(s.amount).toBe(ally.status.amount);
      expect(s.ticks).toBeGreaterThan(ally.status.ticks - 10);
      expect(s.ticks).toBeLessThanOrEqual(ally.status.ticks);
    } },
  // ---- Vesh
  { label: 'Vesh D>A Umbral Claw', fighter: 'vesh', cmd: 'D>A', moveId: 'umbralClaw', mp: 70, spots: [{ dx: 40 }], ticks: 40,
    each: pin(0, 40),
    check: ({ move, dummies, hits }) => {
      expect(hits).toBe(3);
      const hbs = frameWithHitbox(move);
      expect(hbs.map((h) => h.damage)).toEqual([19, 19, 19]);
      expect(hbs.map((h) => h.rehit)).toEqual([3, 3, 3]);
      expect(hbs[2]!.fall).toBe(60);
      expect(move.frames.filter((f) => f.vx === 7).reduce((s, f) => s + f.ticks, 0)).toBe(9);
      expect(hpLoss(dummies[0]!)).toBe(sumHits(move));
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
    } },
  { label: 'Vesh D>J Shade Step', fighter: 'vesh', cmd: 'D>J', moveId: 'shadeStep', mp: 80, spots: [{ dx: 300, dz: -50 }], ticks: 30,
    check: ({ a, dummies, move }) => {
      const d = dummies[0]!;
      expect(move.frames[0]!.requires).toBe('target');
      expect(move.frames.find((f) => f.teleport)!.teleport).toEqual({ to: 'behindTarget' });
      expect(Math.abs(a.x - d.x)).toBe(40);
      expect(a.x).toBe(d.x - 40 * d.facing); // behind the target
      expect(a.z).toBe(d.z);
      expect(a.facing).toBe(d.facing); // same facing as the target: looking at their back, i.e. facing them
      expect(invulnTicks(move)).toBe(6);
    } },
  { label: 'Vesh DvJ Smoke Veil', fighter: 'vesh', cmd: 'DvJ', moveId: 'smokeVeil', mp: 150, spots: [], ticks: 2,
    check: ({ a, move }) => {
      const st = move.frames.find((f) => f.selfStatus)!.selfStatus!;
      expect(st).toEqual({ kind: 'invisible', ticks: 90 });
      expect(hasStatus(a, 'invisible')).toBe(true);
      expect(a.statuses.find((s) => s.kind === 'invisible')!.ticks).toBeGreaterThan(80);
    } },
  // ---- Tide
  { label: 'Tide D>A Undertow', fighter: 'tide', cmd: 'D>A', moveId: 'undertow', mp: 75, spots: [{ dx: 150 }], ticks: 40,
    check: ({ def, dummies, a }) => {
      const p = def.projectiles!.undertow!;
      expect(p).toMatchObject({ speed: 9, hit: { damage: 40, knockback: [-6, 2], status: { kind: 'slow', ticks: 60 } } });
      const d = dummies[0]!;
      expect(hpLoss(d)).toBe(p.hit!.damage);
      expect(hasStatus(d, 'slow')).toBe(true);
      // pulled toward the caster: ends up closer than a wall-push would leave it
      expect(d.x).toBeLessThan(a.x + 150);
    } },
  { label: 'Tide DvA Ice Pillars', fighter: 'tide', cmd: 'DvA', moveId: 'icePillars', mp: 150, spots: [{ dx: 70 }, { dx: 250 }], ticks: 32,
    check: ({ def, dummies, move, hits }) => {
      const p = def.projectiles!.icePillar!;
      expect(p).toMatchObject({ w: 44, h: 110, speed: 0, ttl: 26, stationary: true, zRange: 34, spawn: { x: 70, y: 0 }, hit: { damage: 30, knockback: [0, 0], hitstun: 10, fall: 0, status: { kind: 'freeze', ticks: 50 } } });
      expect(move.frames.map((f) => f.ticks)).toEqual([8, 4, 3, 9]);
      expect(move.frames[1]!.spawn).toEqual({ projectile: 'icePillar', count: 4, xStep: 60, delayStep: 4 });
      // the first and the last pillar of the row each freeze their foe, once
      expect(hits).toBe(2);
      for (const d of dummies) {
        expect(hpLoss(d)).toBe(30);
        expect(hasStatus(d, 'freeze')).toBe(true);
      }
    } },
  { label: 'Tide DvJ Ice Wall', fighter: 'tide', cmd: 'DvJ', moveId: 'iceWall', mp: 75, spots: [{ dx: 300 }], ticks: 10,
    check: ({ w, a, def, dummies }) => {
      const p = def.projectiles!.iceWall!;
      expect(p).toMatchObject({ w: 20, h: 100, ttl: 120, stationary: true, blocksProjectiles: true, spawn: { x: 60 } });
      expect(p.hit).toBeUndefined(); // no damage
      const wall = w.projectiles.find((q) => q.defKey === 'iceWall')!;
      expect(wall.x).toBe(a.x + 60);
      expect(hpLoss(dummies[0]!)).toBe(0);
    } },
  // ---- Pyra
  { label: 'Pyra D>A Ember Volley', fighter: 'pyra', cmd: 'D>A', moveId: 'emberVolley', mp: 60, spots: [{ dx: 200 }], ticks: 40,
    check: ({ def, move, dummies, hits, dealt }) => {
      const spawns = move.frames.map((f, i) => ({ f, at: move.frames.slice(0, i).reduce((t, g) => t + g.ticks, 0) })).filter((x) => x.f.spawn);
      expect(spawns.map((x) => x.at)).toEqual([0, 3, 6]);
      for (const x of spawns) expect(x.f.spawn!.count ?? 1).toBe(1);
      const p = def.projectiles![spawns[0]!.f.spawn!.projectile]!;
      expect(spawns.every((x) => x.f.spawn!.projectile === spawns[0]!.f.spawn!.projectile)).toBe(true);
      expect(p).toMatchObject({ speed: 12, hit: { damage: 18, status: { kind: 'burn', ticks: 30 } } });
      expect(hits).toBe(3);
      expect(dealt).toBe(3 * p.hit!.damage);
      const d = dummies[0]!;
      expect(hasStatus(d, 'burn')).toBe(true);
      const burned = hpLoss(d) - dealt; // the rest of the loss is burn ticks
      expect(burned).toBeGreaterThan(0);
      expect(burned % BURN_DAMAGE).toBe(0);
    } },
  { label: 'Pyra D>J Inferno Dive', fighter: 'pyra', cmd: 'D>J', moveId: 'infernoDive', mp: 100, spots: [{ dx: 110 }], ticks: 50,
    check: ({ a, move, dummies, hits, dealt }) => {
      const rise = move.frames.findIndex((f) => f.vy === 9);
      const strike = move.frames.findIndex((f) => f.hitbox);
      expect(move.frames[rise]).toMatchObject({ vy: 9, vx: 8 });
      expect(move.frames[rise]!.hitbox).toBeUndefined(); // not active on the way up
      expect(strike).toBeGreaterThan(rise); // only while falling
      const h = move.frames[strike]!.hitbox!;
      expect(h).toMatchObject({ damage: 46, fall: 100, status: { kind: 'burn', ticks: 60 } });
      expect(hits).toBe(1);
      expect(dealt).toBe(46);
      expect(hasStatus(dummies[0]!, 'burn')).toBe(true);
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
      expect(a.y).toBe(0); // landed normally
      expect(a.moveId).toBeNull();
    } },
  { label: 'Pyra DvA Kindle', fighter: 'pyra', cmd: 'DvA', moveId: 'kindle', mp: 150, spots: [{ dx: 50 }], ticks: 30,
    check: ({ move, dummies, hits, dealt }) => {
      const h = frameWithHitbox(move)[0]!;
      expect(h).toMatchObject({ x: 0, w: 110, zRange: 30, damage: 55, ignite: 90, fall: 60 });
      expect(h.status).toBeUndefined(); // Kindle lights nothing itself
      expect(hits).toBe(1);
      expect(dealt).toBe(55); // the target was not burning: no ignite bonus
      expect(hasStatus(dummies[0]!, 'burn')).toBe(false);
    } },
  // ---- Sable
  { label: 'Sable D>A Crescent Slash', fighter: 'sable', cmd: 'D>A', moveId: 'crescentSlash', mp: 75, spots: [{ dx: 70 }], ticks: 30,
    check: ({ move, dummies, hits, dealt }) => {
      const h = frameWithHitbox(move)[0]!;
      expect(h).toMatchObject({ x: 10, w: 180, h: 80, zRange: 40, damage: 55, knockback: [6, 4], fall: 60 });
      expect(hits).toBe(1);
      expect(dealt).toBe(55);
      expect(hpLoss(dummies[0]!)).toBe(55);
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
    } },
  { label: 'Sable DvA Riposte (counters a Kael jab)', fighter: 'sable', cmd: 'DvA', moveId: 'riposte', mp: 75, spots: [{ dx: 40 }], ticks: 40,
    foe: { def: () => char('kael'), input: (i) => (i === 0 ? A : 0) },
    check: ({ a, def, move, dummies, hits, dealt }) => {
      const stance = move.frames.filter((f) => f.counter);
      expect(stance.reduce((s, f) => s + f.ticks, 0)).toBe(20);
      expect(stance.every((f) => f.counter!.move === 'riposteStrike')).toBe(true);
      const strike = frameWithHitbox(def.moves.riposteStrike!)[0]!;
      expect(strike).toMatchObject({ damage: 80, fall: 100 });
      expect(a.hp).toBe(def.stats.hp); // the jab was nullified
      expect(hits).toBe(1);
      expect(dealt).toBe(80);
      expect(hpLoss(dummies[0]!)).toBe(80); // ...and answered
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
    } },
  { label: 'Sable D>J Iaido (tap: shortest cut, then through)', fighter: 'sable', cmd: 'D>J', moveId: 'iaido', mp: 150, spots: [{ dx: 120 }], ticks: 30,
    check: ({ a, move, dummies, hits, dealt, x0 }) => {
      expect(move.frames[0]!.charge).toEqual({ maxTicks: 24 });
      const h = frameWithHitbox(move)[0]!;
      expect(h).toMatchObject({ x: 0, h: 70, zRange: 20, chargeScale: { w: [180, 420], damage: [65, 135] }, knockback: [-8, 6], hitstun: 16, fall: 100 }); // knocked back the way she came: they fall behind the cut
      expect(invulnTicks(move)).toBe(2);
      expect(hits).toBe(1);
      expect(dealt).toBe(65);
      expect(hpLoss(dummies[0]!)).toBe(65);
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
      expect(a.x).toBeGreaterThan(dummies[0]!.x); // cut through
      expect(a.x - x0).toBeGreaterThanOrEqual(180);
    } },
  // ---- Wren
  { label: 'Wren D>A Volley', fighter: 'wren', cmd: 'D>A', moveId: 'volley', mp: 75, spots: [{ dx: 70 }], ticks: 30,
    check: ({ def, move, dummies, hits, dealt }) => {
      const spawn = move.frames.find((f) => f.spawn)!.spawn!;
      const p = def.projectiles![spawn.projectile]!;
      expect(spawn).toMatchObject({ count: 3, vzSpread: 2 });
      expect(p).toMatchObject({ speed: 14, ttl: 50, hit: { damage: 21 } }); // 25 -> 21 so attack2 cancel Volley fits 1.2 C
      expect(hits).toBe(3);
      expect(dealt).toBe(63);
      expect(hpLoss(dummies[0]!)).toBe(63);
    } },
  { label: 'Wren D^A Charged Shot (tap = 30)', fighter: 'wren', cmd: 'D^A', moveId: 'chargedShot', mp: 90, spots: [{ dx: 100 }, { dx: 160 }, { dx: 220 }], ticks: 60,
    check: ({ def, move, dummies, hits, dealt }) => {
      const ci = move.frames.findIndex((f) => f.charge);
      expect(move.frames[ci]!.charge).toEqual({ maxTicks: 30 });
      expect(move.frames.findIndex((f) => f.spawn)).toBe(ci + 1); // fires on the frame after the charge frame
      const p = def.projectiles![move.frames[ci + 1]!.spawn!.projectile]!;
      expect(p).toMatchObject({ pierce: 5, ttl: 80, chargeScale: { damage: [30, 90], speed: [12, 18] } });
      expect(hits).toBe(3);
      expect(dealt).toBe(90);
      for (const d of dummies) expect(hpLoss(d)).toBe(30);
    } },
  { label: 'Wren D^A Charged Shot (full hold = 90)', fighter: 'wren', cmd: 'D^A', moveId: 'chargedShot', mp: 90, spots: [{ dx: 100 }, { dx: 160 }, { dx: 220 }], ticks: 80,
    input: (i) => (i < 40 ? A : 0),
    check: ({ dummies, hits, dealt }) => {
      expect(hits).toBe(3); // pierce 3
      expect(dealt).toBe(270);
      for (const d of dummies) expect(hpLoss(d)).toBe(90);
    } },
  { label: 'Wren DvA Snare Arrow', fighter: 'wren', cmd: 'DvA', moveId: 'snareArrow', mp: 70, spots: [{ dx: 150 }], ticks: 30,
    check: ({ def, move, dummies, hits, dealt }) => {
      const p = def.projectiles![move.frames.find((f) => f.spawn)!.spawn!.projectile]!;
      expect(p).toMatchObject({ speed: 13, hit: { damage: 40, status: { kind: 'snare', ticks: 45 } } });
      expect(hits).toBe(1);
      expect(dealt).toBe(40);
      const s = dummies[0]!.statuses.find((x) => x.kind === 'snare')!;
      expect(s.ticks).toBeGreaterThan(45 - 30);
      expect(s.ticks).toBeLessThanOrEqual(45);
    } },
  // ---- Rook
  { label: 'Rook DvA Deploy Turret', fighter: 'rook', cmd: 'DvA', moveId: 'deployTurret', mp: 150, spots: [{ dx: 130 }], ticks: 60,
    check: ({ def, w, dummies, hits, dealt }) => {
      expect(def.turret).toEqual({ ttl: 300, fireEvery: 20, projectile: 'bolt', overclockTicks: 120, maxActive: 2 });
      expect(def.projectiles!.bolt).toMatchObject({ speed: 10, hit: { damage: 16, hitstun: 8 } });
      expect(w.helpers).toHaveLength(1);
      const t = w.helpers[0]!;
      if (t.kind !== 'turret') throw new Error('expected a turret');
      expect(t).toMatchObject({ ownerId: 0, ttl: 300, fireEvery: 20, overclockLeft: 0 });
      expect(t.age % 20).toBeGreaterThanOrEqual(10); // every bolt fired so far has landed
      expect(t.age).toBeGreaterThanOrEqual(40);
      expect(hits).toBe(Math.floor(t.age / 20));
      expect(dealt).toBe(16 * hits);
      expect(hpLoss(dummies[0]!)).toBe(dealt);
    } },
  { label: 'Rook D>A Overclock', fighter: 'rook', cmd: 'D>A', moveId: 'overclock', mp: 75, spots: [], ticks: 10,
    setup: (c) => deployFirst(c),
    check: ({ w, move }) => {
      expect(move.frames[0]!.requires).toBeUndefined(); // castable without a turret now
      expect(move.frames.find((f) => f.helper)!.helper).toEqual({ command: 'overclock' });
      expect(move.frames[0]!.selfStatus).toEqual({ kind: 'haste', ticks: 120 });
      const t = w.helpers[0]!;
      if (t.kind !== 'turret') throw new Error('expected a turret');
      expect(t.overclockLeft).toBe(120 - 11); // set on the cast tick, then one per tick for the 10 ticks after (and the cast tick itself)
    } },
  { label: 'Rook D^A Recall', fighter: 'rook', cmd: 'D^A', moveId: 'recall', mp: 0, refund: 40, spots: [], ticks: 10,
    setup: (c) => deployFirst(c),
    check: ({ w, move }) => {
      expect(move.frames[0]!.requires).toBe('turret');
      expect(move.frames.find((f) => f.helper)!.helper).toEqual({ command: 'recall' });
      expect(move.frames.find((f) => f.helper)!.refundMp).toBe(40);
      expect(w.helpers).toHaveLength(0);
    } },
  // ---- Echo
  { label: 'Echo D^A Echo Clone (fights: mirrors her input 8 ticks late, from beyond the foe)', fighter: 'echo', cmd: 'D^A', moveId: 'echoClone', mp: 120, spots: [{ dx: 200 }], ticks: 40,
    // Echo jabs at nothing (the foe is out of reach); her clone, standing past the foe and facing it, jabs 8 ticks later.
    input: (i) => (i === 12 ? A : 0),
    check: ({ w, def, dummies, hits, dealt, x0 }) => {
      expect(def.clone).toEqual({ hp: 120, ttl: 300, delay: 8, damageMult: 0.6 });
      const clone = w.helpers.find((h) => h.kind === 'clone');
      expect(clone && clone.kind === 'clone' && clone.body.x).toBe(x0 + 200 + 70); // past the foe, which stood 200 ahead
      expect(hits).toBe(1);
      expect(dealt).toBe(Math.round(25 * 0.6));
      expect(hpLoss(dummies[0]!)).toBe(15);
    } },
  { label: 'Echo D>A Playback (nothing sampled: her own Feedback bolt)', fighter: 'echo', cmd: 'D>A', moveId: 'playback', mp: 70, spots: [{ dx: 120 }], ticks: 15,
    check: ({ def, a, dummies, hits, dealt }) => {
      expect(a.sample).toBeNull();
      expect(def.projectiles!.feedback).toMatchObject({ speed: 9, ttl: 25, hit: { damage: 40, status: { kind: 'stun', ticks: 30 } } });
      expect(hits).toBe(1);
      expect(dealt).toBe(40);
      expect(hasStatus(dummies[0]!, 'stun')).toBe(true);
    } },
  { label: 'Echo D>J Sample (catches a Gale Shot unharmed and stores it)', fighter: 'echo', cmd: 'D>J', moveId: 'sample', mp: 30, spots: [{ dx: 100 }], ticks: 20,
    foe: { def: () => char('kael'), input: (i) => [D, D | Button.Left, D | Button.Left | A][i] ?? 0 },
    check: ({ a, w }) => {
      expect(a.hp).toBe(a.def.stats.hp);
      expect(a.sample).toEqual({ kind: 'projectile', from: 1, key: 'galeShot' });
      expect(w.projectiles.filter((p) => p.defKey === 'galeShot')).toHaveLength(0); // absorbed
    } },
  // ---- Expansion: every fighter reaches five specials (2026-12-03)
  { label: 'Kael DvA Downburst', fighter: 'kael', cmd: 'DvA', moveId: 'downburst', mp: 90, spots: [{ dx: -50 }], ticks: 25,
    check: ({ move, dummies }) => {
      const h = frameWithHitbox(move)[0]!;
      expect(h).toMatchObject({ x: -150, w: 300, zRange: 55, damage: 55, knockback: [6, 4], fall: 60 });
      expect(hpLoss(dummies[0]!)).toBe(h.damage); // radial: hits behind
    } },
  { label: 'Kael D^J Tempest Leap', fighter: 'kael', cmd: 'D^J', moveId: 'tempestLeap', mp: 85, spots: [{ dx: 30 }], ticks: 30,
    each: pin(0, 30),
    check: ({ move, dummies, hits }) => {
      expect(move.frames.some((f) => f.vy === 12)).toBe(true);
      expect(frameWithHitbox(move).map((h) => h.damage)).toEqual([28, 28]);
      expect(hits).toBe(2);
      expect(hpLoss(dummies[0]!)).toBe(56);
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
    } },
  { label: 'Brakka D^A Seismic Uppercut', fighter: 'brakka', cmd: 'D^A', moveId: 'seismicUppercut', mp: 90, spots: [{ dx: 40 }], ticks: 25,
    check: ({ move, dummies }) => {
      const h = frameWithHitbox(move)[0]!;
      expect(h).toMatchObject({ damage: 75, knockback: [3, 12], fall: 100 });
      expect(hpLoss(dummies[0]!)).toBe(75);
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
    } },
  { label: 'Brakka D^J Stone Skin', fighter: 'brakka', cmd: 'D^J', moveId: 'stoneSkin', mp: 90, spots: [], ticks: 2,
    check: ({ a, move }) => {
      expect(move.frames.find((f) => f.selfStatus)!.selfStatus).toEqual({ kind: 'armor', ticks: 150 });
      expect(hasStatus(a, 'armor')).toBe(true);
      expect(hasStatus(a, 'shield')).toBe(false);
    } },
  { label: 'Morrow DvA Arcane Nova', fighter: 'morrow', cmd: 'DvA', moveId: 'arcaneNova', mp: 100, spots: [{ dx: -50 }], ticks: 8,
    check: ({ move, dummies, hits }) => {
      const h = frameWithHitbox(move)[0]!;
      expect(h).toMatchObject({ x: -160, w: 320, zRange: 60, damage: 40, fall: 60, status: { kind: 'stun', ticks: 20 } });
      expect(hits).toBe(1);
      expect(hpLoss(dummies[0]!)).toBe(40);
      expect(hasStatus(dummies[0]!, 'stun')).toBe(true);
    } },
  { label: 'Vesh D^A Nightfall Rise', fighter: 'vesh', cmd: 'D^A', moveId: 'nightfallRise', mp: 80, spots: [{ dx: 30 }], ticks: 20,
    check: ({ move, dummies }) => {
      expect(move.frames.every((f) => f.vy === undefined)).toBe(true); // grounded shadow pillar
      expect(frameWithHitbox(move)[0]).toMatchObject({ damage: 55, knockback: [3, 10], fall: 60 });
      expect(hpLoss(dummies[0]!)).toBe(55);
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
    } },
  { label: 'Vesh DvA Shadow Bind', fighter: 'vesh', cmd: 'DvA', moveId: 'shadowBind', mp: 65, spots: [{ dx: 40 }], ticks: 10,
    check: ({ dummies, hits }) => {
      expect(hits).toBe(1);
      expect(hpLoss(dummies[0]!)).toBe(40);
      expect(hasStatus(dummies[0]!, 'snare')).toBe(true);
    } },
  { label: 'Tide D>J Tidal Wave', fighter: 'tide', cmd: 'D>J', moveId: 'tidalWave', mp: 90, spots: [{ dx: 100 }], ticks: 40,
    check: ({ def, dummies, a, hits, move }) => {
      const p = def.projectiles!.tidalWave!;
      expect(p).toMatchObject({ w: 70, h: 90, speed: 6, ttl: 60, pierce: 8, rehit: 6, zRange: 40, hit: { damage: 19, knockback: [6, 1], hitstun: 8, fall: 0 } });
      expect(move.frames.map((f) => f.ticks)).toEqual([6, 3, 3, 9]);
      // the wave carries the foe: several re-hits, each at full damage, and it ends up well ahead of where it stood
      expect(hits).toBeGreaterThanOrEqual(3);
      expect(hpLoss(dummies[0]!)).toBe(hits * p.hit!.damage);
      expect(dummies[0]!.x).toBeGreaterThan(a.x + 100 + 40);
    } },
  { label: 'Tide D^A Geyser', fighter: 'tide', cmd: 'D^A', moveId: 'geyser', mp: 85, spots: [{ dx: 90 }], ticks: 30,
    check: ({ def, dummies, w, hits, dealt }) => {
      const p = def.projectiles!.geyser!;
      expect(p).toMatchObject({ stationary: true, ttl: 20, rehit: 10, spawn: { x: 90 }, hit: { damage: 55, knockback: [0, 10], fall: 60 } });
      expect(hits).toBeGreaterThanOrEqual(1);
      expect(dealt).toBe(hits * 55);
      expect(hpLoss(dummies[0]!)).toBe(dealt);
      expect(w.projectiles).toHaveLength(0);
    } },
  { label: 'Pyra D^A Phoenix Rise', fighter: 'pyra', cmd: 'D^A', moveId: 'phoenixRise', mp: 95, spots: [{ dx: 30 }], ticks: 15,
    check: ({ move, dummies, hits, dealt }) => {
      expect(move.frames.every((f) => f.vy === undefined)).toBe(true); // grounded flame pillar
      expect(frameWithHitbox(move)[0]).toMatchObject({ damage: 55, fall: 60, status: { kind: 'burn', ticks: 60 } });
      expect(hits).toBe(1);
      expect(dealt).toBe(55);
      expect(hasStatus(dummies[0]!, 'burn')).toBe(true);
    } },
  { label: 'Pyra DvJ Detonation', fighter: 'pyra', cmd: 'DvJ', moveId: 'detonation', mp: 120, spots: [{ dx: 100, dz: 40 }, { dx: -120 }], ticks: 40,
    check: ({ a, move, dummies, hits, dealt }) => {
      expect(move.frames.map((f) => f.ticks)).toEqual([6, 5, 18]); // quick start, long burnout
      expect(frameWithHitbox(move)[0]).toMatchObject({ x: -170, w: 340, h: 120, zRange: 70, damage: 80, fall: 100, status: { kind: 'burn', ticks: 90 } });
      expect(hits).toBe(2); // both sides, across lanes
      expect(dealt).toBe(160);
      expect(dummies.every((d) => hasStatus(d, 'burn'))).toBe(true);
      expect(a.hp).toBe(a.def.stats.hp - 30);
    } },
  { label: 'Sable D^A Rising Edge', fighter: 'sable', cmd: 'D^A', moveId: 'risingEdge', mp: 80, spots: [{ dx: 40 }], ticks: 20,
    check: ({ move, dummies }) => {
      expect(move.frames.every((f) => f.vy === undefined)).toBe(true); // grounded rising slash
      expect(frameWithHitbox(move)[0]).toMatchObject({ damage: 55, knockback: [3, 10], fall: 60 });
      expect(hpLoss(dummies[0]!)).toBe(55);
    } },
  { label: 'Sable DvJ Severing Wave', fighter: 'sable', cmd: 'DvJ', moveId: 'severingWave', mp: 70, spots: [{ dx: 150 }], ticks: 30,
    check: ({ def, dummies, hits }) => {
      expect(def.projectiles!.severingWave).toMatchObject({ speed: 12, ttl: 80, pierce: 4, hit: { damage: 55 } });
      expect(hits).toBe(1);
      expect(hpLoss(dummies[0]!)).toBe(55);
    } },
  { label: 'Wren D>J Retreat Shot', fighter: 'wren', cmd: 'D>J', moveId: 'retreatShot', mp: 75, spots: [{ dx: 150 }], ticks: 30,
    check: ({ a, x0, dummies, hits }) => {
      expect(a.x).toBeLessThan(x0 - 40); // hopped away from the target
      expect(a.facing).toBe(1); // still facing it
      expect(hits).toBe(1);
      expect(hpLoss(dummies[0]!)).toBe(55);
    } },
  { label: 'Wren DvJ Thornline', fighter: 'wren', cmd: 'DvJ', moveId: 'thornline', mp: 150, spots: [{ dx: 200 }], ticks: 45,
    check: ({ def, dummies, move, hits }) => {
      const p = def.projectiles!.thorn!;
      expect(move.frames.map((f) => f.ticks)).toEqual([10, 4, 3, 7]);
      expect(move.frames.find((f) => f.spawn)!.spawn).toEqual({ projectile: 'thorn', count: 5, xStep: 55, delayStep: 3 });
      expect(p).toMatchObject({ w: 34, h: 44, speed: 0, stationary: true, ttl: 150, rehit: 30, hit: { damage: 20, fall: 0, status: { kind: 'snare', ticks: 40 } } });
      expect(hits).toBeGreaterThanOrEqual(1);
      expect(hasStatus(dummies[0]!, 'snare')).toBe(true);
    } },
  { label: 'Rook D>J Wrench Toss', fighter: 'rook', cmd: 'D>J', moveId: 'wrenchToss', mp: 55, spots: [{ dx: 110 }], ticks: 40,
    check: ({ def, dummies, hits }) => {
      expect(def.projectiles!.wrench).toMatchObject({ gravity: true, hit: { damage: 70, fall: 60 } });
      expect(hits).toBe(1);
      expect(hpLoss(dummies[0]!)).toBe(70);
    } },
  { label: 'Rook DvJ Steam Vent (wide, deep blast that throws foes far)', fighter: 'rook', cmd: 'DvJ', moveId: 'steamVent', mp: 80, spots: [{ dx: -50 }, { dx: 190 }], ticks: 25,
    check: ({ move, dummies }) => {
      expect(frameWithHitbox(move)[0]).toMatchObject({ x: -210, w: 420, h: 110, zRange: 80, damage: 70, knockback: [14, 8], fall: 60, push: 360 });
      expect(hpLoss(dummies[0]!)).toBe(70);
      expect(hpLoss(dummies[1]!)).toBe(70); // the old 300-wide vent missed a foe this far out
    } },
  { label: 'Echo DvA Bass Drop', fighter: 'echo', cmd: 'DvA', moveId: 'bassDrop', mp: 80, spots: [{ dx: -50 }], ticks: 8,
    check: ({ dummies, hits }) => {
      expect(hits).toBe(1);
      expect(hpLoss(dummies[0]!)).toBe(40);
      expect(hasStatus(dummies[0]!, 'stun')).toBe(true);
    } },
  { label: 'Echo DvJ Rewind (back to 60 ticks ago, half the HP lost since comes back)', fighter: 'echo', cmd: 'DvJ', moveId: 'rewind', mp: 90, spots: [], ticks: 10,
    setup: (c) => { for (let i = 0; i < 70; i++) c.tick(Button.Right); c.a.hp -= 100; },
    check: ({ a, xs, move }) => {
      expect(move.frames.find((f) => f.rewind)!.rewind).toEqual({ ticksAgo: 60, heal: 0.5 });
      const rewound = 70 + 2 + 4; // cast tick, then the 4-tick wind-up: the rewind frame starts on this step
      expect(xs[rewound - 1]!).toBeGreaterThan(xs[rewound - 61]! + 100); // it really walked away
      expect(xs[rewound]).toBe(xs[rewound - 61]);
      expect(a.hp).toBe(a.def.stats.hp - 50);
      expect(invulnTicks(move)).toBe(8);
    } },  // ---- New mechanics: running grab, force push + reflect, area disable
  { label: 'Brakka D>J Avalanche Grab (grab + throw from standing)', fighter: 'brakka', cmd: 'D>J', moveId: 'avalancheGrab', mp: 90, spots: [{ dx: 70 }], ticks: 50,
    check: ({ def, dummies, a }) => {
      expect(def.moves.avalancheGrab!.frames[0]!.requires).toBeUndefined();
      expect(def.moves.avalancheThrow!.frames.find((f) => f.release)!.release).toMatchObject({ damage: 78, fall: 100 });
      expect(hpLoss(dummies[0]!)).toBe(78);
      expect(['fall', 'lying', 'getUp']).toContain(dummies[0]!.state);
      expect(a.grabbedId).toBeNull();
    } },
  { label: 'Vesh D^J Night Mark (marks the target, next hit pays off)', fighter: 'vesh', cmd: 'D^J', moveId: 'nightMark', mp: 90, spots: [{ dx: 30 }], ticks: 6,
    check: ({ def, move, dummies, a }) => {
      expect(frameWithHitbox(move)[0]).toMatchObject({ x: 0, w: 70, h: 70, damage: 20, knockback: [2, 1], hitstun: 10, fall: 10, mark: 180 });
      expect(hpLoss(dummies[0]!)).toBe(20);
      expect(dummies[0]!.statuses.find((x) => x.kind === 'mark')).toMatchObject({ amount: a.id });
    } },
  { label: 'Kael DvJ Tornado (slow pulling vortex, lifts)', fighter: 'kael', cmd: 'DvJ', moveId: 'tornado', mp: 80, spots: [{ dx: 130 }], ticks: 75,
    check: ({ def, move, dummies, hits, x0 }) => {
      expect(def.projectiles!.tornado).toMatchObject({ w: 70, h: 120, speed: 3, ttl: 75, pierce: 99, rehit: 12, zRange: 40, pull: 3, pullRange: 100,
        hit: { damage: 12, knockback: [0, 6], hitstun: 10, fall: 30 } });
      expect(move.frames.map((f) => f.ticks)).toEqual([5, 3, 3, 7]);
      expect(dummies[0]!.x).toBeGreaterThan(x0 + 130); // caught and carried along by the travelling vortex
      expect(hits).toBe(6); // re-hits every 12 ticks; the third lifts it and the vortex juggles it until it fades
      expect(hpLoss(dummies[0]!)).toBe(72);
      expect(['fall', 'lying', 'getUp']).toContain(dummies[0]!.state);
    } },
  { label: 'Morrow D>J Force Wave (force push, reflects)', fighter: 'morrow', cmd: 'D>J', moveId: 'forceWave', mp: 90, spots: [{ dx: 90 }], ticks: 70,
    check: ({ def, dummies, x0 }) => {
      expect(def.projectiles!.forceWave).toMatchObject({ reflects: true, pierce: 8, hit: { damage: 40, push: 320, unblockable: true } });
      expect(hpLoss(dummies[0]!)).toBe(40);
      expect(dummies[0]!.x - (x0 + 90)).toBe(320);
    } },
  { label: 'Echo D^J Mute Pulse (area silence)', fighter: 'echo', cmd: 'D^J', moveId: 'mutePulse', mp: 150, spots: [{ dx: 150 }, { dx: -170, dz: 20 }, { dx: 250 }], ticks: 14,
    check: ({ move, dummies }) => {
      expect(move.frames.find((f) => f.areaStatus)!.areaStatus).toEqual({ status: { kind: 'silence', ticks: 150 }, range: 220 });
      expect(dummies.map((d) => hasStatus(d, 'silence'))).toEqual([true, true, false]);
    } },
  { label: 'Rook D^J EMP Burst (machine-vs-machine stun)', fighter: 'rook', cmd: 'D^J', moveId: 'empBurst', mp: 110, spots: [{ dx: 100 }, { dx: 250 }], ticks: 16,
    check: ({ move, dummies }) => {
      expect(move.frames.find((f) => f.emp)!.emp).toEqual({ range: 180 });
      expect(move.frames.some((f) => f.areaStatus)).toBe(false);
      expect(hasStatus(dummies[0]!, 'stun')).toBe(true);
      expect(hasStatus(dummies[0]!, 'silence')).toBe(false); // no silence: Echo's Mute Pulse owns that
      expect(hasStatus(dummies[1]!, 'stun')).toBe(false);
    } },
];

describe('kits: one row per special', () => {
  it('covers all 56 specials of the ten fighters, at least five each', () => {
    expect(new Set(rows.map((r) => `${r.fighter}.${r.moveId}`)).size).toBe(56);
    for (const f of ['kael', 'brakka', 'morrow', 'vesh', 'tide', 'pyra', 'sable', 'wren', 'rook', 'echo']) {
      expect(Object.keys(char(f).commands).length, f).toBeGreaterThanOrEqual(5);
    }
  });

  for (const row of rows) {
    it(row.label, () => {
      const def = char(row.fighter);
      const move = def.moves[row.moveId]!;
      expect(def.commands[row.cmd]).toBe(row.moveId);
      expect(move.mpCost).toBe(row.mp);

      const { w, a, dummies } = arena(def, row.spots, row.foe?.def);
      const ctx: Ctx = {
        w, a, dummies, x0: a.x, z0: a.z, mp0: a.mp, hits: 0, dealt: 0, xs: [], mpBefore: a.mp, move, def,
        tick: (input, foeInput = 0) => {
          step(w, dummies.length ? { 0: input, 1: foeInput } : { 0: input });
          for (const e of hitEvents(w)) if (e.attacker === a.id) { ctx.hits++; ctx.dealt += e.damage; }
          ctx.xs.push(a.x);
        },
      };
      expect(a.mp).toBe(MP_MAX);
      row.setup?.(ctx);
      frames(row.cmd).forEach((f, i) => {
        if (i === 2) ctx.mpBefore = a.mp;
        ctx.tick(f);
        row.each?.(ctx);
      });
      // MP: exactly the spec cost left the pool on the cast tick (plus that tick's regen, plus any refund).
      expect(a.mp).toBe(ctx.mpBefore - row.mp + MP_REGEN_PER_TICK + (row.refund ?? 0));
      expect(a.moveId).toBe(row.moveId);

      for (let i = 0; i < row.ticks; i++) {
        ctx.tick(row.input?.(i) ?? 0, row.foe?.input(i) ?? 0);
        row.each?.(ctx);
      }
      row.check(ctx);
    });
  }
});

describe('kits: MP budget', () => {
  const FIGHTERS = ['kael', 'brakka', 'morrow', 'vesh', 'tide', 'pyra', 'sable', 'wren', 'rook', 'echo'];
  for (const name of FIGHTERS) {
    it(`${name}: one signature special at half a bar, the rest average 3-4 casts per full bar`, () => {
      const def = char(name);
      const costs = Object.values(def.commands).map((m) => def.moves[m!]!.mpCost ?? 0).sort((a, b) => b - a);
      expect(costs[0], 'signature costs half the bar').toBe(MP_MAX / 2);
      expect(costs[1]!, 'only one signature').toBeLessThan(MP_MAX / 2);
      const paid = costs.slice(1).filter((c) => c > 0); // free/refunding helpers (Recall) do not count as casts
      const mean = paid.reduce((s, c) => s + c, 0) / paid.length;
      expect(MP_MAX / mean, 'casts per full bar').toBeGreaterThanOrEqual(3);
      expect(MP_MAX / mean, 'casts per full bar').toBeLessThanOrEqual(4);
    });
  }
});

describe('kits: failures cost nothing', () => {
  for (const [fighter, cmd, moveId] of [['morrow', 'D^A', 'starfall'], ['vesh', 'D>J', 'shadeStep']] as const) {
    it(`${fighter} ${moveId} with no enemy spends no MP and does nothing`, () => {
      const { w, a } = arena(char(fighter), []);
      const x0 = a.x;
      for (const f of frames(cmd)) tickAll(w, f);
      expect(a.mp).toBe(MP_MAX);
      expect(a.moveId).toBeNull();
      expect(w.projectiles).toHaveLength(0);
      expect(a.x).toBe(x0);
    });
  }

  for (const [fighter, cmd, moveId] of [['rook', 'D^A', 'recall']] as const) {
    it(`${fighter} ${moveId} with no turret spends no MP and does nothing`, () => {
      const run = (press: boolean) => {
        const { w, a } = arena(char(fighter), [{ dx: 100 }]);
        a.mp = 200;
        for (const f of frames(cmd)) tickAll(w, press ? f : 0);
        return { w, a };
      };
      const tried = run(true), idle = run(false);
      expect(tried.a.moveId).toBeNull();
      expect(tried.w.helpers).toHaveLength(0);
      expect(tried.w.projectiles).toHaveLength(0);
      expect(tried.a.mp).toBe(200 + 3 * MP_REGEN_PER_TICK); // exactly what idling gives: no cost, no refund
      expect(tried.a.mp).toBe(idle.a.mp);
    });
  }

  it('a special with too little MP does nothing', () => {
    const { w, a } = arena(char('brakka'), [{ dx: -50 }]);
    a.mp = 100;
    for (const f of frames('DvA')) tickAll(w, f);
    expect(a.moveId).toBeNull();
    expect(a.mp).toBeGreaterThanOrEqual(100);
  });
});

describe('kits: extra effects', () => {
  it('Ward shields the nearest ally within 200 px instead of self; out of range falls back to self', () => {
    const def = char('morrow');
    const cast = (allyDx: number) => {
      const w = createWorld(stage, 1);
      const a = addFighter(w, def, 0, 0);
      const ally = addFighter(w, dummyDef(), 0, 1);
      ally.x = a.x + allyDx;
      for (const f of frames('D^J')) tickAll(w, f);
      return { a, ally };
    };
    const near = cast(150);
    expect(near.ally.statuses.find((s) => s.kind === 'shield')?.amount).toBe(80);
    expect(near.a.statuses.some((s) => s.kind === 'shield')).toBe(false);
    const far = cast(250);
    expect(far.ally.statuses.some((s) => s.kind === 'shield')).toBe(false);
    expect(far.a.statuses.find((s) => s.kind === 'shield')?.amount).toBe(80);
  });

  it('Ward absorbs the next hit: hp unchanged, shield reduced by the damage', () => {
    const w = createWorld(stage, 1);
    const a = addFighter(w, char('morrow'), 0, 0);
    const foe = addFighter(w, char('kael'), 1, 1);
    foe.x = a.x + 40; foe.z = a.z; // adjacent, facing left
    for (const f of frames('D^J')) step(w, { 0: f, 1: 0 });
    expect(a.statuses.find((s) => s.kind === 'shield')!.amount).toBe(80);
    const dmg = char('kael').moves.attack1!.frames.find((f) => f.hitbox)!.hitbox!.damage;
    const hp0 = a.hp;
    for (let i = 0; i < 15; i++) step(w, { 0: 0, 1: i === 0 ? A : 0 });
    expect(a.hp).toBe(hp0);
    expect(a.statuses.find((s) => s.kind === 'shield')!.amount).toBe(80 - dmg);
  });

  it('Riposte: the same Kael jab lands on an idle Sable, and on a Sable whose 20-tick stance has run out', () => {
    const jab = char('kael').moves.attack1!.frames.find((f) => f.hitbox)!.hitbox!.damage;
    const sableHpAfter = (cast: boolean, foeAttackAt: number) => {
      const w = createWorld(stage, 1);
      const sable = addFighter(w, char('sable'), 0, 0);
      const kael = addFighter(w, char('kael'), 1, 1);
      kael.x = sable.x + 40; kael.z = sable.z;
      const cf = frames('DvA');
      for (let i = 0; i < 60; i++) step(w, { 0: cast && i < 3 ? cf[i]! : 0, 1: i === foeAttackAt ? A : 0 });
      return { sable, kael };
    };
    const control = sableHpAfter(false, 3);
    expect(control.sable.hp).toBe(control.sable.def.stats.hp - jab); // the jab does connect
    const early = sableHpAfter(true, 3);
    expect(early.sable.hp).toBe(early.sable.def.stats.hp); // inside the stance: nullified
    expect(early.kael.hp).toBe(early.kael.def.stats.hp - 80);
    const late = sableHpAfter(true, 3 + 21); // jab frame lands after tick 20 of the stance
    expect(late.sable.hp).toBe(late.sable.def.stats.hp - jab);
    expect(late.kael.hp).toBe(late.kael.def.stats.hp);
  });

  it('Riposte does not answer a defended hit', () => {
    const w = createWorld(stage, 1);
    const sable = addFighter(w, char('sable'), 0, 0);
    const kael = addFighter(w, char('kael'), 1, 1);
    kael.x = sable.x + 40; kael.z = sable.z;
    const cf = frames('DvA');
    for (let i = 0; i < 20; i++) step(w, { 0: i < 3 ? cf[i]! : 0, 1: i === 3 ? A : 0 });
    expect(kael.hp).toBe(kael.def.stats.hp - 80);
    expect(sable.hp).toBe(sable.def.stats.hp);
  });

  it('Charged Shot scales linearly with the charge: 15 ticks held is damage 60 and speed 15', () => {
    const w = createWorld(stage, 1);
    const wren = addFighter(w, char('wren'), 0, 0);
    const dummy = addFighter(w, dummyDef(), 1, 1);
    dummy.x = wren.x + 400; dummy.z = wren.z;
    const cf = frames('D^A');
    let fired: { vx: number; damageMult: number } | undefined;
    for (let i = 0; i < 40 && !fired; i++) {
      step(w, { 0: i < 3 ? cf[i]! : i < 3 + 15 ? A : 0, 1: 0 });
      const p = w.projectiles[0];
      if (p) fired = { vx: p.vx, damageMult: p.damageMult };
    }
    expect(fired!.vx).toBe(15);
    expect(fired!.damageMult * char('wren').projectiles![char('wren').moves.chargedShot!.frames.find((f) => f.spawn)!.spawn!.projectile]!.hit!.damage).toBe(60);
  });

  it('an interrupted Charged Shot loses its charge: a later tap fires the tap shot (30 dmg, speed 12)', () => {
    const w = createWorld(stage, 1);
    const wren = addFighter(w, char('wren'), 0, 0);
    const kael = addFighter(w, char('kael'), 1, 1);
    kael.x = wren.x + 40; kael.z = wren.z; kael.facing = -1;
    const cf = frames('D^A');
    for (let i = 0; i < 40; i++) {
      step(w, { 0: i < 3 ? cf[i]! : A, 1: i === 8 ? A : 0 }); // hold Attack to build charge; Kael jabs mid-charge
      if (wren.state === 'hurt' || wren.state === 'fall') break;
    }
    expect(['hurt', 'fall']).toContain(wren.state);
    for (let i = 0; i < 80; i++) step(w, { 0: 0, 1: 0 }); // recover and stand up
    kael.x = wren.x + 400;
    expect(wren.state).toBe('idle');
    w.projectiles.length = 0;
    let fired: { vx: number; damageMult: number } | undefined;
    for (let i = 0; i < 40 && !fired; i++) {
      step(w, { 0: i < 3 ? cf[i]! : 0, 1: 0 });
      const p = w.projectiles[0];
      if (p) fired = { vx: p.vx, damageMult: p.damageMult };
    }
    const base = char('wren').projectiles![char('wren').moves.chargedShot!.frames.find((f) => f.spawn)!.spawn!.projectile]!.hit!.damage;
    expect(fired!.vx).toBe(12);
    expect(fired!.damageMult * base).toBe(30);
  });

  it('Overclock halves the turret interval: a turret shoots twice as often while overclocked', () => {
    const bolts = (overclock: boolean) => {
      const w = createWorld(stage, 1);
      const rook = addFighter(w, char('rook'), 0, 0);
      const dummy = addFighter(w, dummyDef(), 1, 1);
      dummy.x = rook.x + 130; dummy.z = rook.z;
      const ds = frames('DvA'), os = frames('D>A');
      let n = 0;
      for (let i = 0; i < 230; i++) {
        const input = i < 3 ? ds[i]! : overclock && i >= 40 && i < 43 ? os[i - 40]! : 0;
        step(w, { 0: input, 1: 0 });
        if (i >= 40 && i < 130) n += w.events.filter((e) => e.type === 'hit').length;
      }
      return { n, rook };
    };
    const plain = bolts(false), boosted = bolts(true);
    expect(boosted.n).toBe(2 * plain.n); // 90 ticks of boosted fire vs the base cadence
  });

  it('Ice Wall stops an enemy projectile that would otherwise hit', () => {
    const run = (withWall: boolean) => {
      const w = createWorld(stage, 1);
      const tide = addFighter(w, char('tide'), 0, 0);
      const kael = addFighter(w, char('kael'), 1, 1);
      tide.x = 400; kael.x = 700; kael.z = tide.z; // kael faces left at spawn 1
      const wallFrames = frames('DvJ'), shotFrames = frames('D>A').map((f) => (f & Button.Right ? (f & ~Button.Right) | Button.Left : f));
      for (let i = 0; i < 80; i++) {
        step(w, { 0: withWall && i < 3 ? wallFrames[i]! : 0, 1: i < 3 ? shotFrames[i]! : 0 });
      }
      return tide;
    };
    const open = run(false), walled = run(true);
    expect(open.hp).toBe(open.def.stats.hp - char('kael').projectiles!.galeShot!.hit!.damage);
    expect(walled.hp).toBe(walled.def.stats.hp);
  });

  it('Shade Step invulnerability covers exactly 6 ticks in the sim, Rewind 8', () => {
    const count = (fighter: string, cmd: Cmd, spots: Spot[]) => {
      const { w, a } = arena(char(fighter), spots);
      let n = 0;
      for (const f of frames(cmd)) { tickAll(w, f); if (isInvulnerable(a)) n++; }
      for (let i = 0; i < 20; i++) { tickAll(w); if (isInvulnerable(a)) n++; }
      return n;
    };
    expect(count('vesh', 'D>J', [{ dx: 300 }])).toBe(6);
    expect(count('echo', 'DvJ', [])).toBe(8);
  });
});

describe('kits: stats, basics and data validation', () => {
  const STATS: Record<string, { hp: number; walkX: number; walkZ: number; runX: number; jumpVy: number; weight: number; w: number; h: number;
    rigScale: number; tint: number; accent: number; element: string; weapon?: { kind: string; length: number }; airJumps?: number }> = {
    kael: { hp: 500, walkX: 4, walkZ: 2.5, runX: 9, jumpVy: 13, weight: 1.0, w: 36, h: 88, rigScale: 1.0, tint: 0x4fb3a5, accent: 0xe8f6f3, element: 'wind', airJumps: 1 },
    brakka: { hp: 600, walkX: 3.4, walkZ: 2.2, runX: 7.5, jumpVy: 11.5, weight: 1.4, w: 44, h: 100, rigScale: 1.15, tint: 0x8a6a3b, accent: 0xd9c08c, element: 'earth' },
    morrow: { hp: 420, walkX: 3.6, walkZ: 2.3, runX: 8, jumpVy: 12.5, weight: 0.9, w: 34, h: 86, rigScale: 0.98, tint: 0x7b5cd6, accent: 0xd9ccff, element: 'arcane', weapon: { kind: 'staff', length: 40 } },
    vesh: { hp: 450, walkX: 4.6, walkZ: 2.8, runX: 10.5, jumpVy: 13.5, weight: 0.9, w: 34, h: 86, rigScale: 0.97, tint: 0x3a3a52, accent: 0x9c7bd6, element: 'shadow' },
    tide: { hp: 520, walkX: 3.8, walkZ: 2.4, runX: 8.5, jumpVy: 12.5, weight: 1.05, w: 38, h: 90, rigScale: 1.02, tint: 0x2f7fd0, accent: 0xbfe6ff, element: 'water' },
    pyra: { hp: 480, walkX: 4.2, walkZ: 2.6, runX: 9.5, jumpVy: 13, weight: 1.0, w: 36, h: 88, rigScale: 1.0, tint: 0x2ecc71, accent: 0xc8ffd4, element: 'fire' },
    sable: { hp: 520, walkX: 4, walkZ: 2.5, runX: 9, jumpVy: 12.5, weight: 1.1, w: 38, h: 90, rigScale: 1.03, tint: 0x9aa3ad, accent: 0xe9eef2, element: 'steel', weapon: { kind: 'blade', length: 44 } },
    wren: { hp: 450, walkX: 4.3, walkZ: 2.7, runX: 9.5, jumpVy: 13.5, weight: 0.95, w: 34, h: 86, rigScale: 0.98, tint: 0x4f8a3c, accent: 0xd8c58a, element: 'forest', weapon: { kind: 'bow', length: 36 } },
    rook: { hp: 540, walkX: 3.6, walkZ: 2.3, runX: 8, jumpVy: 12, weight: 1.2, w: 46, h: 104, rigScale: 1.19, tint: 0xb5862e, accent: 0x5e4a2a, element: 'clockwork', weapon: { kind: 'wrench', length: 26 } },
    echo: { hp: 460, walkX: 4.4, walkZ: 2.7, runX: 10, jumpVy: 13, weight: 0.95, w: 34, h: 86, rigScale: 0.98, tint: 0xd64fa3, accent: 0x6ff0e6, element: 'glitch' },
  };

  it('every character JSON in data/characters validates', () => {
    const files = readdirSync(new URL('../../data/characters/', import.meta.url)).filter((f) => f.endsWith('.json'));
    expect(files.sort()).toEqual(['brakka', 'echo', 'kael', 'morrow', 'pyra', 'rook', 'sable', 'tide', 'vesh', 'wren'].map((n) => `${n}.json`));
    for (const f of files) {
      const r = validateCharacter(load(`../../data/characters/${f}`), rig);
      expect(r.ok ? [] : r.errors, f).toEqual([]);
    }
  });

  for (const [name, s] of Object.entries(STATS)) {
    it(`${name} stats, theme and weapon match ROSTER section 1`, () => {
      const c = char(name);
      expect(c.stats).toEqual({ hp: s.hp, walkX: s.walkX, walkZ: s.walkZ, runX: s.runX, jumpVy: s.jumpVy, weight: s.weight, hurtbox: { w: s.w, h: s.h },
        ...(s.airJumps ? { airJumps: s.airJumps } : {}) });
      expect(c.rigScale).toBe(s.rigScale);
      expect(c.theme).toEqual({ element: s.element, tint: s.tint, accent: s.accent });
      expect(c.weapon).toEqual(s.weapon);
      for (const p of Object.values(c.projectiles ?? {})) expect(p.element).toBe(s.element);
    });

    it(`${name} basics keep the budget shape (ROSTER 3e)`, () => {
      const c = char(name);
      const heavy = s.weight >= 1.2;
      const hits = (m: string) => c.moves[m]!.frames.flatMap((f) => [
        ...(f.hitbox ? [f.hitbox] : []), ...(f.spawn && c.projectiles![f.spawn.projectile]!.hit ? [c.projectiles![f.spawn.projectile]!.hit!] : [])]);
      const sum = (m: string, k: 'damage' | 'fall') => hits(m).reduce((t, h) => t + h[k], 0);
      // combo total and best hit fixed by the damage budget: 100 / 50, heavies 120 / 60
      expect(sum('attack1', 'damage') + sum('attack2', 'damage') + sum('attack3', 'damage'), `${name} combo`).toBe(heavy ? 120 : 100);
      expect(Math.max(sum('attack3', 'damage'), sum('runAttack', 'damage')), `${name} best hit`).toBeLessThanOrEqual(heavy ? 60 : 50);
      expect(sum('attack1', 'fall'), `${name} attack1 fall`).toBeLessThan(60);
      for (const m of ['attack3', 'runAttack', 'jumpAttack']) expect(sum(m, 'fall'), `${name} ${m} knocks down`).toBeGreaterThanOrEqual(60);
      if (heavy) {
        const windup = (d: CharacterDef, m: string) => {
          const i = d.moves[m]!.frames.findIndex((f) => f.hitbox || f.spawn);
          return i === -1 ? 0 : d.moves[m]!.frames.slice(0, i).reduce((t, f) => t + f.ticks, 0);
        };
        for (const m of ['attack1', 'attack2', 'attack3', 'runAttack', 'jumpAttack']) {
          expect(windup(c, m), `${name} ${m} windup`).toBeGreaterThanOrEqual(windup(char('kael'), m) + 2);
        }
      }
      expect(c.moves.attack1!.chain).toBe('attack2');
      expect(c.moves.attack2!.chain).toBe('attack3');
    });
  }

  it('every fighter has its own basic attacks (ROSTER 3e)', () => {
    const key = (n: string) => JSON.stringify(['attack1', 'attack2', 'attack3', 'runAttack', 'jumpAttack'].map((m) => char(n).moves[m]));
    const names = Object.keys(STATS);
    expect(new Set(names.map(key)).size).toBe(names.length);
  });

  it('retired moves are gone: Kael dashPalm, Brakka shoulderCharge', () => {
    expect(char('kael').moves.dashPalm).toBeUndefined();
    expect(Object.values(char('brakka').commands)).not.toContain('shoulderCharge'); // now a basic-string branch (combos spec), not a special
    expect(char('kael').moves.repulseGale).toBeUndefined();
    expect(char('kael').projectiles!.repulse).toBeUndefined();
    expect(char('kael').commands).toEqual({ 'D>A': 'galeShot', 'D^A': 'spinKick', 'D>J': 'cyclone', 'DvA': 'downburst', 'D^J': 'tempestLeap', 'DvJ': 'tornado' });
    expect(char('brakka').commands).toEqual({ 'D>A': 'boulderToss', 'DvA': 'groundSlam', 'D>J': 'avalancheGrab', 'D^A': 'seismicUppercut', 'DvJ': 'faultLine', 'D^J': 'stoneSkin' });
    expect(char('morrow').commands).toEqual({ 'D>A': 'seekerOrbs', 'D^A': 'starfall', 'D>J': 'forceWave', 'DvJ': 'glyphTrap', 'DvA': 'arcaneNova', 'D^J': 'ward' });
    expect(char('vesh').commands).toEqual({ 'D>A': 'umbralClaw', 'D>J': 'shadeStep', 'DvJ': 'smokeVeil', 'D^A': 'nightfallRise', 'DvA': 'shadowBind', 'D^J': 'nightMark' });
    expect(char('tide').commands).toEqual({ 'D>A': 'undertow', 'DvA': 'icePillars', 'DvJ': 'iceWall', 'D>J': 'tidalWave', 'D^A': 'geyser' });
    expect(char('pyra').commands).toEqual({ 'D>A': 'emberVolley', 'D>J': 'infernoDive', 'DvA': 'kindle', 'D^A': 'phoenixRise', 'DvJ': 'detonation' });
    expect(char('sable').commands).toEqual({ 'D>A': 'crescentSlash', 'DvA': 'riposte', 'D>J': 'iaido', 'D^A': 'risingEdge', 'DvJ': 'severingWave' });
    expect(char('wren').commands).toEqual({ 'D>A': 'volley', 'D^A': 'chargedShot', 'DvA': 'snareArrow', 'D>J': 'retreatShot', 'DvJ': 'thornline', 'D^J': 'wildsong' });
    expect(char('rook').commands).toEqual({ 'DvA': 'deployTurret', 'D>A': 'overclock', 'D^A': 'recall', 'D>J': 'wrenchToss', 'DvJ': 'steamVent', 'D^J': 'empBurst' });
    expect(char('echo').commands).toEqual({ 'DvA': 'bassDrop', 'D>A': 'playback', 'D>J': 'sample', 'D^A': 'echoClone', 'DvJ': 'rewind', 'D^J': 'mutePulse' });
  });
});
