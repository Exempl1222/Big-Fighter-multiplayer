import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, JUGGLE_MAX, MP_MAX, FREEZE_SHATTER_BONUS, addFighter, createWorld, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type World,
} from '../src';
import { testChar } from './fixtures';

/**
 * Basic strings of Tide, Morrow and Vesh (docs/specs/combos-roster.md): every branch route is reachable, every allowed cancel
 * works, a disallowed one does not, and each fighter's payoff route lands in order. Same approach as kael.test.ts.
 */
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
const DFA = [D, D | R, D | R | A], DUA = [D, D | UP, D | UP | A], DDA = [D, D | DN, D | DN | A];
const DFJ = [D, D | R, D | R | J], DDJ = [D, D | DN, D | DN | J], DUJ = [D, D | UP, D | UP | J];

type Step = number | ((k: Fighter, t: Fighter) => boolean);
type Run = { w: World; k: Fighter; t: Fighter; played: string[]; dealt: Record<string, number>; hits: { source: string; damage: number; juggle: number; y: number }[] };
/** Play `name`'s steps against a 5000-HP dummy `dx` px ahead (then `after` idle ticks); records moves played and hits dealt, in order. */
function play(name: string, steps: Step[], dx = 40, after = 70): Run {
  const w = createWorld(stage, 3);
  const k = addFighter(w, char(name), 0, 0);
  k.x = 300; k.z = 100; k.facing = 1;
  const t = addFighter(w, testChar({ stats: { hp: 5000 } }), 1, 1);
  t.x = k.x + dx; t.z = k.z; t.facing = -1;
  const r: Run = { w, k, t, played: [], dealt: {}, hits: [] };
  const tick = (input: number) => {
    step(w, { 0: input });
    if (k.moveId && !r.played.includes(k.moveId)) r.played.push(k.moveId);
    for (const e of w.events) {
      if (e.type !== 'hit' || e.attacker !== 0) continue;
      const src = e.source ?? '?';
      r.dealt[src] = (r.dealt[src] ?? 0) + e.damage;
      r.hits.push({ source: src, damage: e.damage, juggle: t.juggle, y: t.y });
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
const downed = (t: Fighter) => ['fall', 'lying'].includes(t.state);
const a1 = (id = 'attack1') => [A, hitOn(id)];
const a2 = [A, 0, A, hitOn('attack2')];
/** A, A, then the third press with `dir` held (the branch) */
const third = (dir: number) => [A, 0, A, inMove('attack2'), 0, dir | A];

describe('Tide strings: Spout, Tide Push, Splash Sweep, cancels, freeze then shatter', () => {
  it('data: cancel windows, branches, jump cancel', () => {
    const d = char('tide');
    expect(d.moves.attack1!.cancel).toEqual({ from: 1, into: ['undertow'] });
    expect(d.moves.attack2!.cancel).toEqual({ from: 1, into: ['undertow', 'iceWall', 'icePillars'] });
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'up', to: 'spout' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'tidePush' }, { dir: 'down', to: 'splashSweep' }]);
    expect(d.moves.spout!.cancel).toEqual({ from: 1, into: [], jump: true });
    for (const id of ['attack3', 'tidePush', 'splashSweep']) expect(d.moves[id]!.cancel, id).toBeUndefined();
  });

  it('default A A A (25 + 30 + 45, the push launches)', () => {
    const r = play('tide', third(0));
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, attack3: 45 });
  });

  it('Tide Push: A A, forward + A, 30 damage, slows, pushes out', () => {
    const r = play('tide', third(R), 40, 40);
    expect(r.played).toEqual(['attack1', 'attack2', 'tidePush']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, tidePush: 30 });
    expect(r.t.statuses.some((s) => s.kind === 'slow')).toBe(true);
    expect(r.t.x).toBeGreaterThan(340);
  });

  it('Splash Sweep: A A, down + A, low 22 damage, slows and trips', () => {
    const r = play('tide', third(DN), 40, 20);
    expect(r.played).toEqual(['attack1', 'attack2', 'splashSweep']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, splashSweep: 22 });
    expect(downed(r.t)).toBe(true);
  });

  it('Spout: A, up + A launches (25 + 30)', () => {
    const r = play('tide', [A, 0, UP | A], 40, 30);
    expect(r.played).toEqual(['attack1', 'spout']);
    expect(r.dealt).toEqual({ attack1: 25, spout: 30 });
    expect(downed(r.t)).toBe(true);
  });

  it('cancels: attack1 into Undertow only; attack2 into Undertow, Ice Wall, Ice Pillars', () => {
    expect(play('tide', [...a1(), ...DFA]).played).toEqual(['attack1', 'undertow']);
    expect(play('tide', [...a1(), ...DDA]).played).toEqual(['attack1']); // Ice Pillars is not in attack1's list
    expect(play('tide', [...a1(), ...DDJ]).played).toEqual(['attack1']); // nor Ice Wall
    expect(play('tide', [...a2, ...DFA]).played).toEqual(['attack1', 'attack2', 'undertow']);
    expect(play('tide', [...a2, ...DDJ]).played).toEqual(['attack1', 'attack2', 'iceWall']);
    expect(play('tide', [...a2, ...DDA]).played).toEqual(['attack1', 'attack2', 'icePillars']);
    expect(play('tide', [...a2, ...DFJ]).played).toEqual(['attack1', 'attack2']); // Tidal Wave: not allowed
    expect(play('tide', [...a2, ...DUA]).played).toEqual(['attack1', 'attack2']); // Geyser: not allowed
  });

  it('the finishers do not cancel (Spout, Tide Push, Splash Sweep, the push)', () => {
    const cases: [Step[], string][] = [
      [[A, 0, UP | A, hitOn('spout'), ...DFA], 'spout'],
      [[A, 0, A, inMove('attack2'), 0, R | A, hitOn('tidePush'), ...DFA], 'tidePush'],
      [[A, 0, A, inMove('attack2'), 0, DN | A, hitOn('splashSweep'), ...DFA], 'splashSweep'],
      [[...third(0).slice(0, 5), A, hitOn('attack3'), ...DFA], 'attack3'],
    ];
    for (const [steps, last] of cases) {
      const r = play('tide', steps);
      expect(r.played, last).toContain(last);
      expect(r.played, last).not.toContain('undertow');
    }
  });

  it('a cancel needs a connected hit: on a whiff the special input does nothing', () => {
    const r = play('tide', [A, inMove('attack1'), 0, 0, ...DFA], 400);
    expect(r.played).toEqual(['attack1']);
    expect(r.k.mp).toBe(MP_MAX);
  });

  it('freeze then shatter: A A, Ice Pillars cancel freezes, the next basic shatters it (+30, knockdown)', () => {
    const r = play('tide', [...a2, ...DDA, (_k, t) => t.statuses.some((s) => s.kind === 'freeze'), (k) => k.moveId === null, A], 60, 40);
    expect(r.played).toEqual(['attack1', 'attack2', 'icePillars']); // (the shattering attack1 is a repeat)
    expect(r.k.mp).toBeLessThan(MP_MAX);
    // order: the two basics, the freezing pillar, then the shattering basic: attack1 (25) + the shatter bonus
    expect(r.hits.map((h) => h.source)).toEqual(['attack1', 'attack2', 'icePillar', 'attack1']);
    expect(r.hits[2]!.damage).toBe(30);
    expect(r.hits[3]!.damage).toBe(25 + FREEZE_SHATTER_BONUS);
    expect(r.t.statuses.some((s) => s.kind === 'freeze')).toBe(false);
    expect(downed(r.t)).toBe(true);
  });

  it('jump cancel: Jump right after Spout connects leaves the move for a jump', () => {
    const r = play('tide', [A, 0, UP | A, hitOn('spout'), J], 40, 0);
    expect(r.k.state).toBe('jump');
    expect(r.k.moveId).toBeNull();
    expect(r.k.vy).toBeGreaterThan(0);
    expect(downed(r.t)).toBe(true);
  });
});

