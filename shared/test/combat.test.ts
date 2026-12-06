import { describe, expect, it } from 'vitest';
import {
  Button, LYING_TICKS, addFighter, createWorld, step,
  type Hitbox, type MoveDef, type MoveFrame, type World,
} from '../src';
import { testChar, testStage } from './fixtures';

const A = Button.Attack, J = Button.Jump, Df = Button.Defend, R = Button.Right;

const HB: Hitbox = { x: 20, y: 40, w: 40, h: 30, damage: 30, knockback: [3, 0], hitstun: 10, fall: 20 };
const quiet: MoveFrame = { ticks: 1, pose: 'idle' };
/** 3-frame attack, hitbox on the second frame. */
const attack3f = (hb: Hitbox = HB, extra: Partial<MoveDef> = {}): MoveDef => ({
  frames: [quiet, { ticks: 1, pose: 'idle', hitbox: hb }, quiet], ...extra,
});

function charWith(moves: Record<string, MoveDef>, commands: Parameters<typeof testChar>[0] extends infer O ? (O extends { commands?: infer C } ? C : never) : never = {}) {
  const base = testChar().moves;
  return testChar({ moves: { ...base, ...moves }, commands });
}

/** a (team 0) at x=400 facing right; b (team 1) at x=440 facing left; same z. */
function duel(charA = charWith({ attack1: attack3f(), attack2: attack3f() }), charB = testChar()) {
  const w = createWorld(testStage(), 1);
  const a = addFighter(w, charA, 0, 0);
  const b = addFighter(w, charB, 1, 1);
  b.x = 440; b.facing = -1;
  return { w, a, b };
}
const tick = (w: World, a = 0, b = 0) => step(w, { 0: a, 1: b });

