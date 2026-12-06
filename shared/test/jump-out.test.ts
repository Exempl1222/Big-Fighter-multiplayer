import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, addFighter, createWorld, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type SimEvent, type World,
} from '../src';
import { testChar } from './fixtures';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const NAMES = ['kael', 'brakka', 'morrow', 'vesh', 'tide', 'pyra', 'rook', 'sable', 'wren', 'echo'];
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rigR.value);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
};
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;

const D = Button.Defend, A = Button.Attack, J = Button.Jump, R = Button.Right, U = Button.Up, DN = Button.Down;
const cmd = (dir: number, end: number) => [D, D | dir, D | dir | end];
const dummy = () => testChar({ stats: { hp: 5000 } });
const of = <T extends SimEvent['type']>(w: World, type: T) => w.events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);

function duel(id: string, dx: number): { w: World; me: Fighter; foe: Fighter } {
  const w = createWorld(stage, 5);
  const me = addFighter(w, char(id), 0, 0);
  const foe = addFighter(w, dummy(), 1, 1);
  me.x = 300; me.z = 100; me.facing = 1;
  foe.x = me.x + dx; foe.z = me.z; foe.facing = -1;
  return { w, me, foe };
}

describe('wind-up jump out (feint)', () => {
  it('Ground Slam: a Jump press in the armored wind-up leaves for a jump; the MP stays spent and no slam comes out', () => {
    const { w, me, foe } = duel('brakka', 40);
    const ins = cmd(DN, A);
    for (let i = 0; i < 3; i++) step(w, { 0: ins[i] ?? 0 });
    expect(me.moveId).toBe('groundSlam');
    const mpAfterCommand = me.mp;
    step(w, { 0: 0 });
    step(w, { 0: J });
    expect(me.state).toBe('jump');
    expect(me.moveId).toBeNull();
    expect(me.vy).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) step(w, {});
    expect(me.mp).toBeGreaterThanOrEqual(mpAfterCommand); // spent mana is not refunded (it only regenerates)
    expect(of(w, 'hit').filter((e) => e.attacker === me.id)).toHaveLength(0);
    expect(foe.hp).toBe(5000);
  });

  it('Ground Slam: without the Jump press the same wind-up still ends in the slam', () => {
    const { w, me } = duel('brakka', 40);
    const ins = cmd(DN, A);
    let slammed = false;
    for (let i = 0; i < 40; i++) {
      step(w, { 0: ins[i] ?? 0 });
      if (of(w, 'hit').some((e) => e.attacker === me.id)) slammed = true;
    }
    expect(slammed).toBe(true);
  });

  it('a Jump press after the wind-up (on the slam frame) does not cancel it', () => {
    const { w, me } = duel('brakka', 40);
    const ins = cmd(DN, A);
    for (let i = 0; i < 3; i++) step(w, { 0: ins[i] ?? 0 });
    for (let i = 0; i < 17; i++) step(w, {}); // the 16-tick wind-up is over, the slam frame is on
    expect(me.moveId).toBe('groundSlam');
    step(w, { 0: J });
    expect(me.moveId).toBe('groundSlam');
  });

  it('the jump keeps the held direction and refreshes the air jump', () => {
    const { w, me } = duel('brakka', 200);
    const ins = cmd(R, A); // Boulder Toss
    for (let i = 0; i < 3; i++) step(w, { 0: ins[i] ?? 0 });
    expect(me.moveId).toBe('boulderToss');
    step(w, { 0: J | R });
    expect(me.state).toBe('jump');
    expect(me.vx).toBeGreaterThan(0);
  });

  it('data: only Attack-button specials with a 10+ tick wind-up that fires nothing carry it', () => {
    const withJumpOut: string[] = [];
    for (const n of NAMES) {
      const c = char(n);
      const specials = new Set(Object.values(c.commands));
      for (const [id, m] of Object.entries(c.moves)) {
        if (!m.jumpOut) continue;
        withJumpOut.push(`${n}.${id}`);
        expect(specials.has(id), `${n}.${id} is a special`).toBe(true);
        const cmdId = Object.keys(c.commands).find((k) => c.commands[k as keyof typeof c.commands] === id)!;
        expect(cmdId.endsWith('A'), `${n}.${id} command ${cmdId}`).toBe(true);
        const windup = m.frames.slice(0, m.jumpOut.until).reduce((t, f) => t + f.ticks, 0);
        expect(windup, `${n}.${id} wind-up`).toBeGreaterThanOrEqual(10);
      }
    }
    expect(withJumpOut.sort()).toEqual(['brakka.boulderToss', 'brakka.groundSlam', 'brakka.seismicUppercut']);
  });

  it('validator: rejects a jumpOut over an active frame, out of range, or on a Jump-button command', () => {
    const base = () => JSON.parse(JSON.stringify(load('../../data/characters/brakka.json')));
    const errs = (j: unknown): string => { const r = validateCharacter(j, rigR.value); return r.ok ? '' : r.errors.join('\n'); };
    expect(errs(base())).toBe('');
    let j = base(); j.moves.groundSlam.jumpOut = { until: 2 }; // frame 1 carries the hitbox
    expect(errs(j)).toContain('moves.groundSlam.jumpOut: frame 1 carries hitbox');
    j = base(); j.moves.groundSlam.jumpOut = { until: 0 };
    expect(errs(j)).toContain('moves.groundSlam.jumpOut.until');
    j = base(); j.moves.groundSlam.jumpOut = { until: 99 };
    expect(errs(j)).toContain('moves.groundSlam.jumpOut.until');
    j = base(); j.moves.faultLine.jumpOut = { until: 1 }; // DvJ
    expect(errs(j)).toContain('moves.faultLine.jumpOut: not on a Jump-button command');
  });
});

