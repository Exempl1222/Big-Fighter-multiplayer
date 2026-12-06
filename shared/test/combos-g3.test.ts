import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, JUGGLE_MAX, MP_MAX, addFighter, createWorld, hasStatus, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type World,
} from '../src';
import { testChar } from './fixtures';

/** Combo routes for Brakka, Sable and Echo (docs/specs/combos-roster.md, group 3): the Kael template, see kael.test.ts. */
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

const D = Button.Defend, A = Button.Attack, J = Button.Jump, R = Button.Right, UP = Button.Up, DN = Button.Down;
const dummy = () => testChar({ stats: { hp: 5000 } });
// special commands facing right: D>A, D^A, DvA, D>J
const DFA = [D, D | R, D | R | A], DUA = [D, D | UP, D | UP | A], DDA = [D, D | DN, D | DN | A], DFJ = [D, D | R, D | R | J];

type Step = number | ((k: Fighter, t: Fighter) => boolean);
type Run = { w: World; k: Fighter; t: Fighter; played: string[]; dealt: Record<string, number> };
/** Play `steps` as fighter `name` (id 0, x 300) against a dummy `dx` ahead, then `after` idle ticks; records moves played and damage per source. */
function play(name: string, steps: Step[], dx = 40, after = 70, setup?: (k: Fighter, t: Fighter) => void): Run {
  const w = createWorld(stage, 3);
  const k = addFighter(w, char(name), 0, 0);
  k.x = 300; k.z = 100; k.facing = 1;
  const t = addFighter(w, dummy(), 1, 1);
  t.x = k.x + dx; t.z = k.z; t.facing = -1;
  setup?.(k, t);
  const r: Run = { w, k, t, played: [], dealt: {} };
  const tick = (input: number) => {
    step(w, { 0: input });
    if (k.moveId && !r.played.includes(k.moveId)) r.played.push(k.moveId);
    for (const e of w.events) if (e.type === 'hit' && e.attacker === 0) r.dealt[e.source ?? '?'] = (r.dealt[e.source ?? '?'] ?? 0) + e.damage;
  };
  for (const s of steps) {
    if (typeof s === 'number') tick(s);
    else for (let i = 0; i < 80 && !s(k, t); i++) tick(0);
  }
  for (let i = 0; i < after; i++) tick(0);
  return r;
}
const inMove = (id: string) => (k: Fighter) => k.moveId === id;
/** the move has connected and its hit-stop is over: the cancel window is open */
const hitOn = (id: string) => (k: Fighter) => k.moveId === id && k.hitTargets.length > 0 && k.hitstop === 0;
const downed = (t: Fighter) => ['fall', 'lying', 'getUp'].includes(t.state);
const AAA: Step[] = [A, 0, A, inMove('attack2'), 0, A];
const AA_FWD: Step[] = [A, 0, A, inMove('attack2'), 0, R | A];
const AA_DOWN: Step[] = [A, 0, A, inMove('attack2'), 0, DN | A];
const A_UP: Step[] = [A, 0, UP | A];
const a1 = [A, hitOn('attack1')], a2 = [A, 0, A, hitOn('attack2')];

