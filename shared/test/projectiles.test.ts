import { describe, expect, it } from 'vitest';
import {
  Button, addFighter, createWorld, spawnProjectiles, step, type CharacterDef, type Fighter, type ProjectileDef, type World,
} from '../src';
import { testChar, testStage } from './fixtures';

const HIT = { damage: 40, knockback: [4, 0] as [number, number], hitstun: 10, fall: 10 };
const bolt: ProjectileDef = { w: 20, h: 20, speed: 10, ttl: 60, element: 'wind', hit: HIT, spawn: { x: 30, y: 40 } };

function shooter(projectiles: Record<string, ProjectileDef>): CharacterDef {
  const base = testChar().moves;
  return testChar({
    projectiles,
    moves: { ...base, attack1: { frames: [{ ticks: 2, pose: 'idle', spawn: { projectile: 'bolt' } }] } },
  });
}
const tick = (w: World, ...inputs: number[]) => step(w, Object.fromEntries(inputs.map((v, i) => [i, v])));

function setup(projectiles: Record<string, ProjectileDef> = { bolt }, bx = 800) {
  const w = createWorld(testStage(), 1);
  const a = addFighter(w, shooter(projectiles), 0, 0);
  const b = addFighter(w, testChar(), 1, 1);
  b.x = bx; b.facing = -1;
  return { w, a, b };
}
const fire = (w: World, a: Fighter, spec = { projectile: 'bolt' } as Parameters<typeof spawnProjectiles>[2]) =>
  spawnProjectiles(w, a, spec);

