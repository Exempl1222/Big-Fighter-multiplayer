import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, JUGGLE_MAX, MP_MAX, addFighter, createWorld, hasStatus, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type World,
} from '../src';
import { testChar } from './fixtures';

/** Basic strings of Pyra, Rook and Wren (combos spec, group 1): every route reachable, cancels allowed and refused, the juggle chase. */
const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rigR.value);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
};
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;

const D = Button.Defend, A = Button.Attack, J = Button.Jump, DN = Button.Down, R = Button.Right, UP = Button.Up;
const dummy = () => testChar({ stats: { hp: 5000 } });
const DFA = [D, D | R, D | R | A], DFJ = [D, D | R, D | R | J], DUA = [D, D | UP, D | UP | A], DDA = [D, D | DN, D | DN | A], DDJ = [D, D | DN, D | DN | J];

type Step = number | ((k: Fighter, t: Fighter) => boolean);
type Run = { w: World; k: Fighter; t: Fighter; played: string[]; dealt: Record<string, number>; ignites: number; mpAt: Record<string, number> };

/** Play `name`'s steps against a dummy `dx` px ahead, recording the moves played and the damage dealt per source. */
function play(name: string, steps: Step[], dx = 40, after = 70): Run {
  const w = createWorld(stage, 3);
  const k = addFighter(w, char(name), 0, 0);
  k.x = 300; k.z = 100; k.facing = 1;
  const t = addFighter(w, dummy(), 1, 1);
  t.x = k.x + dx; t.z = k.z; t.facing = -1;
  const r: Run = { w, k, t, played: [], dealt: {}, ignites: 0, mpAt: {} };
  const tick = (input: number) => {
    step(w, { 0: input });
    if (k.moveId && !r.played.includes(k.moveId)) { r.played.push(k.moveId); r.mpAt[k.moveId] = k.mp; }
    for (const e of w.events) {
      if (e.type === 'hit' && e.attacker === 0) r.dealt[e.source ?? '?'] = (r.dealt[e.source ?? '?'] ?? 0) + e.damage;
      if (e.type === 'ignite') r.ignites++;
    }
  };
  for (const s of steps) {
    if (typeof s === 'number') tick(s);
    else for (let i = 0; i < 80 && !s(k, t); i++) tick(0);
  }
  for (let i = 0; i < after; i++) tick(0);
  return r;
}
const inMove = (id: string) => (k: Fighter) => k.moveId === id;
/** the move has connected and its hit-stop is over: the cancel / chain window is open */
const hitOn = (id: string) => (k: Fighter) => k.moveId === id && k.hitTargets.length > 0 && k.hitstop === 0;
const idle = (k: Fighter) => k.moveId === null && k.state === 'idle';
const downed = (t: Fighter) => ['fall', 'lying'].includes(t.state);

/** A, up + A, then jump-cancel the connected launcher and jump-attack the airborne target: every hit Kael-style, in order. */
function chase(name: string, launcher: string): { hits: { source: string; damage: number }[]; t: Fighter; k: Fighter } {
  const w = createWorld(stage, 3);
  const k = addFighter(w, char(name), 0, 0);
  k.x = 300; k.z = 100; k.facing = 1;
  const t = addFighter(w, dummy(), 1, 1);
  t.x = k.x + 40; t.z = k.z; t.facing = -1;
  const hits: { source: string; damage: number }[] = [];
  const tick = (input: number) => {
    step(w, { 0: input });
    for (const e of w.events) if (e.type === 'hit' && e.attacker === 0) hits.push({ source: e.source ?? '?', damage: e.damage });
  };
  tick(A); tick(0); tick(UP | A);
  for (let i = 0; i < 40 && !(k.moveId === launcher && k.hitTargets.length > 0); i++) tick(0);
  expect(k.moveId).toBe(launcher);
  tick(J); // jump cancel: leaves the move for a jump at once
  expect(k.state).toBe('jump'); expect(k.moveId).toBeNull();
  expect(t.state).toBe('fall');
  for (let i = 0; i < 40 && !hits.some((h) => h.source === 'jumpAttack'); i++) tick(i % 2 === 0 ? A | R : R);
  return { hits, t, k };
}