describe('Brakka basic strings: grab payoff, armored charge, stun setup, trip', () => {
  it('data: cancel only attack2 into Avalanche Grab; branches up / forward / down; no jump cancel (no juggle)', () => {
    const d = char('brakka');
    expect(d.moves.attack1!.cancel).toBeUndefined(); // his basics stay honest
    expect(d.moves.attack2!.cancel).toEqual({ from: 1, into: ['avalancheGrab'] });
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'up', to: 'headbutt' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'shoulderCharge' }, { dir: 'down', to: 'stomp' }]);
    for (const id of ['attack3', 'shoulderCharge', 'headbutt', 'stomp']) expect(d.moves[id]!.cancel, id).toBeUndefined();
    const armored = d.moves.shoulderCharge!.frames.filter((f) => f.armor);
    expect(armored.reduce((s, f) => s + f.ticks, 0)).toBe(12); // a 12-tick armored advance
    expect(d.moves.headbutt!.frames.find((f) => f.hitbox)!.hitbox!.status).toEqual({ kind: 'stun', ticks: 20 });
    expect(d.moves.stomp!.frames.find((f) => f.hitbox)!.hitbox).toMatchObject({ y: 0, h: 20, fall: 60 });
  });

  it('default route A A A: 30 + 36 + 54 = 120', () => {
    const r = play('brakka', AAA);
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ attack1: 30, attack2: 36, attack3: 54 });
  });

  it('Shoulder Charge route: A A, forward + A closes space with an armored advance (30 + 36 + 40)', () => {
    const r = play('brakka', AA_FWD, 40, 40);
    expect(r.played).toEqual(['attack1', 'attack2', 'shoulderCharge']);
    expect(r.dealt).toEqual({ attack1: 30, attack2: 36, shoulderCharge: 40 });
    expect(r.k.x).toBeGreaterThan(300); expect(r.t.x).toBeGreaterThan(350); // Brakka advanced, the foe was pushed
  });

  it('Shoulder Charge is armored: a hit during the advance does not stagger him', () => {
    const w = createWorld(stage, 3);
    const b = addFighter(w, char('brakka'), 0, 0);
    b.x = 300; b.z = 100; b.facing = 1;
    const foe = addFighter(w, char('kael'), 1, 1);
    foe.x = 480; foe.z = 100; foe.facing = -1;
    step(w, { 0: A }); step(w, { 0: 0 }); step(w, { 0: A }); // attack2 so the branch is open (no target: it whiffs, the branch still fires)
    for (let i = 0; i < 20 && b.moveId !== 'attack2'; i++) step(w, { 0: 0 });
    step(w, { 0: R | A });
    for (let i = 0; i < 20 && b.moveId !== 'shoulderCharge'; i++) step(w, { 0: 0 });
    expect(b.moveId).toBe('shoulderCharge');
    foe.x = b.x + 40; // a hit lands during the armored frames
    b.hp = 600;
    for (let i = 0; i < 4; i++) step(w, { 0: 0, 1: i === 0 ? A : 0 });
    for (let i = 0; i < 4 && b.moveId === 'shoulderCharge' && b.hp === 600; i++) step(w, { 0: 0 });
    expect(['move']).toContain(b.state);
  });

  it('Headbutt route: A, up + A skips the kick and stuns (30 + 25), the setup for the grab', () => {
    const r = play('brakka', A_UP, 40, 25);
    expect(r.played).toEqual(['attack1', 'headbutt']);
    expect(r.dealt).toEqual({ attack1: 30, headbutt: 25 });
    expect(hasStatus(r.t, 'stun')).toBe(true);
  });

  it('Stomp route: A A, down + A trips (30 + 36 + 30)', () => {
    const r = play('brakka', AA_DOWN, 40, 20);
    expect(r.played).toEqual(['attack1', 'attack2', 'stomp']);
    expect(r.dealt).toEqual({ attack1: 30, attack2: 36, stomp: 30 });
    expect(downed(r.t)).toBe(true);
  });

  it('cancel: attack2 into Avalanche Grab (the payoff, 90 MP) throws the foe: 30 + 36 + 78', () => {
    const r = play('brakka', [...a2, ...DFJ], 40, 30);
    expect(r.played).toEqual(['attack1', 'attack2', 'avalancheGrab', 'avalancheThrow']);
    expect(r.t.hp).toBe(5000 - (30 + 36 + 78));
    expect(downed(r.t)).toBe(true);
    // the 90 MP is a real gate: with 50 the cancel fails safe and the string carries on
    expect(play('brakka', [...a2, ...DFJ], 40, 70, (k) => { k.mp = 50; }).played).not.toContain('avalancheGrab');
    expect(play('brakka', [...a2, ...DFJ], 40, 70, (k) => { k.mp = 90; }).played).toContain('avalancheGrab');
  });

  it('the grab is the whole juggle replacement: the throw knocks down and quakes the landing spot', () => {
    const w = createWorld(stage, 3);
    const b = addFighter(w, char('brakka'), 0, 0);
    b.x = 300; b.z = 100; b.facing = 1;
    const t = addFighter(w, dummy(), 1, 1);
    t.x = 340; t.z = 100; t.facing = -1;
    let quake = false;
    const tick = (i: number) => { step(w, { 0: i }); if (w.events.some((e) => e.type === 'quake' && e.id === 0)) quake = true; };
    tick(A); tick(0); tick(A);
    for (let i = 0; i < 40 && !hitOn('attack2')(b); i++) tick(0);
    for (const f of DFJ) tick(f);
    for (let i = 0; i < 80 && !quake; i++) tick(0);
    expect(quake).toBe(true);
    expect(t.juggle).toBeLessThanOrEqual(JUGGLE_MAX);
    expect(t.state === 'lying' || t.state === 'fall').toBe(true); // thrown down, no air chase for Brakka
  });

  it('allowed vs disallowed cancels', () => {
    // attack1 does not cancel at all (an Attack-ending input is just the next chain press)
    expect(play('brakka', [...a1, ...DFJ]).played).toEqual(['attack1']);
    const specials = ['boulderToss', 'seismicUppercut', 'groundSlam', 'avalancheGrab', 'faultLine', 'stoneSkin'];
    for (const input of [DFA, DUA, DDA]) for (const [steps, label] of [[a1, 'attack1'], [a2, 'attack2']] as const) {
      const played = play('brakka', [...steps, ...input]).played;
      expect(played.filter((m) => specials.includes(m)), label).toEqual([]);
    }
    // attack2 cancels only into the grab: D>J is the one that works, the Attack-ending specials are refused
    expect(play('brakka', [...a2, ...DFJ]).played).toContain('avalancheGrab');
    // the finishers never cancel
    const cases: [Step[], string][] = [
      [[...AAA, hitOn('attack3'), ...DFJ], 'attack3'],
      [[...AA_FWD, hitOn('shoulderCharge'), ...DFJ], 'shoulderCharge'],
      [[...A_UP, hitOn('headbutt'), ...DFJ], 'headbutt'],
      [[...AA_DOWN, hitOn('stomp'), ...DFJ], 'stomp'],
    ];
    for (const [steps, last] of cases) {
      const r = play('brakka', steps);
      expect(r.played, last).toContain(last);
      expect(r.played, last).not.toContain('avalancheGrab');
    }
  });

  it('a cancel needs a connected hit: on a whiff the grab input does nothing', () => {
    const r = play('brakka', [A, 0, A, inMove('attack2'), 0, 0, ...DFJ], 400);
    expect(r.played).toEqual(['attack1', 'attack2']);
    expect(r.k.mp).toBe(MP_MAX);
  });
});

