import { describe, expect, it } from 'vitest';
import {
  Button, GRAVITY, MP_MAX, addFighter, applyStatus, createWorld, spawnProjectiles, step, updateProjectiles, type CharacterDef, type Fighter, type ProjectileDef, type World,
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

  it('a moving projectile with rehit re-hits a target without spending pierce', () => {
    const wave: ProjectileDef = {
      w: 300, h: 100, speed: 1, ttl: 35, pierce: 2, rehit: 10, element: 'water', spawn: { x: 0, y: 0 },
      hit: { damage: 5, knockback: [0, 0], hitstun: 0, fall: 0 },
    };
    const { w, a, b } = setup({ wave }, 0);
    b.x = a.x + 60; b.z = a.z;
    fire(w, a, { projectile: 'wave' });
    for (let i = 0; i < 34; i++) tick(w);
    expect(b.hp).toBe(500 - 4 * 5); // ages 0, 10, 20, 30
    expect(w.projectiles[0]!.hitsLeft).toBe(1); // one target spent one pierce; its re-hits spent none
  });

  it('a gravity projectile still hits on its landing tick, then is removed', () => {
    const boulder: ProjectileDef = { w: 20, h: 20, speed: 4, vy: 8, gravity: true, ttl: 200, element: 'earth', hit: HIT, spawn: { x: 0, y: 30 } };
    // where is the boulder on the tick it reaches the ground? (same arithmetic as updateProjectiles)
    const a0 = setup({ boulder }).a;
    let x = a0.x, y = 30, vy = 8, last = x;
    do { last = x; x += 4; y += vy; vy -= GRAVITY; } while (y > 0);
    // target placed so the boulder only overlaps it once it has landed (one tick earlier it is 4 px further out)
    const reach = 20 / 2 + 36 / 2;
    const { w, a, b } = setup({ boulder }, x + reach - 1);
    expect(last + reach).toBeLessThan(x + reach - 1 + 4);
    fire(w, a, { projectile: 'boulder' });
    for (let i = 0; i < 60 && w.projectiles.length; i++) tick(w);
    expect(b.hp).toBe(500 - 40);
    expect(w.projectiles).toHaveLength(0);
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

  describe('advanced projectiles', () => {
    const B = Button;
    const quietFrame = { ticks: 1, pose: 'idle' };
    // Casts command D<dir>A: Defend, then direction, then Attack; `hold` further ticks keep Attack held, then release.
    function cast(w: World, dir: number, hold = 0) {
      tick(w, B.Defend); tick(w, B.Defend | dir); tick(w, dir | B.Attack);
      for (let i = 0; i < hold; i++) tick(w, B.Attack);
      tick(w, 0);
    }
    function caster(over: Partial<CharacterDef>) {
      return testChar({ ...over, moves: { ...testChar().moves, ...over.moves } });
    }
    const orb: ProjectileDef = { w: 16, h: 16, speed: 7, homing: 0.25, ttl: 90, element: 'arcane', hit: { ...HIT, damage: 25 }, spawn: { x: 30, y: 40 } };

    it('homing orb curves toward an enemy offset in z', () => {
      const w = createWorld(testStage(), 1);
      const a = addFighter(w, caster({ projectiles: { orb }, moves: { m: { frames: [{ ticks: 2, pose: 'idle', spawn: { projectile: 'orb' } }] } }, commands: { 'D>A': 'm' } }), 0, 0);
      const b = addFighter(w, testChar(), 1, 1);
      a.z = 60; b.z = 160; b.x = 900; b.facing = -1;
      cast(w, B.Right);
      const p = w.projectiles[0]!;
      expect(p).toBeDefined();
      const vz0 = p.vz;
      for (let i = 0; i < 10; i++) tick(w);
      expect(p.vz).toBeGreaterThan(vz0 + 1);
      expect(Math.hypot(p.vx, p.vz)).toBeLessThanOrEqual(7 + 1e-9);
      expect(p.z).toBeGreaterThan(60);
      for (let i = 0; i < 80 && w.projectiles.length; i++) tick(w);
      expect(b.hp).toBe(475); // it reached and hit
    });

    it('homing orb with no living enemy flies straight', () => {
      const { w, a, b } = setup({ orb });
      b.state = 'ko';
      fire(w, a, { projectile: 'orb' });
      for (let i = 0; i < 5; i++) tick(w);
      expect(w.projectiles[0]!.vz).toBe(0);
      expect(w.projectiles[0]!.vx).toBe(7);
    });

    const star: ProjectileDef = {
      w: 60, h: 60, speed: 0, vy: -18, ttl: 120, target: 'nearestEnemy', delay: 30, fallFrom: 300, element: 'arcane',
      hit: { damage: 90, knockback: [2, 0], hitstun: 20, fall: 100 }, spawn: { x: 0, y: 0 },
    };
    const starChar = () => caster({
      projectiles: { star }, moves: { fall: { frames: [{ ticks: 1, pose: 'idle', requires: 'target', spawn: { projectile: 'star' } }], mpCost: 50 } },
      commands: { 'D^A': 'fall' },
    });

    it('starfall marker waits 30 ticks then falls and hits', () => {
      const w = createWorld(testStage(), 1);
      const a = addFighter(w, starChar(), 0, 0);
      const b = addFighter(w, testChar(), 1, 1);
      b.x = 700; b.z = 90;
      cast(w, B.Up);
      const p = w.projectiles[0]!;
      expect(p).toBeDefined();
      expect(p.x).toBe(700); expect(p.z).toBe(90); expect(p.armed).toBe(false);
      expect(a.mp).toBeLessThan(MP_MAX - 40);
      b.x = 1000; // marker does not track
      for (let i = 0; i < 20; i++) tick(w);
      expect(p.armed).toBe(false); expect(p.x).toBe(700); expect(p.y).toBe(0);
      expect(b.hp).toBe(500);
      for (let i = 0; i < 12; i++) tick(w);
      expect(p.armed).toBe(true);
      expect(p.y).toBeLessThanOrEqual(300);
      b.x = 700; // stand under it
      for (let i = 0; i < 40 && b.hp === 500; i++) tick(w);
      expect(b.hp).toBe(410);
      expect(w.projectiles.some((q) => q.id === p.id)).toBe(false);
    });

    it('starfall removed on landing when nobody is under it', () => {
      const { w, a } = setup({ star }, 1500);
      fire(w, a, { projectile: 'star' });
      for (let i = 0; i < 60; i++) tick(w);
      expect(w.projectiles).toHaveLength(0);
    });

    it('starfall with no enemy costs no mp', () => {
      const w = createWorld(testStage(), 1);
      const a = addFighter(w, starChar(), 0, 0);
      const b = addFighter(w, testChar(), 1, 1);
      b.state = 'ko';
      cast(w, B.Up);
      expect(a.mp).toBe(MP_MAX);
      expect(w.projectiles).toHaveLength(0);
      expect(a.state).not.toBe('move');
      expect(a.moveId).toBeNull();
    });

    const shot: ProjectileDef = {
      w: 16, h: 16, speed: 12, ttl: 200, pierce: 3, element: 'wind', spawn: { x: 30, y: 40 },
      chargeScale: { damage: [30, 90], speed: [12, 18] }, hit: { ...HIT, damage: 30 },
    };
    const chargeChar = () => caster({
      projectiles: { shot },
      moves: { cs: { frames: [{ ticks: 1, pose: 'idle', charge: { maxTicks: 30 } }, { ticks: 2, pose: 'idle', spawn: { projectile: 'shot' } }] } },
      commands: { 'D^A': 'cs' },
    });
    function chargeRun(hold: number) {
      const w = createWorld(testStage(), 1);
      const a = addFighter(w, chargeChar(), 0, 0);
      const b = addFighter(w, testChar(), 1, 1);
      b.x = 1500;
      cast(w, B.Up, hold);
      return { w, a, p: w.projectiles[0]! };
    }

    it('charged shot: tap gives 30 dmg, full 30-tick hold gives 90', () => {
      const tap = chargeRun(0);
      expect(tap.p.damageMult * 30).toBe(30); expect(tap.p.speed).toBe(12);
      const full = chargeRun(40);
      expect(full.p.damageMult * 30).toBe(90); expect(full.p.speed).toBe(18);
      expect(full.a.chargeTicks).toBe(0);
    });

    it('charged shot damage lands on the target', () => {
      const w = createWorld(testStage(), 1);
      addFighter(w, chargeChar(), 0, 0);
      const b = addFighter(w, testChar(), 1, 1);
      b.x = 600; b.facing = -1;
      cast(w, B.Up, 40);
      for (let i = 0; i < 30 && b.hp === 500; i++) tick(w);
      expect(b.hp).toBe(410);
    });

    it('release mid-charge scales linearly (15 ticks → 60)', () => {
      const { p, a } = chargeRun(15);
      expect(p.damageMult * 30).toBeCloseTo(60);
      expect(p.speed).toBeCloseTo(15);
      expect(a.chargeTicks).toBe(0);
    });

    it('stun during charge cancels it', () => {
      const w = createWorld(testStage(), 1);
      const a = addFighter(w, chargeChar(), 0, 0);
      const b = addFighter(w, testChar(), 1, 1);
      b.x = 1500;
      tick(w, B.Defend); tick(w, B.Defend | B.Up); tick(w, B.Up | B.Attack);
      for (let i = 0; i < 10; i++) tick(w, B.Attack);
      expect(a.chargeTicks).toBe(10);
      applyStatus(a, { kind: 'stun', ticks: 5 });
      tick(w, B.Attack);
      expect(a.chargeTicks).toBe(0);
      expect(a.moveId).toBeNull();
      for (let i = 0; i < 20; i++) tick(w, B.Attack);
      expect(w.projectiles).toHaveLength(0);
    });
  });

  describe('zRange', () => {
    const hitAtDz = (def: ProjectileDef, dz: number): number => {
      const { w, a, b } = setup({ bolt: def }, 480);
      b.z = a.z + dz;
      fire(w, a);
      for (let i = 0; i < 10 && w.projectiles.length; i++) tick(w);
      return 500 - b.hp;
    };
    it('defaults to Z_HIT_RANGE (14) in depth', () => {
      expect(hitAtDz(bolt, 14)).toBe(40);
      expect(hitAtDz(bolt, 20)).toBe(0);
    });
    it('a wider zRange hits targets farther away in depth, and not beyond it', () => {
      expect(hitAtDz({ ...bolt, zRange: 30 }, 25)).toBe(40);
      expect(hitAtDz({ ...bolt, zRange: 30 }, 30)).toBe(40);
      expect(hitAtDz({ ...bolt, zRange: 30 }, 31)).toBe(0);
    });
  });
});

describe('spawn rows and ripples (xStep, delayStep)', () => {
  it('projectile i spawns i * xStep further forward and arms after i * delayStep ticks', () => {
    const def = testChar({
      projectiles: { post: { w: 20, h: 40, speed: 0, ttl: 60, stationary: true, element: 'none', hit: { damage: 5, knockback: [0, 0], hitstun: 4, fall: 0 } } },
      moves: { ...testChar().moves, row: { frames: [{ ticks: 1, pose: 'idle', spawn: { projectile: 'post', count: 3, xStep: 50, delayStep: 4 } }] } },
      commands: { 'D>A': 'row' },
    });
    const w = createWorld(testStage(), 1);
    const f = addFighter(w, def, 0, 0);
    f.facing = -1;
    spawnProjectiles(w, f, { projectile: 'post', count: 3, xStep: 50, delayStep: 4 });
    const off = def.projectiles!.post!.spawn?.x ?? 30;
    expect(w.projectiles.map((p) => f.x - p.x)).toEqual([off, off + 50, off + 100]);
    expect(w.projectiles.map((p) => p.armed)).toEqual([true, false, false]);
    for (let i = 0; i < 4; i++) updateProjectiles(w);
    expect(w.projectiles.map((p) => p.armed)).toEqual([true, true, false]);
    for (let i = 0; i < 4; i++) updateProjectiles(w);
    expect(w.projectiles.map((p) => [p.armed, p.y])).toEqual([[true, 40], [true, 40], [true, 40]]); // armed where spawned (default height), not dropped like a sky strike
  });
});