describe('combat', () => {
  it('attack1 hits target in range and lowers hp by 30', () => {
    const { w, b } = duel();
    tick(w, A);
    expect(b.hp).toBe(500);
    tick(w);
    expect(b.hp).toBe(470);
    expect(b.state).toBe('hurt');
    expect(b.vx).toBe(3);
    expect(w.events).toContainEqual({
      type: 'hit', attacker: 0, target: 1, damage: 30, defended: false,
      x: 440, y: 44, z: 110, element: 'none', knockdown: false, source: 'attack1',
    });
  });

  it('hurt target is pushed back, decaying, then recovers after hitstun', () => {
    const { w, b } = duel();
    tick(w, A); tick(w);
    for (let i = 0; i < 3; i++) tick(w); // hit-stop freezes both fighters 3 ticks
    tick(w);
    expect(b.x).toBe(443);
    expect(b.vx).toBe(1.5);
    for (let i = 0; i < 8; i++) tick(w);
    expect(b.vx).toBe(0);
    expect(b.state).toBe('hurt'); // hitstun 10 ticks: hurt through the 10th tick
    tick(w);
    expect(b.state).toBe('idle');
  });

  it('hurtbox boundary: touching does not hit, overlapping does', () => {
    // hitbox x range [420, 460]; hurtbox half-width 18 -> left edge 460 at x=478.
    const touching = duel(); touching.b.x = 478;
    tick(touching.w, A); tick(touching.w);
    expect(touching.b.hp).toBe(500);
    const overlapping = duel(); overlapping.b.x = 477.5;
    tick(overlapping.w, A); tick(overlapping.w);
    expect(overlapping.b.hp).toBe(470);
  });

  it('hitbox is mirrored when the attacker faces left', () => {
    const { w, a, b } = duel();
    a.x = 440; a.facing = -1; b.x = 400; b.facing = 1;
    tick(w, A); tick(w);
    expect(b.hp).toBe(470);
    expect(b.vx).toBe(-3);
  });

  it('no hit when z differs by 15', () => {
    const { w, b } = duel();
    b.z = 110 + 15;
    tick(w, A); tick(w);
    expect(b.hp).toBe(500);
  });

  it('hit when z differs by exactly 14', () => {
    const { w, b } = duel();
    b.z = 110 + 14;
    tick(w, A); tick(w);
    expect(b.hp).toBe(470);
  });

  it('no hit above the hitbox (hurtbox y range)', () => {
    const { w, b } = duel();
    b.y = 80; // hurtbox [80,168] vs hitbox y [40,70]
    tick(w, A); tick(w);
    expect(b.hp).toBe(500);
  });

  it('no friendly fire', () => {
    const { w, b } = duel();
    b.team = 0;
    tick(w, A); tick(w);
    expect(b.hp).toBe(500);
  });

  it('same move hits a target only once', () => {
    const long = charWith({ attack1: { frames: [{ ticks: 5, pose: 'idle', hitbox: HB }] } });
    const { w, b } = duel(long);
    let hits = 0;
    tick(w, A); hits += w.events.filter((e) => e.type === 'hit').length;
    for (let i = 0; i < 4; i++) { tick(w); hits += w.events.filter((e) => e.type === 'hit').length; }
    expect(hits).toBe(1);
    expect(b.hp).toBe(470);
  });

  it('defending target facing attacker takes 3 damage and no hitstun', () => {
    const { w, b } = duel();
    tick(w, 0, Df);
    tick(w, A, Df); tick(w, 0, Df);
    expect(b.hp).toBe(497);
    expect(b.state).toBe('defend');
    expect(b.fall).toBe(0);
    expect(b.x).toBeCloseTo(440.9, 5);
    expect(w.events).toContainEqual({
      type: 'hit', attacker: 0, target: 1, damage: 3, defended: true,
      x: 440, y: 44, z: 110, element: 'none', knockdown: false, source: 'attack1',
    });
  });

  it('defending with back turned takes full damage', () => {
    const { w, b } = duel();
    b.facing = 1;
    tick(w, 0, Df);
    tick(w, A, Df); tick(w, 0, Df);
    expect(b.hp).toBe(470);
    expect(b.state).toBe('hurt');
  });

  it('three hits accumulate fall past 60 and cause knockdown', () => {
    // fall decays 1/tick and chained hits are 2 ticks apart, so use 25 per hit: 25, 48, 71.
    const hb: Hitbox = { ...HB, damage: 10, fall: 25 };
    const m = (chain?: string): MoveDef => ({ frames: [{ ticks: 2, pose: 'idle', hitbox: hb }], ...(chain ? { chain } : {}) });
    const char = charWith({ attack1: m('attack2'), attack2: m('attack3'), attack3: m() });
    const { w, b } = duel(char);
    tick(w, A);
    expect(b.state).toBe('hurt'); expect(b.fall).toBe(25);
    for (let i = 0; i < 3; i++) tick(w); // hit-stop freezes both fighters 3 ticks
    tick(w, 0); tick(w, A);
    expect(b.state).toBe('hurt'); expect(b.fall).toBe(48);
    for (let i = 0; i < 3; i++) tick(w); // hit-stop freezes both fighters 3 ticks
    tick(w, 0); tick(w, A);
    expect(b.state).toBe('fall');
    expect(b.hp).toBe(470);
    expect(b.vx).toBe(3);
    expect(b.vy).toBe(4);
    expect(b.fall).toBe(0);
  });

  it('knocked-down fighter flies, lands lying, then gets up', () => {
    const hb: Hitbox = { ...HB, fall: 100, knockback: [6, 10] };
    const { w, b } = duel(charWith({ attack1: attack3f(hb) }), testChar({ stats: { weight: 2 } }));
    tick(w, A); tick(w);
    expect(b.state).toBe('fall');
    expect(b.vx).toBe(3); expect(b.vy).toBe(7.5); // lift 10 is a launcher: 10 / weight 2 = 5, boosted x1.5
    let n = 0;
    while (b.state === 'fall' && n++ < 60) tick(w);
    expect(b.state).toBe('lying');
    expect(b.y).toBe(0);
    expect(b.vx).toBe(0);
  });

  it('airborne target is knocked down even with low fall', () => {
    const { w, b } = duel();
    b.y = 10; b.state = 'jump'; b.vy = 0;
    // jump state in air still counts; hitbox y [40,70] vs hurtbox [10,98]
    tick(w, A); tick(w);
    expect(b.state).toBe('fall');
  });

  it('lying fighter is invulnerable for 30 ticks then gets up', () => {
    const long = charWith({ attack1: { frames: [{ ticks: 100, pose: 'idle', hitbox: HB }] } });
    const inv = duel(long);
    inv.b.state = 'lying';
    tick(inv.w, A);
    for (let i = 1; i < LYING_TICKS - 1; i++) tick(inv.w);
    expect(inv.b.state).toBe('lying');
    expect(inv.b.hp).toBe(500);

    const { w, b } = duel(testChar(), charWith({ getUp: { frames: [{ ticks: 5, pose: 'idle' }] } }));
    b.state = 'lying'; b.stateTick = 0;
    for (let i = 0; i < LYING_TICKS - 1; i++) tick(w);
    expect(b.state).toBe('lying');
    tick(w);
    expect(b.state).toBe('getUp');
    for (let i = 0; i < 4; i++) tick(w);
    expect(b.state).toBe('getUp');
    tick(w);
    expect(b.state).toBe('idle');
  });

  it('attack chain goes attack1 -> attack2 when Attack pressed during attack1', () => {
    const char = charWith({ attack1: attack3f(HB, { chain: 'attack2' }), attack2: attack3f() });
    const queued = duel(char);
    [A, 0, 0, 0, 0, A, 0].forEach((i) => tick(queued.w, i));
    expect(queued.a.state).toBe('move');
    expect(queued.a.moveId).toBe('attack2');
    expect(queued.a.hitTargets).toEqual([]);

    const unqueued = duel(char);
    [A, 0, 0, 0, 0, 0, 0].forEach((i) => tick(unqueued.w, i));
    expect(unqueued.a.state).toBe('idle');
  });

  it('an Attack press during the attacker hit-stop still queues the chain', () => {
    const char = charWith({ attack1: attack3f(HB, { chain: 'attack2' }), attack2: attack3f() });
    const { w, a, b } = duel(char);
    tick(w, A); tick(w); // hit lands on tick 1, hit-stop begins
    expect(b.hp).toBe(470);
    expect(a.hitstop).toBeGreaterThan(0);
    tick(w, A); // the press arrives while the attacker is frozen
    for (let i = 0; i < 8 && a.moveId !== 'attack2'; i++) tick(w);
    expect(a.moveId).toBe('attack2');
  });

  it('move next link is followed when no chain was queued', () => {
    const char = charWith({ attack1: attack3f(HB, { next: 'attack2' }), attack2: attack3f() });
    const { w, a } = duel(char);
    [A, 0, 0, 0, 0, 0, 0].forEach((i) => tick(w, i)); // 3 of them are hit-stop
    expect(a.moveId).toBe('attack2');
  });

  it('command D>A runs the mapped special and costs mp', () => {
    const char = charWith({ special: { frames: [quiet, quiet, quiet], mpCost: 40 } }, { 'D>A': 'special' });
    const { w, a } = duel(char);
    a.mp = 100;
    tick(w, Df); tick(w, Df | R); tick(w, Df | R | A);
    expect(a.state).toBe('move');
    expect(a.moveId).toBe('special');
    expect(a.mp).toBeCloseTo(100 - 40 + 1.5, 5);
  });

  it('command with insufficient mp does nothing special', () => {
    const char = charWith({ special: { frames: [quiet, quiet, quiet], mpCost: 40 } }, { 'D>A': 'special' });
    const { w, a } = duel(char);
    a.mp = 10;
    // Defend is released before the final Attack press, so a plain attack would start if the presses were not consumed.
    tick(w, Df); tick(w, Df | R); tick(w, R); tick(w, R | A);
    expect(a.state).not.toBe('move');
    expect(a.moveId).toBeNull();
    expect(a.mp).toBeCloseTo(12, 5);
  });

  it('both fighters hit each other on the same tick: both lose hp, order independent', () => {
    const run = (reverse: boolean) => {
      const { w } = duel(attackerChar(), attackerChar());
      if (reverse) w.fighters.reverse();
      tick(w, A, A); tick(w, 0, 0); tick(w, 0, 0);
      const byId = [...w.fighters].sort((p, q) => p.id - q.id);
      return byId.map((f) => ({ hp: f.hp, state: f.state, x: f.x, vx: f.vx, fall: f.fall }));
    };
    function attackerChar() { return charWith({ attack1: attack3f() }); }
    const fwd = run(false);
    expect(fwd[0]!.hp).toBe(470);
    expect(fwd[1]!.hp).toBe(470);
    expect(run(true)).toEqual(fwd);
  });

  it('knockback at x=1595 clamps to 1600', () => {
    const hb: Hitbox = { ...HB, knockback: [30, 0] };
    const { w, a, b } = duel(charWith({ attack1: attack3f(hb) }));
    a.x = 1575; b.x = 1595;
    tick(w, A); tick(w);
    for (let i = 0; i < 3; i++) tick(w); // hit-stop freezes both fighters 3 ticks
    tick(w);
    expect(b.hp).toBe(470);
    expect(b.x).toBe(1600);
  });

  it('ko emits win for the other team once', () => {
    const { w, b } = duel();
    b.hp = 20;
    tick(w, A); tick(w);
    expect(b.state).toBe('ko');
    expect(w.events).toContainEqual({ type: 'ko', id: 1 });
    expect(w.events).toContainEqual({ type: 'win', team: 0 });
    expect(w.over).toBe(true);
    const x = b.x;
    for (let i = 0; i < 5; i++) {
      tick(w);
      expect(w.events.filter((e) => e.type === 'win' || e.type === 'draw' || e.type === 'ko')).toEqual([]);
    }
    expect(b.state).toBe('ko');
    expect(b.x).toBe(x);
  });

  it('both ko on the same tick emits draw', () => {
    const mk = () => charWith({ attack1: attack3f() });
    const { w, a, b } = duel(mk(), mk());
    a.hp = 20; b.hp = 20;
    tick(w, A, A); tick(w);
    expect(a.state).toBe('ko'); expect(b.state).toBe('ko');
    expect(w.events).toContainEqual({ type: 'draw' });
    expect(w.events.some((e) => e.type === 'win')).toBe(false);
    expect(w.over).toBe(true);
  });

  it('jump attack runs in the air; landing ends it', () => {
    const char = charWith({ jumpAttack: { frames: [{ ticks: 100, pose: 'idle' }] } });
    const { w, a } = duel(char);
    tick(w, J); tick(w); tick(w, A);
    expect(a.moveId).toBe('jumpAttack');
    expect(a.y).toBeGreaterThan(0);
    let n = 0;
    while (a.state === 'move' && n++ < 60) tick(w);
    expect(a.state).toBe('idle');
    expect(a.y).toBe(0);
    expect(a.moveId).toBeNull();
  });

  it('a jump attack that ends mid-air returns to jump and then lands', () => {
    const { w, a } = duel();
    tick(w, J); tick(w); tick(w, A);
    expect(a.moveId).toBe('jumpAttack');
    tick(w); tick(w);
    expect(a.state).toBe('jump');
    let n = 0;
    while (a.state === 'jump' && n++ < 60) tick(w);
    expect(a.state).toBe('idle');
    expect(a.y).toBe(0);
  });

  it('only one jump attack per jump; the next jump allows one again', () => {
    const { w, a } = duel(); // fixture jumpAttack is 1 frame, so the fighter is back in 'jump' quickly
    tick(w, J); tick(w); tick(w, A);
    expect(a.moveId).toBe('jumpAttack');
    tick(w); tick(w);
    expect(a.state).toBe('jump');
    tick(w, A);
    expect(a.moveId).toBeNull();
    expect(a.state).toBe('jump');
    let n = 0;
    while (a.state === 'jump' && n++ < 60) tick(w);
    expect(a.state).toBe('idle');
    tick(w, J); tick(w); tick(w, A);
    expect(a.moveId).toBe('jumpAttack');
  });

  it('dash jump + attack keeps horizontal momentum through jumpAttack until landing', () => {
    const char = charWith({ jumpAttack: { frames: [{ ticks: 100, pose: 'idle' }] } });
    const { w, a } = duel(char);
    tick(w, R); tick(w, 0); tick(w, R); tick(w, 0); tick(w, J); tick(w);
    expect(a.state).toBe('jump');
    const runX = a.def.stats.runX;
    tick(w, A);
    expect(a.moveId).toBe('jumpAttack');
    expect(a.vx).toBe(runX);
    const x0 = a.x;
    tick(w);
    expect(a.x).toBe(x0 + runX);
    let n = 0;
    while (a.y > 0 && n++ < 60) tick(w);
    expect(a.vx).toBe(0);
  });

  it('attack while running starts runAttack with frame vx', () => {
    const char = charWith({ runAttack: { frames: [{ ticks: 4, pose: 'idle', vx: 6 }] } });
    const { w, a } = duel(char);
    tick(w, R); tick(w, 0); tick(w, R);
    expect(a.state).toBe('run');
    const x0 = a.x;
    tick(w, R | A);
    expect(a.moveId).toBe('runAttack');
    expect(a.x).toBe(x0 + 6);
    tick(w);
    expect(a.x).toBe(x0 + 12);
  });

  it('invulnerable move frames cannot be hit', () => {
    const { w, b } = duel(undefined, charWith({ attack1: { frames: [{ ticks: 20, pose: 'idle', invuln: true }] } }));
    tick(w, 0, A); tick(w, A); tick(w);
    expect(b.hp).toBe(500);
  });

  it('being hit interrupts an attack', () => {
    const { w, a } = duel(undefined, charWith({ attack1: attack3f() }));
    a.x = 400;
    tick(w, A, A); tick(w);
    expect(a.state).toBe('hurt');
    expect(a.moveId).toBeNull();
  });
  it('two hits on one target in the same tick: one ko, target stays ko', () => {
    const mk = () => charWith({ attack1: attack3f() });
    const w = createWorld(testStage(), 1);
    const a0 = addFighter(w, mk(), 0, 0);
    const a1 = addFighter(w, mk(), 0, 0);
    const t = addFighter(w, testChar(), 1, 1);
    a0.x = 400; a0.facing = 1; a1.x = 480; a1.facing = -1; t.x = 440; t.facing = -1; t.hp = 20;
    step(w, { 0: A, 1: A }); step(w, { 0: 0, 1: 0 });
    expect(t.state).toBe('ko');
    expect(w.events.filter((e) => e.type === 'ko')).toEqual([{ type: 'ko', id: 2 }]);
    expect(w.events.filter((e) => e.type === 'hit')).toHaveLength(1);
    expect(t.hp).toBe(-10);
  });

  it('simultaneous hits resolve from pre-resolution state regardless of ids/array order', () => {
    // Defender faces the "front" attacker (x=400) and has its back to the "back" attacker (x=480).
    const run = (backId: 0 | 1, reverse: boolean) => {
      const w = createWorld(testStage(), 1);
      const mk = () => charWith({ attack1: attack3f() });
      const atk = [addFighter(w, mk(), 0, 0), addFighter(w, mk(), 0, 0)];
      const d = addFighter(w, testChar(), 1, 1);
      const back = atk[backId]!, front = atk[1 - backId]!;
      front.x = 400; front.facing = 1; back.x = 480; back.facing = -1;
      d.x = 440; d.facing = -1;
      if (reverse) w.fighters.reverse();
      step(w, { [d.id]: Df }); // enter defend
      step(w, { [front.id]: A, [back.id]: A, [d.id]: Df });
      step(w, { [d.id]: Df });
      return { hp: d.hp, state: d.state, x: d.x, vx: d.vx, hits: w.events.length };
    };
    const base = run(0, false);
    expect(base.hp).toBe(500 - 3 - 30);
    for (const [id, rev] of [[1, false], [0, true], [1, true]] as const) expect(run(id, rev)).toEqual(base);
  });
});