describe('Sable basic strings: Lunge, Rising Slash, Ankle Cut, payoff cancel into Iaido', () => {
  it('data: cancels, branches, jump cancel only on the launcher', () => {
    const d = char('sable');
    expect(d.moves.attack1!.cancel).toEqual({ from: 1, into: ['crescentSlash'] });
    expect(d.moves.attack2!.cancel).toEqual({ from: 1, into: ['crescentSlash', 'risingEdge', 'iaido'] });
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'up', to: 'risingSlash' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'lungeThrust' }, { dir: 'down', to: 'ankleCut' }]);
    expect(d.moves.risingSlash!.cancel).toEqual({ from: 1, into: [], jump: true });
    for (const id of ['attack3', 'lungeThrust', 'ankleCut']) expect(d.moves[id]!.cancel, id).toBeUndefined();
    const hit = (id: string) => d.moves[id]!.frames.find((f) => f.hitbox)!.hitbox!;
    expect(hit('lungeThrust')).toMatchObject({ damage: 35, knockback: [5, 1] });
    expect(d.moves.lungeThrust!.frames.at(-1)!.ticks).toBe(4); // 4-tick recovery
    expect(hit('lungeThrust').x + hit('lungeThrust').w).toBeGreaterThan(hit('lungeThrust').x + 90); // long reach
    expect(hit('risingSlash')).toMatchObject({ damage: 40, knockback: [3, 8], fall: 60 });
    expect(d.moves.risingSlash!.frames.at(-1)!.ticks).toBe(3); // 3-tick recovery
    expect(hit('ankleCut')).toMatchObject({ y: 0, h: 20, damage: 28, fall: 60 });
  });

  it('default route A A A: 25 + 30 + 45 = 100', () => {
    const r = play('sable', AAA);
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, attack3: 45 });
  });

  it('Lunge route (pusher): A A, forward + A, 25 + 30 + 35', () => {
    const r = play('sable', AA_FWD, 40, 30);
    expect(r.played).toEqual(['attack1', 'attack2', 'lungeThrust']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, lungeThrust: 35 });
    expect(r.t.x).toBeGreaterThan(355); // pushed out
  });

  it('Rising Slash route (launcher): A, up + A, 25 + 40, knocks down', () => {
    const r = play('sable', A_UP, 40, 30);
    expect(r.played).toEqual(['attack1', 'risingSlash']);
    expect(r.dealt).toEqual({ attack1: 25, risingSlash: 40 });
    expect(downed(r.t)).toBe(true);
  });

  it('Ankle Cut route (trip): A A, down + A, 25 + 30 + 28, knocks down', () => {
    const r = play('sable', AA_DOWN, 40, 20);
    expect(r.played).toEqual(['attack1', 'attack2', 'ankleCut']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, ankleCut: 28 });
    expect(downed(r.t)).toBe(true);
  });

  it('cancels: attack1 into Crescent Slash only; attack2 into Crescent Slash, Rising Edge and Iaido', () => {
    expect(play('sable', [...a1, ...DFA]).played).toEqual(['attack1', 'crescentSlash']);
    expect(play('sable', [...a1, ...DUA]).played).toEqual(['attack1']); // Rising Edge is not in attack1's list
    expect(play('sable', [...a1, ...DFJ]).played).toEqual(['attack1']); // nor is Iaido
    expect(play('sable', [...a2, ...DFA]).played).toEqual(['attack1', 'attack2', 'crescentSlash']);
    expect(play('sable', [...a2, ...DUA]).played).toEqual(['attack1', 'attack2', 'risingEdge']);
    expect(play('sable', [...a2, ...DFJ]).played).toEqual(['attack1', 'attack2', 'iaido']);
    expect(play('sable', [...a2, ...DDA]).played).toEqual(['attack1', 'attack2']); // Riposte (DvA) is not a cancel
  });

  it('payoff: attack2 into Iaido (150 MP) lands the cut: 25 + 30 + 65 = 120 uncharged', () => {
    const r = play('sable', [...a2, ...DFJ], 40, 50);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, iaido: 65 });
    expect(downed(r.t)).toBe(true);
    // 150 MP is a real gate: with 100 the cancel fails safe
    expect(play('sable', [...a2, ...DFJ], 40, 50, (k) => { k.mp = 100; }).played).not.toContain('iaido');
  });

  it('the finishers do not cancel', () => {
    const cases: [Step[], string][] = [
      [[...AAA, hitOn('attack3'), ...DFA], 'attack3'],
      [[...AA_FWD, hitOn('lungeThrust'), ...DFA], 'lungeThrust'],
      [[...A_UP, hitOn('risingSlash'), ...DFA], 'risingSlash'],
      [[...AA_DOWN, hitOn('ankleCut'), ...DFA], 'ankleCut'],
    ];
    for (const [steps, last] of cases) {
      const r = play('sable', steps);
      expect(r.played, last).toContain(last);
      expect(r.played, last).not.toContain('crescentSlash');
    }
  });

  it('a cancel needs a connected hit: on a whiff nothing happens', () => {
    const r = play('sable', [A, inMove('attack1'), 0, 0, ...DFJ], 400);
    expect(r.played).toEqual(['attack1']);
    expect(r.k.mp).toBe(MP_MAX);
  });

  it('juggle role: Rising Slash launches, a jump cancel leaves the move at once, the jump attack connects', () => {
    const w = createWorld(stage, 3);
    const k = addFighter(w, char('sable'), 0, 0);
    k.x = 300; k.z = 100; k.facing = 1;
    const t = addFighter(w, dummy(), 1, 1);
    t.x = 340; t.z = 100; t.facing = -1;
    step(w, { 0: A }); step(w, { 0: 0 }); step(w, { 0: UP | A });
    for (let i = 0; i < 40 && !(k.moveId === 'risingSlash' && k.hitTargets.length > 0); i++) step(w, { 0: 0 });
    expect(k.moveId).toBe('risingSlash');
    step(w, { 0: J }); // jump cancel, latched through hit-stop
    expect(k.state).toBe('jump'); expect(k.moveId).toBeNull(); expect(k.vy).toBeGreaterThan(0);
    expect(t.state).toBe('fall');
    let hit = false;
    for (let i = 0; i < 40 && !hit; i++) { step(w, { 0: i % 2 === 0 ? A | R : R }); hit = w.events.some((e) => e.type === 'hit' && e.attacker === 0 && e.source === 'jumpAttack'); }
    expect(hit).toBe(true);
    expect(t.juggle).toBeLessThanOrEqual(JUGGLE_MAX);
    expect(t.hp).toBe(5000 - (25 + 40 + 40));
  });

  it('juggle role: the Rising Edge special (cancelled from attack2) launches and a jump attack follows', () => {
    const w = createWorld(stage, 3);
    const k = addFighter(w, char('sable'), 0, 0);
    k.x = 300; k.z = 100; k.facing = 1;
    const t = addFighter(w, dummy(), 1, 1);
    t.x = 340; t.z = 100; t.facing = -1;
    const hits: string[] = [];
    const tick = (i: number) => { step(w, { 0: i }); for (const e of w.events) if (e.type === 'hit' && e.attacker === 0) hits.push(e.source ?? '?'); };
    tick(A); tick(0); tick(A);
    for (let i = 0; i < 40 && !hitOn('attack2')(k); i++) tick(0);
    for (const f of DUA) tick(f);
    for (let i = 0; i < 40 && !(t.state === 'fall' && k.moveId === null); i++) tick(0);
    tick(J | R);
    for (let i = 0; i < 40 && !hits.includes('jumpAttack') && !(k.y <= 0 && k.state !== 'jump' && i > 5); i++) tick(i % 2 === 0 ? A | R : R);
    expect(hits).toEqual(['attack1', 'attack2', 'risingEdge', 'jumpAttack']);
    expect(t.juggle).toBeLessThanOrEqual(JUGGLE_MAX);
  });
});