describe('Pyra basic strings', () => {
  const P = 'pyra';
  it('data: cancels, branches and the juggle starter as specced', () => {
    const d = char(P);
    expect(d.moves.attack1!.cancel).toEqual({ from: 1, into: ['emberVolley'] });
    expect(d.moves.attack2!.cancel).toEqual({ from: 1, into: ['emberVolley', 'infernoDive'] });
    expect(d.moves.attack3!.cancel).toBeUndefined();
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'up', to: 'risingFlare' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'flareKick' }, { dir: 'down', to: 'cinderSweep' }]);
    const hit = (id: string) => d.moves[id]!.frames.find((f) => f.hitbox)!.hitbox!;
    expect(hit('flareKick')).toMatchObject({ damage: 28, knockback: [4, 2], fall: 15, status: { kind: 'burn', ticks: 60 } });
    expect(hit('cinderSweep')).toMatchObject({ y: 0, h: 20, ignite: 20, fall: 60 });
    expect(hit('risingFlare')).toMatchObject({ knockback: [3, 8], fall: 60 });
    expect(d.moves.risingFlare!.frames[2]!.ticks).toBe(3); // 3-tick recovery
    expect(d.moves.risingFlare!.cancel).toEqual({ from: 1, into: [], jump: true });
    for (const id of ['flareKick', 'cinderSweep']) expect(d.moves[id]!.cancel, id).toBeUndefined();
  });

  it('default A A A: 25 + 30 + 45', () => {
    const r = play(P, [A, 0, A, inMove('attack2'), 0, A]);
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, attack3: 45 });
  });

  it('Flare Kick: A A, forward + A sets the target burning (25 + 30 + 28)', () => {
    const r = play(P, [A, 0, A, inMove('attack2'), 0, R | A], 40, 30);
    expect(r.played).toEqual(['attack1', 'attack2', 'flareKick']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, flareKick: 28 });
    expect(hasStatus(r.t, 'burn')).toBe(true);
  });

  it('Cinder Sweep: A A, down + A trips (25 + 30 + 22) and has nothing to ignite on a cold target', () => {
    const r = play(P, [A, 0, A, inMove('attack2'), 0, DN | A], 40, 40);
    expect(r.played).toEqual(['attack1', 'attack2', 'cinderSweep']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, cinderSweep: 22 });
    expect(downed(r.t)).toBe(true);
    expect(r.ignites).toBe(0);
  });

  it('payoff: Flare Kick, then a second string ending in Cinder Sweep ignites the burn (+20)', () => {
    const r = play(P, [A, 0, A, inMove('attack2'), 0, R | A,
      (_k, t) => t.fall <= 22 && t.state !== 'fall', A, 0, A, inMove('attack2'), 0, DN | A], 40, 20); // wait out the stagger so the string does not knock down early
    expect(r.played.filter((m) => m === 'flareKick' || m === 'cinderSweep')).toEqual(['flareKick', 'cinderSweep']);
    expect(r.ignites).toBe(1);
    expect(r.dealt.cinderSweep).toBe(22 + 20);
    expect(hasStatus(r.t, 'burn')).toBe(false); // consumed
  });

  it('Rising Flare: A, up + A launches (25 + 36)', () => {
    const r = play(P, [A, 0, UP | A], 40, 30);
    expect(r.played).toEqual(['attack1', 'risingFlare']);
    expect(r.dealt).toEqual({ attack1: 25, risingFlare: 36 });
    expect(downed(r.t)).toBe(true);
  });

  it('cancels: attack1 into Ember Volley only; attack2 into Ember Volley and Inferno Dive only', () => {
    const a1 = [A, hitOn('attack1')], a2 = [A, 0, A, hitOn('attack2')];
    expect(play(P, [...a1, ...DFA]).played).toEqual(['attack1', 'emberVolley']);
    expect(play(P, [...a1, ...DFJ]).played).toEqual(['attack1']); // Inferno Dive is attack2's
    expect(play(P, [...a1, ...DUA]).played).toEqual(['attack1']);
    expect(play(P, [...a2, ...DFA]).played).toEqual(['attack1', 'attack2', 'emberVolley']);
    expect(play(P, [...a2, ...DFJ]).played).toEqual(['attack1', 'attack2', 'infernoDive']);
    expect(play(P, [...a2, ...DUA]).played).toEqual(['attack1', 'attack2']); // Phoenix Rise is not in `into`
    expect(play(P, [...a2, ...DDA]).played).toEqual(['attack1', 'attack2']); // nor Kindle
    expect(play(P, [...a2, ...DDJ]).played).toEqual(['attack1', 'attack2']); // nor Detonation
  });

  it('the finishers do not cancel', () => {
    const cases: [Step[], string][] = [
      [[A, 0, A, inMove('attack2'), 0, A, hitOn('attack3'), ...DFA], 'attack3'],
      [[A, 0, A, inMove('attack2'), 0, R | A, hitOn('flareKick'), ...DFA], 'flareKick'],
      [[A, 0, A, inMove('attack2'), 0, DN | A, hitOn('cinderSweep'), ...DFA], 'cinderSweep'],
      [[A, 0, UP | A, hitOn('risingFlare'), ...DFA], 'risingFlare'],
    ];
    for (const [steps, last] of cases) {
      const r = play(P, steps);
      expect(r.played, last).toContain(last);
      expect(r.played, last).not.toContain('emberVolley');
    }
  });

  it('a cancel needs a connected hit: on a whiff the special does nothing and no MP is paid', () => {
    const r = play(P, [A, inMove('attack1'), 0, 0, ...DFA], 400);
    expect(r.played).toEqual(['attack1']);
    expect(r.k.mp).toBe(MP_MAX);
  });

  it('cancel routes: damage and MP', () => {
    const a1 = play(P, [A, hitOn('attack1'), ...DFA], 40, 60);
    expect(a1.dealt.attack1).toBe(25);
    expect(a1.dealt.ember).toBe(3 * 18); // three embers
    expect(a1.mpAt.emberVolley).toBeLessThanOrEqual(MP_MAX - 59); // 60 MP paid
    const dive = play(P, [A, 0, A, hitOn('attack2'), ...DFJ], 40, 60);
    expect(dive.dealt.attack1 + dive.dealt.attack2).toBe(55);
    expect(dive.mpAt.infernoDive).toBeLessThanOrEqual(MP_MAX - 99);
  });

  it('juggle: Rising Flare launches, the jump cancel chases, the jump attack lands (3 hits in order, inside the juggle cap)', () => {
    const r = chase(P, 'risingFlare');
    expect(r.hits.map((h) => [h.source, h.damage])).toEqual([['attack1', 25], ['risingFlare', 36], ['jumpAttack', 40]]);
    expect(r.t.juggle).toBeLessThanOrEqual(JUGGLE_MAX);
    expect(r.t.hp).toBe(5000 - 101);
  });
});