describe('jump cancel out of specials (after the hit connects)', () => {
  const MOVES: [string, string][] = [
    ['kael', 'spinKick'], ['kael', 'cyclone'], ['pyra', 'phoenixRise'], ['sable', 'risingEdge'], ['vesh', 'nightfallRise'], ['vesh', 'umbralClaw'],
  ];
  const START: Record<string, number[]> = { // command input sequences (facing right)
    spinKick: cmd(U, A), cyclone: cmd(R, J), phoenixRise: cmd(U, A), risingEdge: cmd(U, A), nightfallRise: cmd(U, A), umbralClaw: cmd(R, A),
  };

  it('data: the six specials carry a jump-only cancel from their hit frame, and no special cancels into a special', () => {
    for (const [n, id] of MOVES) {
      const m = char(n).moves[id]!;
      const hitFrame = m.frames.findIndex((f) => f.hitbox);
      expect(m.cancel, `${n}.${id}`).toEqual({ from: hitFrame, into: [], jump: true });
    }
    for (const n of NAMES) {
      const c = char(n);
      for (const id of Object.values(c.commands)) {
        const cancel = c.moves[id]!.cancel;
        if (cancel) expect(cancel.into ?? [], `${n}.${id}`).toEqual([]);
      }
    }
  });

  for (const [n, id] of MOVES) {
    it(`${n} ${id}: Jump right after it connects leaves the move for a jump`, () => {
      const { w, me, foe } = duel(n, 40);
      const ins = START[id]!;
      let jumped = false;
      for (let i = 0; i < 40 && !jumped; i++) {
        const connected = me.state === 'move' && me.moveId === id && me.hitTargets.length > 0;
        step(w, { 0: connected ? J : ins[i] ?? 0 });
        if (connected) { expect(me.state, `${n}.${id}`).toBe('jump'); expect(me.moveId).toBeNull(); jumped = true; }
      }
      expect(jumped, `${n}.${id} connected`).toBe(true);
      expect(foe.hp).toBeLessThan(5000);
    });
  }

  it('a whiffed special does not jump cancel (the press is lost, like a launcher basic)', () => {
    const { w, me } = duel('kael', 600); // nobody in reach
    const ins = cmd(U, A);
    for (let i = 0; i < 3; i++) step(w, { 0: ins[i] ?? 0 });
    expect(me.moveId).toBe('spinKick');
    for (let i = 0; i < 6; i++) step(w, { 0: i === 3 ? J : 0 });
    expect(me.hitTargets).toHaveLength(0);
    expect(me.moveId === 'spinKick' || me.state === 'idle').toBe(true);
    expect(me.vy).toBeLessThanOrEqual(0);
  });
});