describe('Morrow strings: Staff Lift, Arc Bolt, Rune Trip, cancels, launch then orbs', () => {
  it('data: cancel windows, branches, jump cancel', () => {
    const d = char('morrow');
    expect(d.moves.attack1!.cancel).toEqual({ from: 1, into: ['seekerOrbs'] });
    expect(d.moves.attack2!.cancel).toEqual({ from: 1, into: ['seekerOrbs', 'forceWave', 'glyphTrap'] });
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'up', to: 'staffLift' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'arcBolt' }, { dir: 'down', to: 'runeTrip' }]);
    expect(d.moves.staffLift!.cancel).toEqual({ from: 1, into: [], jump: true });
    expect(d.moves.staffLift!.frames[2]!.ticks).toBe(3); // the 3-tick recovery
    for (const id of ['attack3', 'arcBolt', 'runeTrip']) expect(d.moves[id]!.cancel, id).toBeUndefined();
  });

  it('default A A A (25 + 30 + 45)', () => {
    const r = play('morrow', third(0));
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, attack3: 45 });
  });

  it('Arc Bolt: A A, forward + A fires a small straight bolt (25 + 30 + 18)', () => {
    const r = play('morrow', third(R));
    expect(r.played).toEqual(['attack1', 'attack2', 'arcBolt']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, arcBolt: 18 });
  });

  it('Rune Trip: A A, down + A is a low trip (25 + 30 + 22)', () => {
    const r = play('morrow', third(DN), 40, 20);
    expect(r.played).toEqual(['attack1', 'attack2', 'runeTrip']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, runeTrip: 22 });
    expect(downed(r.t)).toBe(true);
  });

  it('Staff Lift: A, up + A launches (25 + 30)', () => {
    const r = play('morrow', [A, 0, UP | A], 40, 30);
    expect(r.played).toEqual(['attack1', 'staffLift']);
    expect(r.dealt).toEqual({ attack1: 25, staffLift: 30 });
    expect(downed(r.t)).toBe(true);
  });

  it('cancels: attack1 into Seeker Orbs only; attack2 into Seeker Orbs, Force Wave, Glyph Trap', () => {
    expect(play('morrow', [...a1(), ...DFA]).played).toEqual(['attack1', 'seekerOrbs']);
    expect(play('morrow', [...a1(), ...DFJ]).played).toEqual(['attack1']); // Force Wave: not from attack1
    expect(play('morrow', [...a1(), ...DDJ]).played).toEqual(['attack1']); // Glyph Trap: not from attack1
    expect(play('morrow', [...a2, ...DFA]).played).toEqual(['attack1', 'attack2', 'seekerOrbs']);
    expect(play('morrow', [...a2, ...DFJ]).played).toEqual(['attack1', 'attack2', 'forceWave']);
    expect(play('morrow', [...a2, ...DDJ]).played).toEqual(['attack1', 'attack2', 'glyphTrap']);
    expect(play('morrow', [...a2, ...DUA]).played).toEqual(['attack1', 'attack2']); // Starfall: not allowed
    expect(play('morrow', [...a2, ...DDA]).played).toEqual(['attack1', 'attack2']); // Arcane Nova: not allowed
    expect(play('morrow', [...a2, ...DUJ]).played).toEqual(['attack1', 'attack2']); // Ward: not allowed
  });

  it('the finishers do not cancel', () => {
    const cases: [Step[], string][] = [
      [[A, 0, UP | A, hitOn('staffLift'), ...DFA], 'staffLift'],
      [[A, 0, A, inMove('attack2'), 0, DN | A, hitOn('runeTrip'), ...DFA], 'runeTrip'],
      [[...third(0).slice(0, 5), A, hitOn('attack3'), ...DFA], 'attack3'],
    ];
    for (const [steps, last] of cases) {
      const r = play('morrow', steps);
      expect(r.played, last).toContain(last);
      expect(r.played, last).not.toContain('seekerOrbs');
    }
  });

  it('a cancel needs a connected hit: on a whiff the special input does nothing', () => {
    const r = play('morrow', [A, inMove('attack1'), 0, 0, ...DFA], 400);
    expect(r.played).toEqual(['attack1']);
    expect(r.k.mp).toBe(MP_MAX);
  });

  it('juggle route: Staff Lift launches, then Seeker Orbs hit the airborne target (3 hits in the cap, not a kill)', () => {
    const r = play('morrow', [A, 0, UP | A, (k) => k.moveId === null, ...DFA], 40, 80);
    expect(r.played).toEqual(['attack1', 'staffLift', 'seekerOrbs']);
    expect(r.hits.map((h) => [h.source, h.damage])).toEqual([['attack1', 25], ['staffLift', 30], ['orb', 28], ['orb', 28]]);
    expect(r.hits[2]!.y).toBeGreaterThan(20); // the orbs connect on a target well off the ground
    expect(r.hits[2]!.juggle).toBeGreaterThan(0);
    expect(r.t.juggle).toBeLessThanOrEqual(JUGGLE_MAX);
    expect(r.t.hp).toBe(5000 - 111);
  });

  it('jump cancel: Jump right after Staff Lift connects leaves the move for a jump', () => {
    const r = play('morrow', [A, 0, UP | A, hitOn('staffLift'), J], 40, 0);
    expect(r.k.state).toBe('jump');
    expect(r.k.moveId).toBeNull();
    expect(downed(r.t)).toBe(true);
  });
});

