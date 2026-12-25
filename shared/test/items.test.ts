import { describe, expect, it } from 'vitest';
import { Button, addFighter, createWorld, step, type MoveDef, type World } from '../src';
import { testChar, testStage } from './fixtures';

const A = Button.Attack;
const HB = { x: 20, y: 40, w: 40, h: 30, damage: 30, knockback: [3, 0] as [number, number], hitstun: 10, fall: 20 };

/** a (team 0) at x=400 facing right; b (team 1) at bx facing left; crate at crateX. */
function setup(crateX = 420, bx = 440, aMoves: Record<string, MoveDef> = {}) {
  const stage = { ...testStage(), crates: [{ x: crateX, z: 110 }] };
  const w = createWorld(stage, 1);
  const base = testChar().moves;
  const attack1: MoveDef = { frames: [{ ticks: 1, pose: 'idle', hitbox: HB }] };
  const a = addFighter(w, testChar({ moves: { ...base, attack1, ...aMoves } }), 0, 0);
  const b = addFighter(w, testChar(), 1, 1);
  b.x = bx; b.facing = -1;
  return { w, a, b, crate: w.items[0]! };
}
const tick = (w: World, a = 0, b = 0) => step(w, { 0: a, 1: b });
/** Pick the crate up and let the pick move finish. */
function pickUp(w: World) { tick(w, A); tick(w); }

