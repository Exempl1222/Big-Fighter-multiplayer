import { describe, expect, it } from 'vitest';
import {
  Button, HITSTOP_KNOCKDOWN, HITSTOP_NORMAL, addFighter, createWorld, hasStatus, step,
  type CharacterDef, type Hitbox, type MoveDef, type MoveFrame, type ProjectileDef, type World,
} from '../src';
import { testChar, testStage } from './fixtures';

const A = Button.Attack, Df = Button.Defend, R = Button.Right;
const HB: Hitbox = { x: 20, y: 40, w: 40, h: 30, damage: 10, knockback: [3, 0], hitstun: 30, fall: 0 };
const quiet: MoveFrame = { ticks: 1, pose: 'idle' };

function charWith(moves: Record<string, MoveDef>, extra: Partial<CharacterDef> = {}): CharacterDef {
  return testChar({ moves: { ...testChar().moves, ...moves }, ...extra });
}
const solo = (attack1: MoveDef) => charWith({ attack1 });
const tick = (w: World, ...inputs: number[]) => step(w, Object.fromEntries(inputs.map((v, i) => [i, v])));
const move1 = (f: MoveFrame, ticks = 4): MoveDef => ({ frames: [f, { ...quiet, ticks }] });

describe('multi-hit', () => {
  it('multi-hit dash hits the same target 3 times at rehit 4', () => {
    const dash = solo({ frames: [{ ticks: 12, pose: 'idle', hitbox: { ...HB, rehit: 4 } }] });
    const w = createWorld(testStage(), 1);
    addFighter(w, dash, 0, 0);
    const b = addFighter(w, testChar({ stats: { weight: 1000, hp: 5000 } }), 1, 1);
    b.x = 440; b.facing = -1;
    const hitTicks: number[] = [];
    for (let i = 0; i < 30; i++) {
      tick(w, i === 0 ? A : 0);
      if (w.events.some((e) => e.type === 'hit')) hitTicks.push(i);
    }
    expect(hitTicks).toEqual([0, 7, 14]); // active ticks 0, 4, 8; each 3-tick hit-stop pushes the next hit 3 world ticks later
  });

  it('a hitbox without rehit still hits once per move', () => {
    const w = createWorld(testStage(), 1);
    addFighter(w, solo({ frames: [{ ticks: 20, pose: 'idle', hitbox: HB }] }), 0, 0);
    const b = addFighter(w, testChar({ stats: { weight: 1000 } }), 1, 1);
    b.x = 440; b.facing = -1;
    let hits = 0;
    for (let i = 0; i < 30; i++) { tick(w, i === 0 ? A : 0); hits += w.events.filter((e) => e.type === 'hit').length; }
    expect(hits).toBe(1);
  });
});

describe('multi-hit rehit counts active ticks, not hit-stopped ones (R7)', () => {
  /** Attacker active-tick counter at each hit while a long rehit-4 frame is held across hit-stop. */
  const activeHitTicks = (airborneTarget: boolean) => {
    const dash = solo({ frames: [{ ticks: 20, pose: 'idle', hitbox: { ...HB, rehit: 4 } }] });
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, dash, 0, 0);
    const b = addFighter(w, testChar({ stats: { weight: 1000, hp: 5000 } }), 1, 1);
    b.x = 440; b.facing = -1;
    if (airborneTarget) b.y = 5; // airborne target: every hit is a knockdown hit
    const at: number[] = [];
    let start = -1, stopAtFirstHit = -1;
    for (let i = 0; i < 80; i++) {
      tick(w, i === 0 ? A : 0);
      if (airborneTarget) { b.y = 5; b.vy = 0; b.state = 'idle'; b.hitstop = Math.min(b.hitstop, 0); }
      if (w.events.some((e) => e.type === 'hit')) { if (start < 0) { start = a.activeTicks; stopAtFirstHit = a.hitstop; } at.push(a.activeTicks - start); }
    }
    return { at, stopAtFirstHit };
  };
  it('a rehit-4 frame hits on active ticks 0, 4, 8 across a 3-tick hit-stop', () => {
    const r = activeHitTicks(false);
    expect(r.at.slice(0, 3)).toEqual([0, 4, 8]);
    expect(r.stopAtFirstHit).toBe(HITSTOP_NORMAL);
  });
  it('and across a 6-tick knockdown hit-stop', () => {
    const r = activeHitTicks(true);
    expect(r.at.slice(0, 3)).toEqual([0, 4, 8]);
    expect(r.stopAtFirstHit).toBe(HITSTOP_KNOCKDOWN);
  });
});

