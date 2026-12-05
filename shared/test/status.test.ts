import { describe, expect, it } from 'vitest';
import {
  Button, absorbWithShield, addFighter, applyStatus, createWorld, hasStatus, speedMult, step,
  type Hitbox, type MoveDef, type MoveFrame, type World,
} from '../src';
import { testChar, testStage } from './fixtures';

const A = Button.Attack, Df = Button.Defend, R = Button.Right;
const HB: Hitbox = { x: 20, y: 40, w: 40, h: 30, damage: 30, knockback: [3, 0], hitstun: 10, fall: 20 };
const quiet: MoveFrame = { ticks: 1, pose: 'idle' };
const attack3f = (hb: Hitbox = HB): MoveDef => ({ frames: [quiet, { ticks: 1, pose: 'idle', hitbox: hb }, quiet] });

function charWith(moves: Record<string, MoveDef>, element = 'none') {
  return testChar({ moves: { ...testChar().moves, ...moves }, theme: { element, tint: 0xffffff, accent: 0xffffff } });
}

/** a (team 0) at x=400 facing right; b (team 1) at x=440 facing left; same z. */
function duel(hb: Hitbox = HB, element = 'none') {
  const w = createWorld(testStage(), 1);
  const a = addFighter(w, charWith({ attack1: attack3f(hb) }, element), 0, 0);
  const b = addFighter(w, testChar(), 1, 1);
  b.x = 440; b.facing = -1;
  return { w, a, b };
}
const tick = (w: World, a = 0, b = 0) => step(w, { 0: a, 1: b });

function solo(char = testChar()) {
  const w = createWorld(testStage(), 1);
  const f = addFighter(w, char, 0, 0);
  return { w, f };
}

describe('status effects', () => {
  it('burn deals 3 every 10 ticks', () => {
    const { w, f } = solo();
    applyStatus(f, { kind: 'burn', ticks: 60 });
    for (let i = 0; i < 9; i++) step(w, {});
    expect(f.hp).toBe(500);
    step(w, {});
    expect(f.hp).toBe(497);
    for (let i = 0; i < 10; i++) step(w, {});
    expect(f.hp).toBe(494);
  });

  it('burn expires after its duration', () => {
    const { w, f } = solo();
    applyStatus(f, { kind: 'burn', ticks: 20 });
    for (let i = 0; i < 20; i++) step(w, {});
    expect(hasStatus(f, 'burn')).toBe(false);
    expect(f.hp).toBe(494);
    for (let i = 0; i < 20; i++) step(w, {});
    expect(f.hp).toBe(494);
  });

  it('burn stops at 1 hp', () => {
    const { w, f } = solo();
    f.hp = 2;
    applyStatus(f, { kind: 'burn', ticks: 60 });
    for (let i = 0; i < 40; i++) step(w, {});
    expect(f.hp).toBe(1);
    expect(f.state).not.toBe('ko');
  });

  it('reapplying refreshes duration, no stacking', () => {
    const { w, f } = solo();
    applyStatus(f, { kind: 'slow', ticks: 60 });
    for (let i = 0; i < 5; i++) step(w, {});
    expect(f.statuses[0]!.ticks).toBe(55);
    applyStatus(f, { kind: 'slow', ticks: 60 });
    expect(f.statuses).toHaveLength(1);
    expect(f.statuses[0]!.ticks).toBe(60);
  });

  it('reapplying shield keeps the larger amount', () => {
    const { f } = solo();
    applyStatus(f, { kind: 'shield', ticks: 100, amount: 80 });
    applyStatus(f, { kind: 'shield', ticks: 50, amount: 30 });
    expect(f.statuses).toHaveLength(1);
    expect(f.statuses[0]).toMatchObject({ kind: 'shield', ticks: 50, amount: 80 });
    applyStatus(f, { kind: 'shield', ticks: 50, amount: 120 });
    expect(f.statuses[0]!.amount).toBe(120);
  });

  it('slow halves walk speed', () => {
    const { w, f } = solo();
    step(w, { 0: R });
    const normal = f.x - 400;
    const s = solo();
    applyStatus(s.f, { kind: 'slow', ticks: 60 });
    expect(speedMult(s.f)).toBe(0.5);
    expect(speedMult(f)).toBe(1);
    step(s.w, { 0: R });
    expect(s.f.x - 400).toBe(normal / 2);
    expect(normal).toBe(4);
  });

  it('snare blocks walking but allows attack1', () => {
    const dash: MoveDef = { frames: [{ ticks: 2, pose: 'idle', vx: 6 }, { ticks: 2, pose: 'idle' }] };
    const { w, f } = solo(charWith({ attack1: dash }));
    applyStatus(f, { kind: 'snare', ticks: 60 });
    step(w, { 0: R });
    expect(f.x).toBe(400);
    step(w, { 0: A });
    expect(f.state).toBe('move');
    expect(f.moveId).toBe('attack1');
    step(w, {});
    expect(f.x).toBe(400); // the move's own dash is blocked too
    expect(f.state).toBe('move');
  });

  it('stun cancels a move; a fighter stunned on the ground keeps its held crate', () => {
    const long: MoveDef = { frames: [{ ticks: 5, pose: 'idle' }, { ticks: 5, pose: 'idle' }] };
    const w = createWorld({ ...testStage(), crates: [{ x: 400, z: 110 }] }, 1);
    const f = addFighter(w, charWith({ throw: long }), 0, 0);
    const c = w.items[0]!;
    c.heldBy = 0; f.heldItemId = 0;
    step(w, { 0: A });
    expect(f.state).toBe('move');
    expect(f.moveId).toBe('throw');
    f.chargeTicks = 7;
    applyStatus(f, { kind: 'stun', ticks: 10 });
    step(w, {});
    expect(f.state).toBe('hurt');
    expect(f.moveId).toBeNull();
    expect(f.heldItemId).toBe(0);
    expect(c.heldBy).toBe(0);
    expect(f.chargeTicks).toBe(0);
    for (let i = 0; i < 5; i++) step(w, { 0: R }); // no input while stunned
    expect(f.state).toBe('hurt');
    expect(f.x).toBe(400);
    for (let i = 0; i < 6; i++) step(w, {});
    expect(hasStatus(f, 'stun')).toBe(false);
    expect(f.state).toBe('idle');
  });

  it('shield absorbs 80 then breaks', () => {
    const { f } = solo();
    applyStatus(f, { kind: 'shield', ticks: 300, amount: 80 });
    expect(absorbWithShield(f, 50)).toBe(0);
    expect(f.statuses[0]!.amount).toBe(30);
    expect(absorbWithShield(f, 50)).toBe(20);
    expect(hasStatus(f, 'shield')).toBe(false);
    expect(absorbWithShield(f, 50)).toBe(50);
  });

  it('shield soaks a hit before hp', () => {
    const { w, b } = duel();
    applyStatus(b, { kind: 'shield', ticks: 300, amount: 80 });
    tick(w, A); tick(w);
    expect(b.hp).toBe(500);
    expect(b.statuses[0]!.amount).toBe(50);
    expect(b.state).toBe('hurt'); // the hit still staggers
  });

  it('hitbox status applies on a clean hit and emits a status event', () => {
    const { w, b } = duel({ ...HB, status: { kind: 'burn', ticks: 60 } });
    tick(w, A); tick(w);
    expect(hasStatus(b, 'burn')).toBe(true);
    expect(w.events).toContainEqual({ type: 'status', id: 1, kind: 'burn' });
  });

  it('hitbox status is not applied to a defender', () => {
    const { w, b } = duel({ ...HB, status: { kind: 'burn', ticks: 60 } });
    tick(w, 0, Df);
    tick(w, A, Df); tick(w, 0, Df);
    expect(b.hp).toBe(497);
    expect(hasStatus(b, 'burn')).toBe(false);
    expect(w.events.some((e) => e.type === 'status')).toBe(false);
  });
});

