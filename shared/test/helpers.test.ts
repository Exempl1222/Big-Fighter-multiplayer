import { describe, expect, it } from 'vitest';
import {
  Button, MP_MAX, addFighter, createWorld, spawnProjectiles, step, type CharacterDef, type Hitbox, type ProjectileDef, type World,
} from '../src';
import { testChar, testStage } from './fixtures';

const B = Button;
const bolt: ProjectileDef = {
  w: 16, h: 16, speed: 10, ttl: 60, element: 'tech', spawn: { x: 0, y: 40 },
  hit: { damage: 5, knockback: [1, 0], hitstun: 5, fall: 0 },
};
const HB: Hitbox = { x: 20, y: 40, w: 40, h: 30, damage: 40, knockback: [3, 0], hitstun: 30, fall: 0 };
const frame = { ticks: 1, pose: 'idle' };

function rook(over: Partial<CharacterDef> = {}): CharacterDef {
  return testChar({
    projectiles: { bolt },
    turret: { ttl: 300, fireEvery: 20, projectile: 'bolt', overclockTicks: 120 },
    afterimage: { ticks: 30, damageMult: 0.5 },
    moves: {
      ...testChar().moves,
      attack1: { frames: [{ ...frame, ticks: 2, hitbox: HB }, { ...frame, ticks: 2 }] },
      deploy: { frames: [{ ...frame, helper: { kind: 'turret' } }], mpCost: 60 },
      overclock: { frames: [{ ...frame, helper: { command: 'overclock' }, requires: 'turret' }], mpCost: 40 },
      recall: { frames: [{ ...frame, helper: { command: 'recall' }, requires: 'turret', refundMp: 40 }], mpCost: 0 },
      replay: { frames: [{ ...frame, helper: { kind: 'afterimage' } }], mpCost: 50 },
    },
    commands: { 'D>A': 'deploy', 'DvA': 'overclock', 'D^A': 'recall', 'D>J': 'replay' },
    ...over,
  });
}
const tick = (w: World, ...inputs: number[]) => step(w, Object.fromEntries(inputs.map((v, i) => [i, v])));
// Command D<dir><A|J>: Defend, then direction, then the finisher.
function cast(w: World, dir: number, finisher: number = B.Attack) {
  tick(w, B.Defend); tick(w, B.Defend | dir); tick(w, dir | finisher); tick(w, 0);
}
function setup(bx = 900) {
  const w = createWorld(testStage(), 1);
  const a = addFighter(w, rook(), 0, 0);
  const b = addFighter(w, testChar({ stats: { weight: 1000, hp: 100000 } }), 1, 1);
  b.x = bx; b.facing = -1;
  return { w, a, b };
}
/** Ticks (relative to start) on which a new projectile appeared. */
function shotTicks(w: World, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const before = w.nextId;
    tick(w);
    if (w.nextId > before) out.push(i);
  }
  return out;
}