describe('Echo basic strings: Glitch Jab, Static Sweep, Skip, payoff cancel into Playback', () => {
  const echoHit = { kind: 'hit' as const, name: 'crescentSlash', element: 'steel', hit: { damage: 55, knockback: [6, 4] as [number, number], hitstun: 14, fall: 60 } };

  it('data: cancels, branches, jump cancel only on the launcher', () => {
    const d = char('echo');
    expect(d.moves.attack1!.cancel).toEqual({ from: 2, into: ['sample'] });
    expect(d.moves.attack2!.cancel).toEqual({ from: 1, into: ['sample', 'playback', 'bassDrop'] });
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'up', to: 'skip' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'glitchJab' }, { dir: 'down', to: 'staticSweep' }]);
    expect(d.moves.skip!.cancel).toEqual({ from: 1, into: [], jump: true });
    for (const id of ['attack3', 'glitchJab', 'staticSweep']) expect(d.moves[id]!.cancel, id).toBeUndefined();
    const hit = (id: string) => d.moves[id]!.frames.find((f) => f.hitbox)!.hitbox!;
    expect(hit('glitchJab')).toMatchObject({ damage: 30, knockback: [4, 1] });
    expect(hit('staticSweep')).toMatchObject({ y: 0, h: 20, damage: 22, fall: 60 });
    expect(hit('skip')).toMatchObject({ knockback: [3, 8], fall: 60 });
  });

  it('default route A A A: 25 + 15 + 15 + 45 = 100', () => {
    const r = play('echo', AAA);
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, attack3: 45 });
  });

  it('Glitch Jab route (pusher): A A, forward + A, 25 + 30 + 30', () => {
    const r = play('echo', AA_FWD, 40, 30);
    expect(r.played).toEqual(['attack1', 'attack2', 'glitchJab']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, glitchJab: 30 });
  });

  it('Static Sweep route (trip): A A, down + A, 25 + 30 + 22, knocks down', () => {
    const r = play('echo', AA_DOWN, 40, 20);
    expect(r.played).toEqual(['attack1', 'attack2', 'staticSweep']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, staticSweep: 22 });
    expect(downed(r.t)).toBe(true);
  });

  it('Skip route (launcher): A, up + A, 25 + 35, knocks down', () => {
    const r = play('echo', A_UP, 40, 30);
    expect(r.played).toEqual(['attack1', 'skip']);
    expect(r.dealt).toEqual({ attack1: 25, skip: 35 });
    expect(downed(r.t)).toBe(true);
  });

  it('cancels: attack1 into Sample only; attack2 into Sample, Playback and Bass Drop', () => {
    const a1e = [A, 0, 0, hitOn('attack1')];
    expect(play('echo', [...a1e, ...DFJ]).played).toEqual(['attack1', 'sample']);
    expect(play('echo', [...a1e, ...DFA]).played).toEqual(['attack1']); // Playback is not in attack1's list
    expect(play('echo', [...a1e, ...DDA]).played).toEqual(['attack1']);
    expect(play('echo', [...a2, ...DFJ]).played).toEqual(['attack1', 'attack2', 'sample']);
    expect(play('echo', [...a2, ...DFA]).played).toEqual(['attack1', 'attack2', 'playback']);
    expect(play('echo', [...a2, ...DDA]).played).toEqual(['attack1', 'attack2', 'bassDrop']);
    expect(play('echo', [...a2, ...DUA]).played).toEqual(['attack1', 'attack2']); // Echo Clone is not a cancel
  });

  it('payoff with a stored copy: Playback replays it as the ender (25 + 30 + the copied hit)', () => {
    const r = play('echo', [...a2, ...DFA], 40, 30, (k) => { k.sample = echoHit; });
    expect(r.played).toEqual(['attack1', 'attack2', 'playback']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, playback: 55 });
    expect(r.k.sample).not.toBeNull(); // a copy stays after Playback
    expect(r.w.projectiles.filter((p) => p.ownerId === 0)).toHaveLength(0); // a strike, not the fallback bolt
  });

  it('empty-sample fallback: Playback with nothing stored fires the Feedback bolt (40 dmg + stun), not nothing', () => {
    const r = play('echo', [...a2, ...DFA], 40, 20, (k) => { expect(k.sample).toBeNull(); });
    expect(r.played).toEqual(['attack1', 'attack2', 'playback']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, feedback: 40 });
    expect(r.t.hp).toBe(5000 - 95);
    expect(hasStatus(r.t, 'stun')).toBe(true);
    expect(r.k.sample).toBeNull();
    expect(play('echo', [...a2, ...DFA], 40, 20, (k) => { k.mp = 20; }).played).not.toContain('playback'); // 70 MP gate
  });

  it('the finishers do not cancel', () => {
    const cases: [Step[], string][] = [
      [[...AAA, hitOn('attack3'), ...DFJ], 'attack3'],
      [[...AA_FWD, hitOn('glitchJab'), ...DFJ], 'glitchJab'],
      [[...A_UP, hitOn('skip'), ...DFJ], 'skip'],
      [[...AA_DOWN, hitOn('staticSweep'), ...DFJ], 'staticSweep'],
    ];
    for (const [steps, last] of cases) {
      const r = play('echo', steps);
      expect(r.played, last).toContain(last);
      expect(r.played, last).not.toContain('sample');
    }
  });

  it('a cancel needs a connected hit: on a whiff nothing happens', () => {
    const r = play('echo', [A, inMove('attack1'), 0, 0, 0, ...DFJ], 400);
    expect(r.played).toEqual(['attack1']);
    expect(r.k.mp).toBe(MP_MAX);
  });

  it('juggle role: Skip launches, a jump cancel leaves the move at once, the jump attack connects', () => {
    const w = createWorld(stage, 3);
    const k = addFighter(w, char('echo'), 0, 0);
    k.x = 300; k.z = 100; k.facing = 1;
    const t = addFighter(w, dummy(), 1, 1);
    t.x = 340; t.z = 100; t.facing = -1;
    step(w, { 0: A }); step(w, { 0: 0 }); step(w, { 0: UP | A });
    for (let i = 0; i < 40 && !(k.moveId === 'skip' && k.hitTargets.length > 0); i++) step(w, { 0: 0 });
    expect(k.moveId).toBe('skip');
    step(w, { 0: J });
    expect(k.state).toBe('jump'); expect(k.moveId).toBeNull(); expect(k.vy).toBeGreaterThan(0);
    expect(t.state).toBe('fall');
    let hit = false;
    for (let i = 0; i < 40 && !hit; i++) { step(w, { 0: i % 2 === 0 ? A | R : R }); hit = w.events.some((e) => e.type === 'hit' && e.attacker === 0 && e.source === 'jumpAttack'); }
    expect(hit).toBe(true);
    expect(t.juggle).toBeLessThanOrEqual(JUGGLE_MAX);
    expect(t.hp).toBe(5000 - (25 + 35 + 40));
  });
});