describe('Rook basic strings', () => {
  const K = 'rook';
  it('data: cancels, branches and the juggle starter as specced', () => {
    const d = char(K);
    expect(d.moves.attack1!.cancel).toEqual({ from: 1, into: ['wrenchToss'] });
    expect(d.moves.attack2!.cancel).toEqual({ from: 2, into: ['wrenchToss', 'steamVent'] });
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'up', to: 'boltJab' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'wrenchSwing' }, { dir: 'down', to: 'gearTrip' }]);
    const hit = (id: string) => d.moves[id]!.frames.find((f) => f.hitbox)!.hitbox!;
    expect(hit('wrenchSwing')).toMatchObject({ damage: 40, push: 80 });
    expect(hit('gearTrip')).toMatchObject({ y: 0, h: 20, damage: 20, fall: 60 });
    expect(hit('boltJab')).toMatchObject({ damage: 30, knockback: [3, 8], fall: 60 });
    expect(d.moves.boltJab!.cancel).toEqual({ from: 1, into: [], jump: true });
    for (const id of ['attack3', 'wrenchSwing', 'gearTrip']) expect(d.moves[id]!.cancel, id).toBeUndefined();
  });

  it('default A A A: 30 + 18 + 18 + 54', () => {
    const r = play(K, [A, 0, A, inMove('attack2'), 0, A]);
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ attack1: 30, attack2: 36, attack3: 54 });
  });

  it('Wrench Swing: A A, forward + A pushes (30 + 36 + 40)', () => {
    const r = play(K, [A, 0, A, inMove('attack2'), 0, R | A]);
    expect(r.played).toEqual(['attack1', 'attack2', 'wrenchSwing']);
    expect(r.dealt).toEqual({ attack1: 30, attack2: 36, wrenchSwing: 40 });
  });

  it('Gear Trip: A A, down + A trips (30 + 36 + 20)', () => {
    const r = play(K, [A, 0, A, inMove('attack2'), 0, DN | A], 40, 40);
    expect(r.played).toEqual(['attack1', 'attack2', 'gearTrip']);
    expect(r.dealt).toEqual({ attack1: 30, attack2: 36, gearTrip: 20 });
    expect(downed(r.t)).toBe(true);
  });

  it('Bolt Jab: A, up + A launches (30 + 30)', () => {
    const r = play(K, [A, 0, UP | A], 40, 30);
    expect(r.played).toEqual(['attack1', 'boltJab']);
    expect(r.dealt).toEqual({ attack1: 30, boltJab: 30 });
    expect(downed(r.t)).toBe(true);
  });

  it('cancels: attack1 into Wrench Toss only; attack2 into Wrench Toss and Steam Vent only', () => {
    const a1 = [A, hitOn('attack1')], a2 = [A, 0, A, hitOn('attack2')];
    expect(play(K, [...a1, ...DFJ]).played).toEqual(['attack1', 'wrenchToss']);
    expect(play(K, [...a1, ...DDJ]).played).toEqual(['attack1']); // Steam Vent is attack2's
    expect(play(K, [...a1, ...DFA]).played).toEqual(['attack1']); // Overclock
    expect(play(K, [...a2, ...DFJ]).played).toEqual(['attack1', 'attack2', 'wrenchToss']);
    expect(play(K, [...a2, ...DDJ]).played).toEqual(['attack1', 'attack2', 'steamVent']);
    expect(play(K, [...a2, ...DFA]).played).toEqual(['attack1', 'attack2']); // Overclock is not in `into`
    expect(play(K, [...a2, ...DDA]).played).toEqual(['attack1', 'attack2']); // nor Deploy Turret
    expect(play(K, [...a2, D, D | UP, D | UP | J]).played).toEqual(['attack1', 'attack2']); // nor EMP Burst
  });

  it('the finishers do not cancel', () => {
    const cases: [Step[], string][] = [
      [[A, 0, A, inMove('attack2'), 0, A, hitOn('attack3'), ...DFJ], 'attack3'],
      [[A, 0, A, inMove('attack2'), 0, R | A, hitOn('wrenchSwing'), ...DFJ], 'wrenchSwing'],
      [[A, 0, A, inMove('attack2'), 0, DN | A, hitOn('gearTrip'), ...DFJ], 'gearTrip'],
      [[A, 0, UP | A, hitOn('boltJab'), ...DFJ], 'boltJab'],
    ];
    for (const [steps, last] of cases) {
      const r = play(K, steps);
      expect(r.played, last).toContain(last);
      expect(r.played, last).not.toContain('wrenchToss');
    }
  });

  it('a cancel needs a connected hit: on a whiff the special does nothing and no MP is paid', () => {
    const r = play(K, [A, inMove('attack1'), 0, 0, ...DFJ], 400);
    expect(r.played).toEqual(['attack1']);
    expect(r.k.mp).toBe(MP_MAX);
  });

  it('cancel routes: Steam Vent payoff and the Wrench Toss pay MP and land their hits', () => {
    const vent = play(K, [A, 0, A, hitOn('attack2'), ...DDJ], 40, 30);
    expect(vent.dealt.steamVent).toBe(70);
    expect(vent.mpAt.steamVent).toBeLessThanOrEqual(MP_MAX - 79);
    expect(vent.dealt.attack1 + vent.dealt.attack2).toBeGreaterThanOrEqual(30 + 18); // cancelled from the second pulse
    const toss = play(K, [A, hitOn('attack1'), ...DFJ], 40, 60);
    expect(toss.dealt.attack1).toBe(30);
    expect(toss.mpAt.wrenchToss).toBeLessThanOrEqual(MP_MAX - 54);
  });

  it('juggle: Bolt Jab launches, the jump cancel chases, the jump attack lands (3 hits in order, inside the juggle cap)', () => {
    const r = chase(K, 'boltJab');
    expect(r.hits.map((h) => [h.source, h.damage])).toEqual([['attack1', 30], ['boltJab', 30], ['jumpAttack', 48]]);
    expect(r.t.juggle).toBeLessThanOrEqual(JUGGLE_MAX);
    expect(r.t.hp).toBe(5000 - 108);
  });
});