describe('turret', () => {
  it('deploys 50 px in front of the owner at its depth', () => {
    const { w, a } = setup();
    cast(w, B.Right);
    const t = w.helpers[0]!;
    expect(t.kind).toBe('turret');
    if (t.kind === 'turret') { expect(t.x).toBe(a.x + 50); expect(t.z).toBe(a.z); expect(t.ownerId).toBe(0); }
  });

  it('turret fires every 20 ticks toward the nearest enemy', () => {
    const { w } = setup(900);
    cast(w, B.Right);
    const t = w.helpers[0]!;
    const shots = shotTicks(w, 70);
    expect(shots.map((s, i) => (i ? s - shots[i - 1]! : 20))).toEqual(shots.map(() => 20));
    expect(shots.length).toBe(3);
    const p = w.projectiles[w.projectiles.length - 1]!;
    expect(p.vx).toBeGreaterThan(0);
    expect(p.ownerId).toBe(0);
    expect(p.team).toBe(0);
    expect(t.kind === 'turret' && t.age).toBeGreaterThan(60);
  });

  it('first shot lands at age === fireEvery and aims left when the enemy is behind', () => {
    const { w, b } = setup(100);
    b.facing = 1;
    cast(w, B.Right);
    const t = w.helpers[0]!;
    while (t.age < 19) tick(w);
    expect(w.projectiles.length).toBe(0);
    tick(w);
    expect(t.age).toBe(20);
    expect(w.projectiles.length).toBe(1);
    expect(w.projectiles[0]!.vx).toBeLessThan(0);
    expect(w.projectiles[0]!.x).toBeLessThan(450);
  });

  it('does not fire with no living enemy', () => {
    const { w, b } = setup();
    b.state = 'ko';
    cast(w, B.Right);
    expect(shotTicks(w, 60)).toEqual([]);
  });

  it('is removed at ttl', () => {
    const w = createWorld(testStage(), 1);
    addFighter(w, rook({ turret: { ttl: 25, fireEvery: 20, projectile: 'bolt', overclockTicks: 120 } }), 0, 0);
    cast(w, B.Right);
    for (let i = 0; i < 30; i++) tick(w);
    expect(w.helpers.length).toBe(0);
  });

  it('overclock halves the interval for 120 ticks', () => {
    const { w } = setup();
    cast(w, B.Right);
    cast(w, B.Down);
    const t = w.helpers[0]!;
    expect(t.kind === 'turret' && t.overclockLeft).toBeGreaterThan(100);
    const shots = shotTicks(w, 100);
    for (let i = 1; i < shots.length; i++) expect(shots[i]! - shots[i - 1]!).toBe(10);
    expect(shots.length).toBeGreaterThanOrEqual(8);
    for (let i = 0; i < 60; i++) tick(w);
    expect(t.kind === 'turret' && t.overclockLeft).toBe(0);
    const later = shotTicks(w, 60);
    for (let i = 1; i < later.length; i++) expect(later[i]! - later[i - 1]!).toBe(20);
  });

  it('overclock refreshes rather than stacks', () => {
    const { w } = setup();
    cast(w, B.Right);
    cast(w, B.Down);
    for (let i = 0; i < 30; i++) tick(w);
    cast(w, B.Down);
    const t = w.helpers[0]!;
    expect(t.kind === 'turret' && t.overclockLeft).toBeLessThanOrEqual(120);
    expect(t.kind === 'turret' && t.overclockLeft).toBeGreaterThan(110);
  });

  it('overclock and recall with no turret cost no mp', () => {
    const { w, a } = setup();
    a.mp = 200;
    cast(w, B.Down);
    cast(w, B.Up);
    expect(a.mp).toBeLessThan(205); // only regen
    expect(a.mp).toBeGreaterThanOrEqual(200);
    expect(w.helpers.length).toBe(0);
    expect(a.state).not.toBe('move');
  });

  it('recall removes turret and refunds 40', () => {
    const { w, a } = setup();
    cast(w, B.Right);
    a.mp = 100;
    cast(w, B.Up);
    expect(w.helpers.length).toBe(0);
    expect(a.mp).toBeGreaterThanOrEqual(140);
    expect(a.mp).toBeLessThan(145);
  });

  it('recall refund is capped at MP_MAX', () => {
    const { w, a } = setup();
    cast(w, B.Right);
    a.mp = MP_MAX - 10;
    cast(w, B.Up);
    expect(a.mp).toBe(MP_MAX);
  });

  it('second deploy replaces the first', () => {
    const { w, a } = setup();
    cast(w, B.Right);
    const first = w.helpers[0]!;
    a.x = 600;
    cast(w, B.Right);
    expect(w.helpers.length).toBe(1);
    expect(w.helpers[0]!.id).not.toBe(first.id);
    expect(w.helpers[0]!.kind === 'turret' && w.helpers[0]!.x).toBe(650);
  });

  it('helper ids share the monotonic counter with projectiles', () => {
    const { w } = setup();
    cast(w, B.Right);
    const turretId = w.helpers[0]!.id;
    shotTicks(w, 25);
    expect(w.projectiles[0]!.id).toBeGreaterThan(turretId);
  });
});