describe('Vesh strings: four routes, cancels, Shade Step cross-up', () => {
  it('data: cancel windows, branches, jump cancel', () => {
    const d = char('vesh');
    expect(d.moves.attack1!.cancel).toEqual({ from: 1, into: ['umbralClaw', 'shadeStep'] });
    expect(d.moves.attack2!.cancel).toEqual({ from: 1, into: ['umbralClaw', 'nightMark', 'shadowBind'] });
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'forward', to: 'shadowLunge' }, { dir: 'up', to: 'risingClaw' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'wraithRake' }, { dir: 'down', to: 'lowClaw' }]);
    expect(d.moves.risingClaw!.cancel).toEqual({ from: 1, into: [], jump: true });
    expect(d.moves.risingClaw!.frames[2]!.ticks).toBe(3);
    for (const id of ['attack3', 'shadowLunge', 'lowClaw', 'wraithRake']) expect(d.moves[id]!.cancel, id).toBeUndefined();
  });

  it('default A A A (20 + 30 + 50, the spin launches)', () => {
    const r = play('vesh', third(0));
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ attack1: 20, attack2: 30, attack3: 50 });
  });

  it('Shadow Lunge: A, forward + A, a dash claw (20 + 22)', () => {
    const r = play('vesh', [A, 0, R | A], 70, 20);
    expect(r.played).toEqual(['attack1', 'shadowLunge']);
    expect(r.dealt).toEqual({ attack1: 20, shadowLunge: 22 });
  });

  it('Rising Claw: A, up + A launches (20 + 30)', () => {
    const r = play('vesh', [A, 0, UP | A], 40, 30);
    expect(r.played).toEqual(['attack1', 'risingClaw']);
    expect(r.dealt).toEqual({ attack1: 20, risingClaw: 30 });
    expect(downed(r.t)).toBe(true);
  });

  it('Low Claw: A A, down + A is a low trip (20 + 30 + 18)', () => {
    const r = play('vesh', third(DN), 40, 20);
    expect(r.played).toEqual(['attack1', 'attack2', 'lowClaw']);
    expect(r.dealt).toEqual({ attack1: 20, attack2: 30, lowClaw: 18 });
    expect(downed(r.t)).toBe(true);
  });

  it('Wraith Rake: A A, forward + A, three quick hits of 10 (20 + 30 + 30)', () => {
    const r = play('vesh', third(R), 40, 50);
    expect(r.played).toEqual(['attack1', 'attack2', 'wraithRake']);
    expect(r.dealt).toEqual({ attack1: 20, attack2: 30, wraithRake: 30 });
    expect(r.hits.filter((h) => h.source === 'wraithRake')).toHaveLength(3);
  });

  it('cancels: attack1 into Umbral Claw and Shade Step; attack2 into Umbral Claw, Night Mark, Shadow Bind', () => {
    expect(play('vesh', [...a1(), ...DFA]).played).toEqual(['attack1', 'umbralClaw']);
    expect(play('vesh', [...a1(), ...DFJ]).played).toEqual(['attack1', 'shadeStep']);
    expect(play('vesh', [...a1(), ...DUJ]).played).toEqual(['attack1']); // Night Mark: not from attack1
    expect(play('vesh', [...a1(), ...DDA]).played).toEqual(['attack1']); // Shadow Bind: not from attack1
    expect(play('vesh', [...a2, ...DFA]).played).toEqual(['attack1', 'attack2', 'umbralClaw']);
    expect(play('vesh', [...a2, ...DUJ]).played).toEqual(['attack1', 'attack2', 'nightMark']);
    expect(play('vesh', [...a2, ...DDA]).played).toEqual(['attack1', 'attack2', 'shadowBind']);
    expect(play('vesh', [...a2, ...DFJ]).played).toEqual(['attack1', 'attack2']); // Shade Step: only from attack1
    expect(play('vesh', [...a2, ...DUA]).played).toEqual(['attack1', 'attack2']); // Nightfall Rise: not allowed
    expect(play('vesh', [...a2, ...DDJ]).played).toEqual(['attack1', 'attack2']); // Smoke Veil: not allowed
  });

  it('the finishers do not cancel', () => {
    const cases: [Step[], string][] = [
      [[A, 0, R | A, hitOn('shadowLunge'), ...DFA], 'shadowLunge'],
      [[A, 0, UP | A, hitOn('risingClaw'), ...DFA], 'risingClaw'],
      [[A, 0, A, inMove('attack2'), 0, DN | A, hitOn('lowClaw'), ...DFA], 'lowClaw'],
      [[A, 0, A, inMove('attack2'), 0, R | A, hitOn('wraithRake'), ...DFA], 'wraithRake'],
      [[...third(0).slice(0, 5), A, hitOn('attack3'), ...DFA], 'attack3'],
    ];
    for (const [steps, last] of cases) {
      const r = play('vesh', steps);
      expect(r.played, last).toContain(last);
      expect(r.played, last).not.toContain('umbralClaw');
    }
  });

  it('a cancel needs a connected hit: on a whiff the special input does nothing', () => {
    const r = play('vesh', [A, inMove('attack1'), 0, 0, ...DFJ], 400);
    expect(r.played).toEqual(['attack1']);
    expect(r.k.mp).toBe(MP_MAX);
  });

  it('cross-up: A hits, Shade Step cancels to behind the target, the next attack lands from the other side', () => {
    const r = play('vesh', [...a1(), ...DFJ, (k) => k.moveId === null, A], 40, 20);
    expect(r.played).toEqual(['attack1', 'shadeStep']); // (the cross-up attack1 is a repeat)
    expect(r.hits.map((h) => [h.source, h.damage])).toEqual([['attack1', 20], ['attack1', 20]]);
    expect(r.k.mp).toBeLessThan(MP_MAX);
    expect(r.k.x).toBeGreaterThan(r.t.x - 5); // she is on the far side of the target now ...
    expect(r.k.facing).toBe(-1); // ... facing back at it
  });

  it('Rising Claw jump cancel: Jump right after the claw connects leaves the move for a jump', () => {
    const r = play('vesh', [A, 0, UP | A, hitOn('risingClaw'), J], 40, 0);
    expect(r.k.state).toBe('jump');
    expect(r.k.moveId).toBeNull();
    expect(downed(r.t)).toBe(true);
  });
});