describe('projectiles', () => {
  it('D>A gale-shot-like fixture spawns one projectile moving forward at speed', () => {
    const { w, a } = setup();
    tick(w, Button.Attack); // frame spawn fires on the move's first tick
    expect(w.projectiles).toHaveLength(1);
    const p = w.projectiles[0]!;
    expect(p.ownerId).toBe(a.id);
    expect(p.vx).toBe(10);
    expect(p.x).toBe(a.x + 30 + 10); // spawned at offset, then moved once this tick
    expect(p.y).toBe(40);
    tick(w);
    expect(w.projectiles[0]!.x).toBe(a.x + 30 + 20);
    expect(w.projectiles).toHaveLength(1); // frame has 2 ticks but spawns only once
  });

  it('projectile hits enemy for its damage and vanishes', () => {
    const { w, a, b } = setup({ bolt }, 480);
    fire(w, a);
    for (let i = 0; i < 10 && w.projectiles.length; i++) tick(w);
    expect(b.hp).toBe(460);
    expect(w.projectiles).toHaveLength(0);
    expect(w.events.find((e) => e.type === 'hit')).toMatchObject({ attacker: a.id, target: b.id, damage: 40, element: 'wind' });
    expect(a.hitstop).toBe(0); // projectile hits do not freeze the shooter
  });

  it('projectile does not hit own team', () => {
    const { w, a } = setup({ bolt });
    const c = addFighter(w, testChar(), 0, 1);
    c.x = 450;
    fire(w, a);
    for (let i = 0; i < 6; i++) tick(w);
    expect(c.hp).toBe(500);
  });

  it('pierce 3 hits three enemies then vanishes', () => {
    const { w, a, b } = setup({ bolt: { ...bolt, pierce: 3 } }, 460);
    const c = addFighter(w, testChar(), 1, 1); c.x = 520;
    const d = addFighter(w, testChar(), 1, 1); d.x = 580;
    const e = addFighter(w, testChar(), 1, 1); e.x = 640;
    fire(w, a);
    for (let i = 0; i < 20; i++) tick(w);
    expect([b.hp, c.hp, d.hp, e.hp]).toEqual([460, 460, 460, 500]);
    expect(w.projectiles).toHaveLength(0);
  });

  it('stationary area rehits every 15 ticks and is not consumed (R1)', () => {
    const pool: ProjectileDef = {
      w: 100, h: 20, speed: 0, ttl: 100, stationary: true, rehit: 15, element: 'ice',
      hit: { damage: 5, knockback: [0, 0], hitstun: 0, fall: 0 },
    };
    const { w, a, b } = setup({ pool }, 420);
    fire(w, a, { projectile: 'pool' });
    const hps: number[] = [];
    for (let i = 0; i < 40; i++) { tick(w); hps.push(b.hp); }
    // hit on ticks 0, 15, 30 (age counted from spawn)
    expect(hps[0]).toBe(495);
    expect(hps[14]).toBe(495);
    expect(hps[15]).toBe(490);
    expect(hps[30]).toBe(485);
    expect(w.projectiles).toHaveLength(1);
    for (let i = 0; i < 70; i++) tick(w);
    expect(w.projectiles).toHaveLength(0); // ttl 100
  });

  it('gravity projectile arcs and is removed on landing', () => {
    const boulder: ProjectileDef = { w: 20, h: 20, speed: 4, vy: 8, gravity: true, ttl: 200, element: 'earth', hit: HIT, spawn: { x: 0, y: 30 } };
    const { w, a } = setup({ boulder });
    fire(w, a, { projectile: 'boulder' });
    const p = w.projectiles[0]!;
    const ys: number[] = [];
    for (let i = 0; i < 40 && w.projectiles.length; i++) { tick(w); ys.push(p.y); }
    expect(ys[0]).toBe(38);
    expect(Math.max(...ys)).toBeGreaterThan(ys[0]!);
    expect(w.projectiles).toHaveLength(0);
    expect(ys.length).toBeLessThan(40);
  });

  it('wall deletes enemy projectile, not own team\'s', () => {
    const wall: ProjectileDef = {
      w: 20, h: 100, speed: 0, ttl: 200, stationary: true, blocksProjectiles: true, element: 'ice',
      hit: { damage: 0, knockback: [0, 0], hitstun: 0, fall: 0 }, spawn: { x: 0, y: 0 },
    };
    const { w, a, b } = setup({ bolt, wall });
    b.def = { ...b.def, projectiles: { bolt } };
    const ally = addFighter(w, testChar({ projectiles: { bolt } }), 0, 0);
    ally.x = 100;
    fire(w, b, { projectile: 'bolt' }); // enemy of a, heading left from x=800
    spawnProjectiles(w, a, { projectile: 'wall' });
    const wallP = w.projectiles.find((p) => p.defKey === 'wall')!;
    wallP.x = 700;
    wallP.vx = 0;
    // own-team projectile on the wall
    spawnProjectiles(w, ally, { projectile: 'bolt' });
    const own = w.projectiles.find((p) => p.ownerId === ally.id)!;
    own.x = 700; own.vx = 0;
    const enemy = w.projectiles.find((p) => p.ownerId === b.id)!;
    enemy.x = 702; enemy.vx = 0;
    tick(w);
    expect(w.projectiles.includes(enemy)).toBe(false);
    expect(w.projectiles.includes(own)).toBe(true);
    expect(w.projectiles.includes(wallP)).toBe(true);
  });

  it('projectiles removed at ttl and off-stage (no leak after 1800 ticks of spam)', () => {
    const { w, a, b } = setup({ bolt: { ...bolt, ttl: 40 } });
    b.x = 1500; // parked beyond bolt reach (ttl 40 x speed 10 = 400px from x=800), so no hit ever consumes a projectile
    let max = 0;
    for (let i = 0; i < 1800; i++) {
      if (i % 3 === 0) fire(w, a);
      a.facing = (i % 2 === 0 ? 1 : -1) as 1 | -1;
      a.x = 800;
      tick(w);
      max = Math.max(max, w.projectiles.length);
    }
    expect(max).toBeLessThanOrEqual(14);
    // stop firing; everything drains
    for (let i = 0; i < 50; i++) tick(w);
    expect(w.projectiles).toHaveLength(0);
    // off-stage
    a.x = 100; a.facing = -1; a.y = 0;
    const fast: ProjectileDef = { ...bolt, speed: 50, ttl: 1000 };
    a.def = { ...a.def, projectiles: { fast } };
    spawnProjectiles(w, a, { projectile: 'fast' });
    for (let i = 0; i < 10; i++) tick(w);
    expect(w.projectiles).toHaveLength(0);
  });

  it('a limited-pierce projectile hits the nearest enemy in front, even with a higher id (R5)', () => {
    for (const dir of [1, -1] as const) {
      const { w, a, b } = setup({ bolt }, 0); // b: id 1, placed behind the near one
      const c = addFighter(w, testChar(), 1, 1); // id 2
      a.x = 800; a.facing = dir;
      // overlapping both at spawn: projectile at x = 800 + 30*dir, w 20 -> spans +-10; hurtbox w 36
      b.x = 800 + dir * 30 + dir * 20; // farther along travel
      c.x = 800 + dir * 30 + dir * 5;  // nearer, higher id
      fire(w, a);
      tick(w);
      expect(c.hp).toBe(460);
      expect(b.hp).toBe(500);
      expect(w.projectiles).toHaveLength(0);
    }
  });

  it('uses the default spawn offset (30 forward, 40 up) when the def has none', () => {
    const noSpawn: ProjectileDef = { w: 20, h: 20, speed: 0, ttl: 5, element: 'none' };
    const { w, a } = setup({ bolt, noSpawn });
    fire(w, a, { projectile: 'noSpawn' });
    expect(w.projectiles[0]!.x).toBe(a.x + 30);
    expect(w.projectiles[0]!.y).toBe(a.y + 40);
    a.facing = -1;
    fire(w, a, { projectile: 'noSpawn' });
    expect(w.projectiles[1]!.x).toBe(a.x - 30);
  });

  it('a non-stationary projectile with vx 0 knocks back along the owner facing at spawn', () => {
    const still: ProjectileDef = { w: 20, h: 20, speed: 0, ttl: 5, element: 'none', hit: HIT, spawn: { x: 30, y: 40 } };
    const { w, a, b } = setup({ still }, 370);
    a.facing = -1;
    b.x = a.x - 30; b.facing = 1;
    fire(w, a, { projectile: 'still' });
    tick(w);
    expect(b.hp).toBe(460);
    expect(b.vx).toBeLessThan(0);
  });

  it('opposing walls do not delete each other (R4)', () => {
    const wall: ProjectileDef = {
      w: 20, h: 100, speed: 0, ttl: 50, stationary: true, blocksProjectiles: true, element: 'ice',
      hit: { damage: 0, knockback: [0, 0], hitstun: 0, fall: 0 }, spawn: { x: 0, y: 0 },
    };
    const { w, a, b } = setup({ wall });
    b.def = { ...b.def, projectiles: { wall } };
    b.x = a.x;
    fire(w, a, { projectile: 'wall' });
    fire(w, b, { projectile: 'wall' });
    for (let i = 0; i < 10; i++) tick(w);
    expect(w.projectiles).toHaveLength(2);
  });

  it('ids are monotonic and never reused', () => {
    const { w, a } = setup();
    fire(w, a); tick(w);
    const first = w.projectiles[0]!.id;
    w.projectiles.length = 0;
    fire(w, a);
    expect(w.projectiles[0]!.id).toBeGreaterThan(first);
  });

  // All three within Z_HIT_RANGE. B and C stand on the same spot: A's pierce-2 bolt overlaps both in one tick, and
  // B's and C's bolts both reach A in the same tick (two projectiles, one target).
  function trade(reversed: boolean, pierce: number) {
    const w = createWorld(testStage(), 1);
    const roles = ['A', 'B', 'C'] as const;
    const order = reversed ? [...roles].reverse() : [...roles];
    const by: Record<string, Fighter> = {};
    for (const r of order) {
      const f = addFighter(w, shooter({ bolt: { ...bolt, pierce } }), r === 'A' ? 0 : 1, 0);
      f.x = r === 'A' ? 400 : 600; f.z = 110; f.facing = r === 'A' ? 1 : -1;
      by[r] = f;
    }
    for (const r of roles) spawnProjectiles(w, by[r]!, { projectile: 'bolt' });
    for (let i = 0; i < 40; i++) tick(w);
    return { hp: Object.fromEntries(roles.map((r) => [r, by[r]!.hp])), left: w.projectiles.length };
  }

  it('3-fighter projectile trade identical when fighter creation order reversed', () => {
    const fwd = trade(false, 2), rev = trade(true, 2);
    expect(fwd.hp).toEqual({ A: 420, B: 460, C: 460 }); // damage really happened, incl. two hits on A in one tick
    expect(rev).toEqual(fwd);
  });

  it('a pierce-1 projectile overlapping two enemies hits the lowest fighter id when exactly co-located (id is the final tie-break)', () => {
    const fwd = trade(false, 1), rev = trade(true, 1);
    // A's bolt hits only one of B/C: whichever was created first. B's and C's own bolts still hit A.
    expect(fwd.hp).toEqual({ A: 420, B: 460, C: 500 });
    expect(rev.hp).toEqual({ A: 420, B: 500, C: 460 });
  });

  it('fan of 3 has vz -2/0/2', () => {
    const { w, a } = setup({ bolt });
    spawnProjectiles(w, a, { projectile: 'bolt', count: 3, vzSpread: 2, zSpread: 10 });
    expect(w.projectiles.map((p) => p.vz)).toEqual([-2, 0, 2]);
    expect(w.projectiles.map((p) => p.z)).toEqual([a.z - 10, a.z, a.z + 10]);
  });
});