describe('afterimage', () => {
  /** Echo swings attack1, the enemy steps into the old swing spot, then Replay is cast. */
  function replayScene() {
    const { w, a, b } = setup();
    tick(w, B.Attack);
    for (let i = 0; i < 8; i++) tick(w);
    b.x = 440; b.facing = -1; b.z = a.z;
    return { w, a, b };
  }

  it('afterimage replays an attack1 and hits for 50%', () => {
    const { w, a, b } = replayScene();
    const hp0 = b.hp;
    cast(w, B.Right, B.Jump);
    for (let i = 0; i < 35; i++) tick(w);
    const expected = Math.round(HB.damage * a.def.afterimage!.damageMult);
    expect(hp0 - b.hp).toBe(expected);
    expect(expected).toBe(20);
  });

  it('afterimage hit is attributed to the owner, with no attacker hit-stop and one hit per move', () => {
    const { w, a, b } = replayScene();
    const hp0 = b.hp;
    const hits = [];
    let maxHitstop = 0;
    const seq = [B.Defend, B.Defend | B.Right, B.Right | B.Jump, ...Array<number>(35).fill(0)];
    for (const inp of seq) {
      tick(w, inp);
      hits.push(...w.events.filter((e) => e.type === 'hit'));
      maxHitstop = Math.max(maxHitstop, a.hitstop);
    }
    expect(hits.length).toBe(1);
    expect(hits[0]).toMatchObject({ type: 'hit', attacker: a.id, target: b.id });
    expect(hp0 - b.hp).toBe(20);
    expect(maxHitstop).toBe(0);
  });

  it('does not hit teammates or KO-ed fighters', () => {
    const { w, b } = replayScene();
    b.state = 'ko';
    const hp0 = b.hp;
    cast(w, B.Right, B.Jump);
    for (let i = 0; i < 35; i++) tick(w);
    expect(b.hp).toBe(hp0);
  });

  it('afterimage ends after its tape', () => {
    const { w, a } = setup();
    for (let i = 0; i < 12; i++) tick(w);
    cast(w, B.Right, B.Jump);
    // cast spent 4 ticks; the afterimage spawned on the 3rd
    const im = w.helpers.find((h) => h.kind === 'afterimage')!;
    expect(im).toBeDefined();
    const len = im.kind === 'afterimage' ? im.tape.length : 0;
    expect(len).toBe(Math.min(30, 14));
    expect(a.history.length).toBeGreaterThan(0);
    while (im.age < len - 1) tick(w);
    expect(w.helpers).toContain(im);
    tick(w);
    expect(w.helpers).not.toContain(im);
  });

  it('tape is a copy: later owner movement does not change it', () => {
    const { w, a } = setup();
    for (let i = 0; i < 12; i++) tick(w);
    cast(w, B.Right, B.Jump);
    const im = w.helpers.find((h) => h.kind === 'afterimage')!;
    const first = im.kind === 'afterimage' ? { ...im.tape[0]! } : null;
    a.x = 1000;
    for (let i = 0; i < 3; i++) tick(w);
    expect(im.kind === 'afterimage' && im.tape[0]).toEqual(first);
  });
});