describe('crates', () => {
  it('attack near a crate picks it up', () => {
    const { w, a, crate } = setup();
    tick(w, A);
    expect(a.state).toBe('move');
    expect(a.moveId).toBe('pick');
    expect(crate.heldBy).toBe(a.id);
    expect(a.heldItemId).toBe(crate.id);
    tick(w);
    expect(crate.x).toBe(a.x);
    expect(crate.z).toBe(a.z);
    expect(crate.y).toBe(a.def.stats.hurtbox.h);
    a.x += 50; tick(w);
    expect(crate.x).toBe(a.x);
  });

  it('attack away from crates does a normal attack1', () => {
    const { w, a, b, crate } = setup(900);
    tick(w, A);
    expect(a.moveId).toBe('attack1');
    expect(crate.heldBy).toBeNull();
    expect(b.hp).toBe(470);
  });

  it('holder cannot attack1 or pick another crate; attack throws', () => {
    const { w, a, b, crate } = setup(420, 440); // b stands inside attack1 range
    pickUp(w);
    expect(a.heldItemId).toBe(crate.id);
    expect(b.hp).toBe(500);
    w.items.push({ id: 1, kind: 'crate', x: 400, y: 0, z: 110, vx: 0, vy: 0, vz: 0, heldBy: null, thrownBy: null, gone: false, age: 0, hit: [], wear: 0 });
    tick(w, A);
    expect(a.moveId).toBe('throw');
    expect(w.items[1]!.heldBy).toBeNull();
    expect(a.heldItemId).toBeNull();
    expect(crate.thrownBy).toBe(a.id);
    expect(b.hp).toBe(500);
  });

  /** Double tap right and keep holding, `n` ticks in all. */
  const dash = (w: World, n = 4) => { const R = Button.Right; for (const b of [R, 0, ...Array(n).fill(R)]) tick(w, b); };

  it.each(['crate', 'barrel'] as const)('a %s is too heavy to run with: the double tap walks', (kind) => {
    const { w, a, crate } = setup(420, 1000);
    crate.kind = kind;
    pickUp(w); tick(w); dash(w);
    expect(a.heldItemId).toBe(crate.id);
    expect(a.state).toBe('walk');
    expect(a.vx).toBe(a.def.stats.walkX);
  });

  it.each(['rock', 'ball', 'shuriken', 'net', 'sword'] as const)('a %s is light: its holder runs', (kind) => {
    const { w, a, crate } = setup(420, 1000);
    crate.kind = kind;
    pickUp(w); tick(w); dash(w);
    expect(a.heldItemId).toBe(crate.id);
    expect(a.state).toBe('run');
  });

  it('can run again once the crate is thrown', () => {
    const { w, a } = setup(420, 1000);
    pickUp(w); tick(w, A);
    for (let i = 0; i < 20; i++) tick(w);
    dash(w);
    expect(a.state).toBe('run');
  });

  it.each(['crate', 'rock'] as const)('attack in the air throws a held %s and keeps the jump going', (kind) => {
    const { w, a, crate } = setup(420, 1000);
    crate.kind = kind;
    pickUp(w); tick(w);
    tick(w, Button.Jump | Button.Right); tick(w, Button.Right); tick(w, Button.Right);
    const vx = a.vx;
    tick(w, A);
    expect(a.moveId).toBe('throw');
    for (let i = 0; i < 4 && a.heldItemId !== null; i++) tick(w);
    expect(a.heldItemId).toBeNull();
    expect(crate.thrownBy).toBe(a.id);
    expect(crate.y).toBeGreaterThan(a.def.stats.hurtbox.h);
    expect(vx).toBeGreaterThan(0);
    expect(a.vx).toBe(vx);
  });

  it('throw launches crate forward', () => {
    const { w, a, crate } = setup(420, 1000);
    pickUp(w);
    tick(w, A);
    expect(crate.vx).toBe(14);
    expect(crate.vy).toBe(6);
    expect(crate.thrownBy).toBe(a.id);
    expect(crate.heldBy).toBeNull();
    expect(a.heldItemId).toBeNull();
    const x0 = crate.x;
    tick(w);
    expect(crate.x).toBe(x0 + 14);
    expect(crate.y).toBeGreaterThan(a.def.stats.hurtbox.h);
  });

  it('thrown crate hits opponent for 60 and knocks down', () => {
    const { w, a, b } = setup(420, 560);
    pickUp(w);
    tick(w, A);
    for (let i = 0; i < 40 && b.hp === 500; i++) tick(w);
    expect(b.hp).toBe(440);
    expect(b.state).toBe('fall');
    expect(b.vx).toBeGreaterThan(0);
    expect(w.events).toContainEqual({
      type: 'hit', attacker: a.id, target: b.id, damage: 60, defended: false,
      x: expect.any(Number), y: 44, z: b.z, element: 'crate', knockdown: true, source: 'crate',
    });
    const crate = w.items[0]!;
    expect(crate.thrownBy).toBeNull();
    expect(crate.vx).toBe(0);
    expect(crate.vy).toBe(0);
  });

  // b stands where the crate arrives from the front, so defend applies
  it('defended crate hit does reduced damage and no knockdown', () => {
    const { w, b } = setup(420, 640);
    pickUp(w);
    tick(w, A);
    for (let i = 0; i < 40 && b.hp === 500; i++) tick(w, 0, Button.Defend);
    expect(b.hp).toBe(494);
    expect(b.state).toBe('defend');
  });

  it('crate hit can KO and ends the match', () => {
    const { w, b } = setup(420, 560);
    b.hp = 50;
    pickUp(w);
    tick(w, A);
    for (let i = 0; i < 40 && !w.over; i++) tick(w);
    expect(b.state).toBe('ko');
    expect(w.over).toBe(true);
    expect(w.events).toContainEqual({ type: 'win', team: 0 });
  });

  it('thrown crate cannot hit the thrower', () => {
    const { w, a } = setup(420, 1500);
    a.facing = -1; // throws backwards, then the crate lands: never overlaps thrower on the way out
    pickUp(w);
    tick(w, A);
    const crate = w.items[0]!;
    // put the crate right on the thrower while in flight
    crate.x = a.x; crate.y = 10;
    tick(w);
    expect(a.hp).toBe(500);
    expect(crate.thrownBy).toBe(a.id);
  });

  it('crate thrown at the wall stops at x = stage.width', () => {
    const { w, a, crate } = setup(1500, 100);
    a.x = 1500; a.z = 110;
    pickUp(w);
    tick(w, A);
    for (let i = 0; i < 60; i++) tick(w);
    expect(crate.x).toBe(w.stage.width);
    expect(crate.y).toBe(0);
  });

  it('crate lands and can be picked up again', () => {
    const { w, a, crate } = setup(420, 1500);
    pickUp(w);
    tick(w, A); tick(w);
    for (let i = 0; i < 40 && crate.thrownBy !== null; i++) tick(w);
    expect(crate.thrownBy).toBeNull();
    expect(crate.y).toBe(0);
    expect(crate.vx).toBe(0);
    a.x = crate.x - 10; a.z = crate.z;
    tick(w); tick(w, A);
    expect(crate.heldBy).toBe(a.id);
  });

  it('a flinch keeps the held crate; a knockdown knocks it out of the hand, harmlessly, away from the hit', () => {
    const { w, a, b, crate } = setup(420, 440);
    pickUp(w);
    const base = testChar().moves;
    b.def = testChar({ moves: { ...base, attack1: { frames: [{ ticks: 1, pose: 'idle', hitbox: HB }] } } });
    tick(w, 0, A);
    expect(a.hp).toBe(470);
    expect(a.state).toBe('hurt');
    expect(a.heldItemId).toBe(crate.id);
    expect(crate.heldBy).toBe(a.id);
    // a knockdown blow
    for (let i = 0; i < 20 && (a.state !== 'idle' || b.state !== 'idle'); i++) tick(w);
    b.def = testChar({ moves: { ...base, attack1: { frames: [{ ticks: 1, pose: 'idle', hitbox: { ...HB, fall: 80 } }] } } });
    const x0 = a.x;
    tick(w, 0, A);
    expect(a.state).toBe('fall');
    expect(a.heldItemId).toBeNull();
    expect(crate.heldBy).toBeNull();
    expect(crate.thrownBy).toBeNull();
    expect(crate.y).toBeGreaterThan(0);
    expect(crate.vx).toBeLessThan(0); // b hit from the right
    const bHp = b.hp;
    for (let i = 0; i < 40 && crate.y > 0; i++) tick(w);
    expect(crate.y).toBe(0);
    expect(crate.vx).toBe(0);
    expect(crate.x).toBeLessThan(x0);
    expect(b.hp).toBe(bHp);
  });

  it('crate that hit an opponent falls to the ground and can be picked up again', () => {
    const { w, a, b, crate } = setup(420, 640);
    pickUp(w);
    tick(w, A);
    for (let i = 0; i < 40 && b.hp === 500; i++) tick(w);
    expect(b.hp).toBe(440);
    expect(crate.thrownBy).toBeNull();
    expect(crate.vx).toBe(0);
    for (let i = 0; i < 40 && crate.y > 0; i++) tick(w);
    expect(crate.y).toBe(0);
    expect(crate.vy).toBe(0);
    a.x = crate.x - 10; a.z = crate.z;
    tick(w); tick(w, A);
    expect(crate.heldBy).toBe(a.id);
  });

  describe('3-frame throw', () => {
    const q = { ticks: 1, pose: 'idle' };
    const throw3: MoveDef = { frames: [q, q, q] };

    it('crate stays held until the last frame, then launches', () => {
      const { w, a, crate } = setup(420, 1000, { throw: throw3 });
      pickUp(w);
      tick(w, A);
      expect(a.frameIndex).toBe(0);
      expect(crate.heldBy).toBe(a.id);
      expect(crate.vx).toBe(0);
      tick(w);
      expect(a.frameIndex).toBe(1);
      expect(crate.heldBy).toBe(a.id);
      expect(crate.thrownBy).toBeNull();
      tick(w);
      expect(a.frameIndex).toBe(2);
      expect(crate.heldBy).toBeNull();
      expect(crate.vx).toBe(14);
      expect(crate.thrownBy).toBe(a.id);
    });

    it('a hit on the holder during wind-up cancels the throw; the crate stays in hand', () => {
      const { w, a, b, crate } = setup(420, 440, { throw: throw3 });
      const base = testChar().moves;
      b.def = testChar({ moves: { ...base, attack1: { frames: [{ ticks: 1, pose: 'idle', hitbox: HB }] } } });
      pickUp(w);
      tick(w, A);
      expect(crate.heldBy).toBe(a.id);
      tick(w, 0, A);
      expect(a.hp).toBe(470);
      expect(a.moveId).toBeNull();
      expect(a.heldItemId).toBe(crate.id);
      expect(crate.heldBy).toBe(a.id);
      for (let i = 0; i < 5; i++) tick(w);
      expect(crate.heldBy).toBe(a.id);
      expect(crate.vx).toBe(0);
      expect(crate.thrownBy).toBeNull();
    });
  });
});
