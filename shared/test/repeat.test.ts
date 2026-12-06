import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Button, addFighter, createWorld, step, validateCharacter, validateRig, validateStage, type CharacterDef, type World } from '../src';
import { repeatButton } from '../src/fighter';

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

const D = Button.Defend, A = Button.Attack, J = Button.Jump, R = Button.Right;

/** Fighter 0 alone (facing right) with `mp`, casts D > `last`, then taps `tap` every other tick for `ticks` ticks.
 *  Returns the projectiles of `key` it spawned and its MP at the end. */
function cast(name: string, last: number, tap: number, mp: number, key: string, ticks = 60, dir: number = R): { shots: number; mp: number; w: World } {
  const w = createWorld(stage, 1);
  const f = addFighter(w, char(name), 0, 0);
  f.mp = mp;
  const seen = new Set<number>();
  const note = () => { for (const p of w.projectiles) if (p.defKey === key && p.ownerId === 0) seen.add(p.id); };
  for (const input of [D, D | dir, D | dir | last]) { step(w, { 0: input }); note(); }
  for (let i = 0; i < ticks; i++) {
    // keep tapping only while a move is playing, so an idle Attack press does not start a plain punch
    step(w, { 0: f.state === 'move' && i % 2 === 0 ? tap : 0 });
    note();
  }
  return { shots: seen.size, mp: f.mp, w };
}

describe('projectile specials repeat on the last button of their command', () => {
  it('Kael D>A Gale Shot: tapping Attack fires again until MP runs short (50 each, 0.5/tick regen)', () => {
    expect(cast('kael', A, 0, 120, 'galeShot').shots).toBe(1);
    // 120 -> 70, +7 regen over the 14-tick move -> 77 -> 27, +7 -> 34 < 50: stops after two shots
    expect(cast('kael', A, A, 120, 'galeShot').shots).toBe(2);
    expect(cast('kael', A, A, 300, 'galeShot', 120).shots).toBeGreaterThanOrEqual(6);
  });

  it('Brakka DvJ Fault Line repeats on Jump, not on Attack', () => {
    expect(cast('brakka', J, J, 300, 'faultLine', 90, Button.Down).shots).toBe(3) // 300 MP, 100 each (28-tick move, armored wind-up);
    expect(cast('brakka', J, A, 300, 'faultLine', 60, Button.Down).shots).toBe(1);
  });

  it('Wren D>J Retreat Shot repeats on Jump even though it is a hop (a move may repeat while airborne)', () => {
    expect(cast('wren', J, 0, 300, 'retreatArrow', 90).shots).toBe(1);
    // 75 MP each, 0.5/tick regen, ~15-tick move: a full bar fires at least 3 arrows, each a fresh hop
    expect(cast('wren', J, J, 300, 'retreatArrow', 90).shots).toBeGreaterThanOrEqual(3);
  });

  it('only travelling projectile specials repeat: no melee, fields, walls or sky strikes', () => {
    const rep = (name: string, moveId: string) => { const c = char(name); return repeatButton({ def: c } as never, moveId, c.moves[moveId]!); };
    expect(rep('kael', 'galeShot')).toBe(A);
    expect(rep('wren', 'retreatShot')).toBe(J);
    expect(rep('sable', 'crescentSlash')).toBeNull();
    expect(rep('pyra', 'detonation')).toBeNull();
    expect(rep('pyra', 'infernoDive')).toBeNull(); // a dive has no projectile: it never repeats, even though it is airborne
    expect(rep('tide', 'iceWall')).toBeNull();
    expect(rep('morrow', 'starfall')).toBeNull();
    expect(rep('morrow', 'glyphTrap')).toBeNull(); // a floor trap (speed 0) is placed, not fired
    expect(rep('kael', 'attack1')).toBeNull();
  });
});