describe('teleport', () => {
  it('blink moves 160 forward and clamps at the wall', () => {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, solo(move1({ ticks: 1, pose: 'idle', teleport: { to: 'forward', dist: 160 } })), 0, 0);
    tick(w, A);
    expect(a.x).toBe(560);
    expect(w.events).toContainEqual({ type: 'teleport', id: 0, fromX: 400, fromZ: 110 });
    a.state = 'idle'; a.moveId = null; a.x = 1500;
    for (let i = 0; i < 10; i++) tick(w);
    tick(w, A);
    expect(a.x).toBe(1600);
  });

  it('shade step lands behind the target and faces it, clamped when the target is at x=0', () => {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, solo(move1({ ticks: 1, pose: 'idle', teleport: { to: 'behindTarget' } })), 0, 0);
    const b = addFighter(w, testChar(), 1, 1);
    b.x = 800; b.z = 60; b.facing = -1;
    tick(w, A);
    expect(a.x).toBe(840);
    expect(a.z).toBe(60);
    expect(a.facing).toBe(-1);

    const w2 = createWorld(testStage(), 1);
    const a2 = addFighter(w2, solo(move1({ ticks: 1, pose: 'idle', teleport: { to: 'behindTarget' } })), 0, 0);
    const b2 = addFighter(w2, testChar(), 1, 1);
    b2.x = 0; b2.facing = 1;
    tick(w2, A);
    expect(a2.x).toBe(0);
    expect(a2.facing).toBe(1);
  });

  it('behindTarget with no enemy does nothing', () => {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, solo(move1({ ticks: 1, pose: 'idle', teleport: { to: 'behindTarget' } })), 0, 0);
    tick(w, A);
    expect(a.x).toBe(400);
    expect(w.events.some((e) => e.type === 'teleport')).toBe(false);
  });

  it('skip returns to the position 60 ticks ago', () => {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, solo(move1({ ticks: 1, pose: 'idle', teleport: { to: 'history', ticksAgo: 60 } })), 0, 0);
    const xs: number[] = [];
    for (let i = 0; i < 80; i++) { tick(w, R); xs.push(a.x); }
    tick(w); xs.push(a.x);
    const n = xs.length; // the skip happens on the next tick; history newest = xs[n-1]
    tick(w, A);
    expect(a.x).toBe(xs[n - 1 - 60]);
    expect(a.x).toBeLessThan(xs[n - 1]!);
  });
});

describe('statuses', () => {
  const ward = (): CharacterDef => solo(move1({ ticks: 1, pose: 'idle', allyStatus: { status: { kind: 'shield', ticks: 90, amount: 50 }, range: 200 } }));

  it('ward shields the nearest ally in range, else self', () => {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, ward(), 0, 0);
    const far = addFighter(w, testChar(), 0, 1);
    far.x = 700;
    const near = addFighter(w, testChar(), 0, 1);
    near.x = 550;
    const enemy = addFighter(w, testChar(), 1, 1);
    enemy.x = 420;
    tick(w, A);
    expect(hasStatus(near, 'shield')).toBe(true);
    expect(hasStatus(far, 'shield')).toBe(false);
    expect(hasStatus(a, 'shield')).toBe(false);
    expect(hasStatus(enemy, 'shield')).toBe(false);
    expect(w.events).toContainEqual({ type: 'status', id: near.id, kind: 'shield' });

    const w2 = createWorld(testStage(), 1);
    const a2 = addFighter(w2, ward(), 0, 0);
    const out = addFighter(w2, testChar(), 0, 1);
    out.x = 900;
    tick(w2, A);
    expect(hasStatus(a2, 'shield')).toBe(true);
    expect(hasStatus(out, 'shield')).toBe(false);
  });

  it('smoke veil makes self invisible for 90 ticks', () => {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, solo(move1({ ticks: 1, pose: 'idle', selfStatus: { kind: 'invisible', ticks: 90 } })), 0, 0);
    tick(w, A);
    expect(hasStatus(a, 'invisible')).toBe(true);
    expect(a.statuses.find((s) => s.kind === 'invisible')!.ticks).toBe(89);
    for (let i = 0; i < 89; i++) tick(w);
    expect(hasStatus(a, 'invisible')).toBe(false);
  });

  it('frame effects fire once per frame entry, not on every held charge tick', () => {
    const w = createWorld(testStage(), 1);
    addFighter(w, solo({ frames: [{ ticks: 1, pose: 'idle', charge: { maxTicks: 5 }, selfStatus: { kind: 'slow', ticks: 30 } }, quiet] }), 0, 0);
    let events = 0;
    for (let i = 0; i < 8; i++) { tick(w, A); events += w.events.filter((e) => e.type === 'status').length; }
    expect(events).toBe(1);
  });
});