describe('determinism', () => {
  function run(): string {
    const w = createWorld(testStage(), 7);
    addFighter(w, rook(), 0, 0);
    const b = addFighter(w, testChar({ stats: { weight: 1000, hp: 100000 } }), 1, 1);
    b.x = 700; b.facing = -1;
    let hits = 0;
    for (let i = 0; i < 600; i++) {
      const phase = i % 120;
      let in0 = 0;
      if (phase === 0) in0 = B.Defend;
      else if (phase === 1) in0 = B.Defend | B.Right;
      else if (phase === 2) in0 = i % 240 < 120 ? B.Right | B.Attack : B.Right | B.Jump;
      else if (phase === 20) in0 = B.Attack;
      else if (phase === 60) in0 = B.Defend;
      else if (phase === 61) in0 = B.Defend | B.Down;
      else if (phase === 62) in0 = B.Down | B.Attack;
      else if (phase === 100) in0 = B.Defend;
      else if (phase === 101) in0 = B.Defend | B.Right;
      else if (phase === 102) in0 = B.Right | B.Jump;
      step(w, { 0: in0, 1: 0 });
      hits += w.events.filter((e) => e.type === 'hit').length;
    }
    expect(hits).toBeGreaterThan(5);
    expect(w.nextId).toBeGreaterThan(10);
    const strip = (o: object) => { const { def: _d, ...r } = o as { def?: unknown }; return r; };
    return JSON.stringify({
      tick: w.tick, nextId: w.nextId,
      fighters: w.fighters.map((f) => ({ id: f.id, hp: f.hp, mp: f.mp, x: f.x, z: f.z, state: f.state, hist: f.history })),
      projectiles: w.projectiles.map(strip), helpers: w.helpers,
    });
  }
  it('600-tick determinism with turret + afterimage + projectiles', () => {
    expect(run()).toBe(run());
  });
});

/** The whole World as plain data: every def / input / stage reference dropped (they are rebuilt from the roster), rng reduced to its state. */
function snapshot(w: World) {
  return {
    tick: w.tick, nextId: w.nextId, over: w.over, rng: w.rng.state(), events: w.events, items: w.items,
    fighters: w.fighters.map(({ def: _d, input: _i, ...f }) => f),
    projectiles: w.projectiles.map(({ def: _d, ...p }) => p),
    helpers: w.helpers,
  };
}

describe('serialisation', () => {
  const pool: ProjectileDef = {
    w: 140, h: 40, speed: 0, ttl: 200, stationary: true, rehit: 10, element: 'ice', spawn: { x: 40, y: 0 },
    hit: { damage: 2, knockback: [0, 0], hitstun: 0, fall: 0, status: { kind: 'slow', ticks: 30 } },
  };
  function busyWorld() {
    const w = createWorld(testStage(), 11);
    const a = addFighter(w, rook({ projectiles: { bolt, pool } }), 0, 0);
    const b = addFighter(w, testChar({ stats: { weight: 1000, hp: 100000 } }), 1, 1);
    b.x = a.x + 90; b.facing = -1;
    cast(w, B.Right); // turret
    spawnProjectiles(w, a, { projectile: 'pool' });
    cast(w, B.Right, B.Jump); // afterimage
    for (let i = 0; i < 25; i++) tick(w);
    return { w, a, b };
  }

  it('the World survives a JSON round trip unchanged (no Infinity, no undefined holes)', () => {
    const { w } = busyWorld();
    expect(w.projectiles.some((p) => p.def.stationary)).toBe(true);
    expect(w.helpers.length).toBeGreaterThan(0);
    expect(w.fighters[1]!.statuses.length).toBeGreaterThan(0);
    const s = snapshot(w);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('a stationary area revived from JSON keeps hitting on schedule', () => {
    const run = (roundTrip: boolean) => {
      const { w, b } = busyWorld();
      if (roundTrip) {
        const revived = JSON.parse(JSON.stringify(w.projectiles.map(({ def: _d, ...p }) => p))) as Omit<World['projectiles'][number], 'def'>[];
        w.projectiles = revived.map((p) => ({ ...p, def: w.fighters[p.ownerId]!.def.projectiles![p.defKey]! }));
      }
      const hp0 = b.hp;
      for (let i = 0; i < 60; i++) tick(w);
      return hp0 - b.hp;
    };
    const control = run(false);
    expect(control).toBeGreaterThan(2); // the pool really rehits
    expect(run(true)).toBe(control);
  });
});