describe('hit-stop', () => {
  const frozen = (f: { frameIndex: number; frameTick: number; stateTick: number; x: number; stun: number }) =>
    [f.frameIndex, f.frameTick, f.stateTick, f.x, f.stun];

  it('hit-stop freezes attacker and target 3 ticks (6 on knockdown, 1 defended)', () => {
    // normal
    let { w, a, b } = duel();
    tick(w, A); tick(w);
    expect(a.hitstop).toBe(3); expect(b.hitstop).toBe(3);
    const fa = frozen(a), fb = frozen(b);
    for (let i = 0; i < 3; i++) { tick(w); expect(frozen(a)).toEqual(fa); expect(frozen(b)).toEqual(fb); }
    expect(a.hitstop).toBe(0);
    tick(w);
    expect(frozen(a)).not.toEqual(fa); // resumed
    expect(frozen(b)).not.toEqual(fb);

    // knockdown
    ({ w, a, b } = duel({ ...HB, fall: 100 }));
    tick(w, A); tick(w);
    expect(b.state).toBe('fall');
    expect(a.hitstop).toBe(6); expect(b.hitstop).toBe(6);

    // defended
    ({ w, a, b } = duel());
    tick(w, 0, Df);
    tick(w, A, Df); tick(w, 0, Df);
    expect(b.state).toBe('defend');
    expect(a.hitstop).toBe(1); expect(b.hitstop).toBe(1);
  });

  it('a crate hit stops only the target', () => {
    const w = createWorld({ ...testStage(), crates: [{ x: 420, z: 110 }] }, 1);
    const a = addFighter(w, testChar(), 0, 0);
    const b = addFighter(w, testChar(), 1, 1);
    b.x = 440; b.facing = -1;
    const c = w.items[0]!;
    c.thrownBy = 0; c.vx = 14; c.y = 20;
    step(w, {});
    expect(w.events.find((e) => e.type === 'hit')).toBeDefined();
    expect(a.hitstop).toBe(0);
    expect(b.hitstop).toBeGreaterThan(0);
  });

  it('hit event carries position, element, knockdown', () => {
    let { w } = duel(HB, 'fire');
    tick(w, A); tick(w);
    expect(w.events).toContainEqual({
      type: 'hit', attacker: 0, target: 1, damage: 30, defended: false,
      x: 440, y: 44, z: 110, element: 'fire', knockdown: false, source: expect.any(String),
    });
    ({ w } = duel({ ...HB, fall: 100 }, 'ice'));
    tick(w, A); tick(w);
    expect(w.events.find((e) => e.type === 'hit')).toMatchObject({ element: 'ice', knockdown: true });
  });
});