describe('counter', () => {
  const riposte = (): CharacterDef => charWith({
    attack1: { frames: [{ ticks: 10, pose: 'idle', counter: { move: 'riposteStrike' } }] },
    riposteStrike: { frames: [{ ticks: 4, pose: 'idle', hitbox: HB }] },
  });
  const attacker = (): CharacterDef => charWith({ attack1: { frames: [quiet, { ticks: 1, pose: 'idle', hitbox: HB }, quiet] } });

  function duel() {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, riposte(), 0, 0);
    const b = addFighter(w, attacker(), 1, 1);
    b.x = 440; b.facing = -1;
    return { w, a, b };
  }

  it('riposte nullifies a hit and starts riposteStrike', () => {
    const { w, a, b } = duel();
    tick(w, A, A);
    tick(w);
    expect(a.hp).toBe(500);
    expect(a.hitstop).toBe(0);
    expect(a.state).toBe('move');
    expect(a.moveId).toBe('riposteStrike');
    expect(b.hitstop).toBe(6);
    expect(w.events.some((e) => e.type === 'hit')).toBe(false);
    expect(w.events.filter((e) => e.type === 'counter')).toEqual([{ type: 'counter', id: a.id }]);
    for (let i = 0; i < 3; i++) tick(w);
    expect(b.hp).toBe(490); // the riposte strike lands next tick
  });

  it('counters a projectile: the pierce is consumed, nobody is frozen, the riposte starts', () => {
    const bolt: ProjectileDef = { w: 20, h: 20, speed: 10, ttl: 60, element: 'wind', pierce: 2, spawn: { x: 0, y: 40 },
      hit: { damage: 40, knockback: [3, 0], hitstun: 10, fall: 0 } };
    const shooter = charWith({ attack1: { frames: [{ ticks: 2, pose: 'idle', spawn: { projectile: 'bolt' } }] } }, { projectiles: { bolt } });
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, riposte(), 0, 0);
    const b = addFighter(w, shooter, 1, 1);
    b.x = a.x + 15; b.facing = -1; // muzzle spawns on top of the riposter
    tick(w, A, A);
    expect(w.events.filter((e) => e.type === 'counter')).toEqual([{ type: 'counter', id: a.id }]);
    expect(w.events.some((e) => e.type === 'hit')).toBe(false);
    expect(a.hp).toBe(500);
    expect(a.moveId).toBe('riposteStrike');
    expect(a.hitstop).toBe(0);
    expect(b.hitstop).toBe(0); // no attacker hit-stop for a projectile source
    expect(w.projectiles).toHaveLength(1);
    expect(w.projectiles[0]!.hitsLeft).toBe(1); // one of two pierces was spent on the counter
  });

  it('a second hit on the same tick is not countered: the first one is, the second lands', () => {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, riposte(), 0, 0);
    const b = addFighter(w, attacker(), 1, 1);
    const c = addFighter(w, attacker(), 1, 1);
    b.x = 440; b.facing = -1; c.x = 440; c.facing = -1;
    tick(w, A, A, A);
    tick(w);
    expect(w.events.filter((e) => e.type === 'counter')).toHaveLength(1);
    expect(w.events.filter((e) => e.type === 'hit')).toHaveLength(1); // the later hit (attacker 2) is applied normally
    expect(a.hp).toBe(490);
    expect(a.state).toBe('hurt');
  });

  it('riposte does not trigger on a defended hit', () => {
    const { w, a, b } = duel();
    a.state = 'defend'; a.moveId = 'attack1'; a.frameIndex = 0;
    tick(w, Df, A);
    tick(w, Df);
    expect(a.moveId).toBe('attack1');
    expect(a.hp).toBe(499);
    expect(b.hitstop).toBe(1);
  });
});

describe('history', () => {
  it('history keeps 90 entries', () => {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, testChar(), 0, 0);
    for (let i = 0; i < 100; i++) tick(w, R);
    expect(a.history).toHaveLength(90);
    expect(a.history[89]).toMatchObject({ x: a.x, y: 0, z: a.z, facing: 1, state: 'walk', moveId: null, frameIndex: 0 });
    expect(a.history[0]!.x).toBeLessThan(a.history[89]!.x);
  });
});
