import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import {
  Button, MP_MAX, MP_REGEN_PER_TICK, addFighter, createWorld, hasStatus, step, validateCharacter, validateRig,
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
type Cmd = 'D>A' | 'DvA' | 'D^A' | 'D>J' | 'DvJ';
/** Defend, then a direction, then Attack/Jump: three consecutive frames, exactly like the input tests. */
const frames = (cmd: Cmd): number[] => {
  const dir = DIR[cmd[1] as keyof typeof DIR];
  return [D, D | dir, D | dir | (cmd[2] === 'A' ? A : J)];
};

/** Hit-point sponge with idle-only moves: the dummy never acts, so every effect on it comes from the kit. */
const dummyDef = (): CharacterDef => testChar({ stats: { hp: 5000 } });

interface Spot { dx: number; dz?: number }
interface Ctx { w: World; a: Fighter; dummies: Fighter[]; x0: number; z0: number; mp0: number; /** hit events by the attacker so far */ hits: number; move: MoveDef; def: CharacterDef }

/** Attacker (id 0, spawn 0 facing right) plus one dummy per spot (team 1) at the given offsets from the attacker. */
function arena(def: CharacterDef, spots: Spot[]): { w: World; a: Fighter; dummies: Fighter[] } {
  const w = createWorld(stage, 1);
  const a = addFighter(w, def, 0, 0);
  const dummies = spots.map((s) => {
    const d = addFighter(w, dummyDef(), 1, 1);
    d.x = a.x + s.dx; d.z = a.z + (s.dz ?? 0); d.facing = -1;
    return d;
  });
  return { w, a, dummies };
}
const tickAll = (w: World, input = 0) => step(w, { 0: input });

interface Row {
  label: string; fighter: string; cmd: Cmd; moveId: string; mp: number;
  spots: Spot[]; ticks: number;
  /** called every tick after stepping (e.g. to keep a dummy in reach) */ each?: (c: Ctx) => void;
  /** asserts the primary effect after `ticks` more ticks */ check: (c: Ctx) => void;
}

const hpLoss = (d: Fighter) => dummyDef().stats.hp - d.hp;
const hitEvents = (w: World) => w.events.flatMap((e) => (e.type === 'hit' ? [e] : []));
const frameWithHitbox = (m: MoveDef) => m.frames.filter((f) => f.hitbox).map((f) => f.hitbox!);
const sumHits = (m: MoveDef) => frameWithHitbox(m).reduce((s, h) => s + h.damage, 0);
const invulnTicks = (m: MoveDef) => m.frames.filter((f) => f.invuln).reduce((s, f) => s + f.ticks, 0);
const pin = (i: number, dx: number) => (c: Ctx) => { c.dummies[i]!.x = c.a.x + dx; };

const EXACT_POOL_HITS = 8; // ttl 120 at rehit 15, observed and deterministic
const rows: Row[] = [
  // ---- Kael
  { label: 'Kael D>A Gale Shot', fighter: 'kael', cmd: 'D>A', moveId: 'galeShot', mp: 50, spots: [{ dx: 200 }], ticks: 40,
    check: ({ def, dummies }) => {
      const p = def.projectiles!.galeShot!;
      expect(p).toMatchObject({ speed: 11, ttl: 60, hit: { damage: 45, knockback: [6, 3], hitstun: 12, fall: 30 } });
      expect(hpLoss(dummies[0]!)).toBe(p.hit!.damage);
    } },
  { label: 'Kael D^A Updraft (spinKick)', fighter: 'kael', cmd: 'D^A', moveId: 'spinKick', mp: 80, spots: [{ dx: 30 }], ticks: 20,
    check: ({ move, dummies }) => {
      const h = frameWithHitbox(move)[0]!;
      expect(move.frames.some((f) => f.vy === 10)).toBe(true);
      expect(h).toMatchObject({ damage: 60, knockback: [4, 9], fall: 60 });
      expect(hpLoss(dummies[0]!)).toBe(h.damage);
      expect(['fall', 'lying']).toContain(dummies[0]!.state); // fall 60 knocks down
    } },
  { label: 'Kael D>J Cyclone Dash', fighter: 'kael', cmd: 'D>J', moveId: 'cyclone', mp: 90, spots: [{ dx: 40 }], ticks: 40,
    each: pin(0, 40),
    check: ({ move, dummies, hits }) => {
      const hbs = frameWithHitbox(move);
      expect(hbs).toHaveLength(3);
      expect(hbs.map((h) => h.damage)).toEqual([24, 24, 24]);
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
  { label: 'Brakka DvA Ground Slam', fighter: 'brakka', cmd: 'DvA', moveId: 'groundSlam', mp: 120, spots: [{ dx: -50 }], ticks: 30,
    check: ({ move, dummies }) => {
      const h = frameWithHitbox(move)[0]!;
      expect(h).toMatchObject({ x: -80, w: 160, damage: 60, knockback: [3, 9], fall: 100 });
      expect(hpLoss(dummies[0]!)).toBe(h.damage);
    } },
  { label: 'Brakka D>J Fault Line', fighter: 'brakka', cmd: 'D>J', moveId: 'faultLine', mp: 100, spots: [{ dx: 120 }, { dx: 200 }], ticks: 50,
    check: ({ def, dummies }) => {
      const p = def.projectiles!.faultLine!;
      expect(p).toMatchObject({ speed: 8, h: 20, pierce: 3, ttl: 70, hit: { damage: 50, knockback: [2, 8], fall: 60 } });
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
      expect(p).toMatchObject({ speed: 7, homing: 0.25, ttl: 90, hit: { damage: 25, hitstun: 12 } });
      expect(hpLoss(dummies[0]!)).toBe(2 * p.hit!.damage);
    } },
  { label: 'Morrow D^A Starfall', fighter: 'morrow', cmd: 'D^A', moveId: 'starfall', mp: 150, spots: [{ dx: 300 }], ticks: 90,
    check: ({ def, dummies, move }) => {
      const p = def.projectiles!.starfall!;
      expect(move.frames[0]!.requires).toBe('target');
      expect(p).toMatchObject({ target: 'nearestEnemy', delay: 30, fallFrom: 300, vy: -18, w: 60, hit: { damage: 90, fall: 100 } });
      expect(p.ttl).toBeGreaterThan(p.delay! + Math.ceil(p.fallFrom! / -p.vy!));
      expect(hpLoss(dummies[0]!)).toBe(p.hit!.damage);
    } },
  { label: 'Morrow D>J Blink', fighter: 'morrow', cmd: 'D>J', moveId: 'blink', mp: 50, spots: [], ticks: 30,
    check: ({ a, x0, move }) => {
      const tp = move.frames.find((f) => f.teleport)!;
      expect(tp.teleport).toEqual({ to: 'forward', dist: 160 });
      expect(a.x - x0).toBe(160);
      expect(invulnTicks(move)).toBe(6);
    } },
  { label: 'Morrow DvJ Ward (self)', fighter: 'morrow', cmd: 'DvJ', moveId: 'ward', mp: 100, spots: [], ticks: 2,
    check: ({ a, move }) => {
      const ally = move.frames.find((f) => f.allyStatus)!.allyStatus!;
      expect(ally).toEqual({ status: { kind: 'shield', ticks: 150, amount: 80 }, range: 200 });
      const s = a.statuses.find((x) => x.kind === 'shield')!;
      expect(s.amount).toBe(ally.status.amount);
      expect(s.ticks).toBeGreaterThan(ally.status.ticks - 10);
      expect(s.ticks).toBeLessThanOrEqual(ally.status.ticks);
    } },
  // ---- Vesh
  { label: 'Vesh D>A Umbral Claw', fighter: 'vesh', cmd: 'D>A', moveId: 'umbralClaw', mp: 60, spots: [{ dx: 40 }], ticks: 40,
    each: pin(0, 40),
    check: ({ move, dummies, hits }) => {
      expect(hits).toBe(3);
      const hbs = frameWithHitbox(move);
      expect(hbs.map((h) => h.damage)).toEqual([18, 18, 18]);
      expect(hbs.map((h) => h.rehit)).toEqual([3, 3, 3]);
      expect(hbs[2]!.fall).toBe(60);
      expect(move.frames.filter((f) => f.vx === 7).reduce((s, f) => s + f.ticks, 0)).toBe(9);
      expect(hpLoss(dummies[0]!)).toBe(sumHits(move));
      expect(['fall', 'lying']).toContain(dummies[0]!.state);
    } },
  { label: 'Vesh D>J Shade Step', fighter: 'vesh', cmd: 'D>J', moveId: 'shadeStep', mp: 70, spots: [{ dx: 300, dz: -50 }], ticks: 30,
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
  { label: 'Vesh DvJ Smoke Veil', fighter: 'vesh', cmd: 'DvJ', moveId: 'smokeVeil', mp: 70, spots: [], ticks: 2,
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
      expect(p).toMatchObject({ speed: 9, hit: { damage: 30, knockback: [-6, 2], status: { kind: 'slow', ticks: 60 } } });
      const d = dummies[0]!;
      expect(hpLoss(d)).toBe(p.hit!.damage);
      expect(hasStatus(d, 'slow')).toBe(true);
      // pulled toward the caster: ends up closer than a wall-push would leave it
      expect(d.x).toBeLessThan(a.x + 150);
    } },
  { label: 'Tide DvA Frost Pool', fighter: 'tide', cmd: 'DvA', moveId: 'frostPool', mp: 80, spots: [{ dx: 80, dz: 25 }], ticks: 130,
    check: ({ def, dummies, w, hits }) => {
      const p = def.projectiles!.frostPool!;
      expect(p).toMatchObject({ w: 120, ttl: 120, rehit: 15, zRange: 30, stationary: true, spawn: { x: 80 }, hit: { damage: 8, status: { kind: 'slow', ticks: 30 } } });
      const d = dummies[0]!;
      expect(hpLoss(d)).toBeGreaterThanOrEqual(2 * p.hit!.damage);
      expect(hpLoss(d) % p.hit!.damage).toBe(0);
      expect(hasStatus(d, 'slow')).toBe(true);
      expect(hits).toBe(hpLoss(d) / p.hit!.damage);
      expect(hits).toBe(EXACT_POOL_HITS);
      expect(w.projectiles).toHaveLength(0); // expired at ttl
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
];

describe('kits: one row per special', () => {
  it('covers all 16 specials of the five fighters', () => {
    expect(rows).toHaveLength(16);
  });

  for (const row of rows) {
    it(row.label, () => {
      const def = char(row.fighter);
      const move = def.moves[row.moveId]!;
      expect(def.commands[row.cmd]).toBe(row.moveId);
      expect(move.mpCost).toBe(row.mp);

      const { w, a, dummies } = arena(def, row.spots);
      const ctx: Ctx = { w, a, dummies, x0: a.x, z0: a.z, mp0: a.mp, hits: 0, move, def };
      expect(a.mp).toBe(MP_MAX);
      const count = () => { ctx.hits += hitEvents(w).filter((e) => e.attacker === a.id).length; };
      for (const f of frames(row.cmd)) { tickAll(w, f); count(); row.each?.(ctx); }
      // MP: exactly the spec cost left the pool on the cast tick (plus that tick's regen).
      expect(MP_MAX - a.mp).toBe(row.mp - MP_REGEN_PER_TICK);
      expect(a.moveId).toBe(row.moveId);

      for (let i = 0; i < row.ticks; i++) { tickAll(w); count(); row.each?.(ctx); }
      row.check(ctx);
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
      for (const f of frames('DvJ')) tickAll(w, f);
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
    for (const f of frames('DvJ')) step(w, { 0: f, 1: 0 });
    expect(a.statuses.find((s) => s.kind === 'shield')!.amount).toBe(80);
    const dmg = char('kael').moves.attack1!.frames.find((f) => f.hitbox)!.hitbox!.damage;
    const hp0 = a.hp;
    for (let i = 0; i < 15; i++) step(w, { 0: 0, 1: i === 0 ? A : 0 });
    expect(a.hp).toBe(hp0);
    expect(a.statuses.find((s) => s.kind === 'shield')!.amount).toBe(80 - dmg);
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

  it('Blink and Shade Step invulnerability covers exactly 6 ticks in the sim', () => {
    const count = (fighter: string, cmd: Cmd, spots: Spot[]) => {
      const { w, a } = arena(char(fighter), spots);
      let n = 0;
      for (const f of frames(cmd)) { tickAll(w, f); if (isInvulnerable(a)) n++; }
      for (let i = 0; i < 20; i++) { tickAll(w); if (isInvulnerable(a)) n++; }
      return n;
    };
    expect(count('morrow', 'D>J', [])).toBe(6);
    expect(count('vesh', 'D>J', [{ dx: 300 }])).toBe(6);
  });
});

describe('kits: stats, basics and data validation', () => {
  const STATS: Record<string, { hp: number; walkX: number; walkZ: number; runX: number; jumpVy: number; weight: number; w: number; h: number;
    rigScale: number; tint: number; accent: number; element: string; weapon?: { kind: string; length: number } }> = {
    kael: { hp: 500, walkX: 4, walkZ: 2.5, runX: 9, jumpVy: 13, weight: 1.0, w: 36, h: 88, rigScale: 1.0, tint: 0x4fb3a5, accent: 0xe8f6f3, element: 'wind' },
    brakka: { hp: 600, walkX: 3.4, walkZ: 2.2, runX: 7.5, jumpVy: 11.5, weight: 1.4, w: 44, h: 100, rigScale: 1.15, tint: 0x8a6a3b, accent: 0xd9c08c, element: 'earth' },
    morrow: { hp: 420, walkX: 3.6, walkZ: 2.3, runX: 8, jumpVy: 12.5, weight: 0.9, w: 34, h: 86, rigScale: 0.98, tint: 0x7b5cd6, accent: 0xd9ccff, element: 'arcane', weapon: { kind: 'staff', length: 40 } },
    vesh: { hp: 450, walkX: 4.6, walkZ: 2.8, runX: 10.5, jumpVy: 13.5, weight: 0.9, w: 34, h: 86, rigScale: 0.97, tint: 0x3a3a52, accent: 0x9c7bd6, element: 'shadow' },
    tide: { hp: 520, walkX: 3.8, walkZ: 2.4, runX: 8.5, jumpVy: 12.5, weight: 1.05, w: 38, h: 90, rigScale: 1.02, tint: 0x2f7fd0, accent: 0xbfe6ff, element: 'water' },
  };

  it('every character JSON in data/characters validates', () => {
    const files = readdirSync(new URL('../../data/characters/', import.meta.url)).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const f of files) {
      const r = validateCharacter(load(`../../data/characters/${f}`), rig);
      expect(r.ok ? [] : r.errors, f).toEqual([]);
    }
  });

  for (const [name, s] of Object.entries(STATS)) {
    it(`${name} stats, theme and weapon match ROSTER section 1`, () => {
      const c = char(name);
      expect(c.stats).toEqual({ hp: s.hp, walkX: s.walkX, walkZ: s.walkZ, runX: s.runX, jumpVy: s.jumpVy, weight: s.weight, hurtbox: { w: s.w, h: s.h } });
      expect(c.rigScale).toBe(s.rigScale);
      expect(c.theme).toEqual({ element: s.element, tint: s.tint, accent: s.accent });
      expect(c.weapon).toEqual(s.weapon);
      for (const p of Object.values(c.projectiles ?? {})) expect(p.element).toBe(s.element);
    });

    it(`${name} basics follow the ROSTER pattern`, () => {
      const c = char(name);
      const mult = s.weight >= 1.2 ? 1.2 : 1;
      const reach = s.weapon ? 20 : 0;
      const base = { attack1: [25, 20, 45], attack2: [30, 25, 55], attack3: [45, 60, 50], runAttack: [50, 60, 55], jumpAttack: [40, 60, 55] } as const;
      for (const [m, [dmg, fall, w]] of Object.entries(base)) {
        const hb = frameWithHitbox(c.moves[m]!)[0]!;
        expect(hb.damage, `${name} ${m} damage`).toBe(Math.round(dmg * mult));
        expect(hb.fall, `${name} ${m} fall`).toBe(fall);
        expect(hb.w, `${name} ${m} reach`).toBe(w + reach);
        const windup = c.moves[m]!.frames[0]!.ticks;
        const kaelWindup = char('kael').moves[m]!.frames[0]!.ticks;
        expect(windup, `${name} ${m} windup`).toBe(kaelWindup + (mult > 1 ? 2 : 0));
      }
      expect(c.moves.attack1!.chain).toBe('attack2');
      expect(c.moves.attack2!.chain).toBe('attack3');
    });
  }

  it('retired moves are gone: Kael dashPalm, Brakka shoulderCharge', () => {
    expect(char('kael').moves.dashPalm).toBeUndefined();
    expect(char('brakka').moves.shoulderCharge).toBeUndefined();
    expect(char('kael').commands).toEqual({ 'D>A': 'galeShot', 'D^A': 'spinKick', 'D>J': 'cyclone' });
    expect(char('brakka').commands).toEqual({ 'D>A': 'boulderToss', 'DvA': 'groundSlam', 'D>J': 'faultLine' });
    expect(char('morrow').commands).toEqual({ 'D>A': 'seekerOrbs', 'D^A': 'starfall', 'D>J': 'blink', 'DvJ': 'ward' });
    expect(char('vesh').commands).toEqual({ 'D>A': 'umbralClaw', 'D>J': 'shadeStep', 'DvJ': 'smokeVeil' });
    expect(char('tide').commands).toEqual({ 'D>A': 'undertow', 'DvA': 'frostPool', 'DvJ': 'iceWall' });
  });
});