describe('Wren basic strings', () => {
  it('jump attack: a shot fired from the air while drifting backward, hitting a target far ahead (not a kick)', () => {
    const w = createWorld(stage, 3);
    const k = addFighter(w, char('wren'), 0, 0); k.x = 300; k.z = 100; k.facing = 1;
    const t = addFighter(w, dummy(), 1, 1); t.x = 560; t.z = 100; t.facing = -1;
    const tick = (input: number) => step(w, { 0: input });
    tick(J); for (let i = 0; i < 4; i++) tick(0); // in the air
    expect(k.y).toBeGreaterThan(0);
    const x0 = k.x;
    tick(A);
    expect(k.moveId).toBe('jumpAttack');
    let shot = false, hit = false;
    for (let i = 0; i < 30; i++) {
      tick(0);
      if (w.projectiles.some((p) => p.defKey === 'airShot')) shot = true;
      if (w.events.some((e) => e.type === 'hit' && e.attacker === 0 && e.source === 'airShot')) hit = true;
    }
    expect(shot).toBe(true);
    expect(k.x).toBeLessThan(x0); // drifted backward while shooting
    expect(hit).toBe(true);       // the arrow reached a target 260 px away
    expect(char('wren').moves.jumpAttack!.frames.some((f) => f.hitbox)).toBe(false); // no kick box
  });

  const W = 'wren';
  it('data: branches, the juggle starter and the bow-shot cancel windows as specced', () => {
    const d = char(W);
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'up', to: 'bowUpper' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'pointBlank' }, { dir: 'down', to: 'hookTrip' }]);
    expect(d.projectiles!.pointBlank!.hit).toMatchObject({ damage: 35, knockback: [5, 2] });
    const hit = (id: string) => d.moves[id]!.frames.find((f) => f.hitbox)!.hitbox!;
    expect(hit('hookTrip')).toMatchObject({ y: 0, h: 20, damage: 22, fall: 60 });
    expect(hit('bowUpper')).toMatchObject({ damage: 30, knockback: [3, 8], fall: 60 });
    expect(d.moves.bowUpper!.frames[2]!.ticks).toBe(3);
    expect(d.moves.bowUpper!.cancel).toEqual({ from: 1, into: [], jump: true });
    // A bow shot fired by a basic with a cancel window is linked to that move: its hit opens the cancel (wren-cancels.test.ts)
    expect(d.moves.attack1!.cancel).toEqual({ from: 1, into: ['volley'] });
    expect(d.moves.attack2!.cancel).toEqual({ from: 1, into: ['volley', 'snareArrow', 'retreatShot'] });
    for (const id of ['attack3', 'pointBlank', 'hookTrip']) expect(d.moves[id]!.cancel, id).toBeUndefined();
  });

  it('default A A A: snap, quick and power shot (25 + 30 + 45)', () => {
    const r = play(W, [A, 0, A, inMove('attack2'), 0, A], 80);
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ snapShot: 25, quickShot: 30, powerShot: 45 });
  });

  it('Point Blank: A A, forward + A fires the 35-damage arrow instead of the power shot (25 + 30 + 35)', () => {
    const r = play(W, [A, 0, A, inMove('attack2'), 0, R | A], 40);
    expect(r.played).toEqual(['attack1', 'attack2', 'pointBlank']);
    expect(r.dealt).toEqual({ snapShot: 25, quickShot: 30, pointBlank: 35 });
  });

  it('Point Blank is point blank: it does not reach a far target', () => {
    const r = play(W, [A, 0, A, inMove('attack2'), 0, R | A], 120);
    expect(r.dealt.pointBlank).toBeUndefined();
  });

  it('Hook Trip: A A, down + A trips with the bow hook (25 + 30 + 22)', () => {
    const r = play(W, [A, 0, A, inMove('attack2'), 0, DN | A], 40, 40);
    expect(r.played).toEqual(['attack1', 'attack2', 'hookTrip']);
    expect(r.dealt).toEqual({ snapShot: 25, quickShot: 30, hookTrip: 22 });
    expect(downed(r.t)).toBe(true);
  });

  it('Bow Upper: A, up + A launches (25 + 30)', () => {
    const r = play(W, [A, 0, UP | A], 40, 30);
    expect(r.played).toEqual(['attack1', 'bowUpper']);
    expect(r.dealt).toEqual({ snapShot: 25, bowUpper: 30 });
    expect(downed(r.t)).toBe(true);
  });

  it('the Bow Upper jump cancel works, and a special input during it does not cancel', () => {
    const r = play(W, [A, 0, UP | A, hitOn('bowUpper'), ...DFA], 40);
    expect(r.played).toEqual(['attack1', 'bowUpper']);
  });

  it('a branch needs its direction: A A with nothing held is the plain chain', () => {
    expect(play(W, [A, 0, A, inMove('attack2'), 0, A], 40).played).toEqual(['attack1', 'attack2', 'attack3']);
  });

  it('juggle: Bow Upper launches, the jump cancel chases, the jump attack lands (3 hits in order, inside the juggle cap)', () => {
    const r = chase(W, 'bowUpper');
    expect(r.hits.map((h) => [h.source, h.damage])).toEqual([['snapShot', 25], ['bowUpper', 30], ['airShot', 40]]);
    expect(r.t.juggle).toBeLessThanOrEqual(JUGGLE_MAX);
    expect(r.t.hp).toBe(5000 - 95);
  });
});
