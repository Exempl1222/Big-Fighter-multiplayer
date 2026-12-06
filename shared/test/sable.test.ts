import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, PARRY_STUN_TICKS, PARRY_WINDOW, addFighter, createWorld, hasStatus, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type SimEvent, type World,
} from '../src';
import { isInvulnerable } from '../src/fighter';
import { testChar } from './fixtures';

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

const D = Button.Defend, A = Button.Attack, J = Button.Jump, L = Button.Left, R = Button.Right, DN = Button.Down;
const cmd = (dir: number, end: number) => [D, D | dir, D | dir | end];
const dummy = (): CharacterDef => testChar({ stats: { hp: 5000 } });

/** Sable (id 0, facing right) and `foe` (id 1, facing left) `dx` px ahead on the same depth. */
function duel(foe: CharacterDef, dx: number): { w: World; s: Fighter; f: Fighter } {
  const w = createWorld(stage, 7);
  const s = addFighter(w, char('sable'), 0, 0);
  const f = addFighter(w, foe, 1, 1);
  f.x = s.x + dx; f.z = s.z; f.facing = -1; s.facing = 1;
  return { w, s, f };
}

/**
 * Run `n` ticks: the foe plays `foeIn(i)`, Sable holds Defend from tick `defendFrom` on (never when null).
 * Returns the tick of the first hit or parry on Sable and every event seen.
 */
function play(w: World, n: number, foeIn: (i: number) => number, defendFrom: number | null) {
  const events: { tick: number; e: SimEvent }[] = [];
  for (let i = 0; i < n; i++) {
    step(w, { 0: defendFrom !== null && i >= defendFrom ? D : 0, 1: foeIn(i) });
    for (const e of w.events) events.push({ tick: i, e });
  }
  const first = events.find(({ e }) => (e.type === 'hit' && e.target === 0) || e.type === 'parry');
  return { events, landed: first?.tick ?? -1 };
}

/** The tick a scenario's first hit lands on an undefended Sable (the scenario is deterministic). */
function landTick(make: () => { w: World }, n: number, foeIn: (i: number) => number): number {
  const t = play(make().w, n, foeIn, null).landed;
  expect(t).toBeGreaterThan(PARRY_WINDOW);
  return t;
}

const jab = (i: number) => (i === 10 ? A : 0);

describe('Sable: Perfect Guard', () => {
  it('a hit landing inside the window is nullified (no chip, no push) and stuns the attacker', () => {
    const T = landTick(() => duel(char('kael'), 40), 30, jab);
    const { w, s, f } = duel(char('kael'), 40);
    const x0 = s.x;
    const { events } = play(w, T + 1, jab, T - PARRY_WINDOW); // defend entered exactly PARRY_WINDOW ticks before the hit
    expect(events.filter(({ e }) => e.type === 'parry')).toHaveLength(1);
    expect(events.some(({ e }) => e.type === 'hit' && e.target === 0)).toBe(false);
    expect(s.hp).toBe(s.def.stats.hp);
    expect(s.x).toBe(x0);
    expect(hasStatus(f, 'stun')).toBe(true);
    expect(f.statuses.find((x) => x.kind === 'stun')!.ticks).toBeGreaterThanOrEqual(PARRY_STUN_TICKS - 1);
    expect(f.state).toBe('hurt');
    expect(events.find(({ e }) => e.type === 'parry')!.e).toMatchObject({ type: 'parry', id: 0, z: s.z });
  });

  it('defend entered earlier than the window is a normal block', () => {
    const T = landTick(() => duel(char('kael'), 40), 30, jab);
    const { w, s, f } = duel(char('kael'), 40);
    const { events } = play(w, T + 1, jab, T - PARRY_WINDOW - 1);
    expect(events.some(({ e }) => e.type === 'parry')).toBe(false);
    const hit = events.find(({ e }) => e.type === 'hit' && e.target === 0)!.e;
    expect(hit).toMatchObject({ defended: true });
    expect(s.hp).toBeLessThan(s.def.stats.hp); // chip damage
    expect(hasStatus(f, 'stun')).toBe(false);
  });

  it('a hit from behind is not parried (she must face the attacker)', () => {
    const T = landTick(() => duel(char('kael'), 40), 30, jab);
    const { w, s, f } = duel(char('kael'), 40);
    s.facing = -1; // back turned on Kael
    const { events } = play(w, T + 1, jab, T - 2);
    expect(events.some(({ e }) => e.type === 'parry')).toBe(false);
    expect(s.hp).toBeLessThan(s.def.stats.hp);
    expect(hasStatus(f, 'stun')).toBe(false);
  });

  it('other fighters never parry: a fresh defend is a plain block', () => {
    const make = () => {
      const w = createWorld(stage, 7);
      const k = addFighter(w, char('kael'), 0, 0);
      const f = addFighter(w, char('kael'), 1, 1);
      f.x = k.x + 40; f.z = k.z; f.facing = -1; k.facing = 1;
      return { w, s: k, f };
    };
    const T = landTick(make, 30, jab);
    const { w, s } = make();
    const { events } = play(w, T + 1, jab, T - 1);
    expect(events.some(({ e }) => e.type === 'parry')).toBe(false);
    expect(s.hp).toBeLessThan(s.def.stats.hp);
  });

  it('a parried projectile is destroyed; the shooter is not stunned', () => {
    const shot = (i: number) => cmd(L, A)[i] ?? 0;
    const T = landTick(() => duel(char('kael'), 200), 60, shot);
    const { w, s, f } = duel(char('kael'), 200);
    const { events } = play(w, T + 1, shot, T - 3);
    expect(events.filter(({ e }) => e.type === 'parry')).toHaveLength(1);
    expect(s.hp).toBe(s.def.stats.hp);
    expect(w.projectiles.filter((p) => p.ownerId === 1)).toHaveLength(0);
    expect(hasStatus(f, 'stun')).toBe(false);
  });

  it('parries a clone: the clone body is held in hurt for the stun', () => {
    // Echo (id 1) casts her clone, which appears on Sable's far side; then Echo jabs and the clone replays it 8 ticks late.
    const make = () => {
      const { w, s, f } = duel(char('echo'), 300);
      s.facing = -1; // face the side the clone appears on
      return { w, s, f };
    };
    const castThenJab = (i: number) => (i < 3 ? cmd(Button.Up, A)[i]! : i === 20 ? A : 0);
    const T = landTick(make, 60, castThenJab);
    const { w, s } = make();
    const { events } = play(w, T + 1, castThenJab, T - 2);
    expect(events.filter(({ e }) => e.type === 'parry')).toHaveLength(1);
    expect(s.hp).toBe(s.def.stats.hp);
    const clone = w.helpers.find((h) => h.kind === 'clone');
    expect(clone && clone.kind === 'clone' ? clone.body.state : null).toBe('hurt');
    expect(clone && clone.kind === 'clone' ? clone.body.stun : 0).toBeGreaterThanOrEqual(PARRY_STUN_TICKS - 1);
  });

  it('Riposte still counters (the stance is a move, not defend)', () => {
    const { w, s, f } = duel(char('kael'), 40);
    const cf = cmd(DN, A);
    for (let i = 0; i < 40; i++) step(w, { 0: cf[i] ?? 0, 1: i === 3 ? A : 0 });
    expect(s.hp).toBe(s.def.stats.hp);
    expect(f.hp).toBe(f.def.stats.hp - 80);
  });
});

describe('Sable: Iaido', () => {
  /** Cast D>J, then hold `held` for `hold` ticks, then let go; returns the world after `n` ticks in all. */
  function iaido(dx: number, held: number, hold: number, n = 60) {
    const { w, s, f } = duel(dummy(), dx);
    const x0 = s.x;
    const c = cmd(R, J);
    const hits: number[] = [];
    let tpTick = -1, xAtTp = 0, foeAtTp = 0;
    for (let i = 0; i < n; i++) {
      step(w, { 0: i < 3 ? c[i]! : i < 3 + hold ? held : 0 });
      for (const e of w.events) {
        if (e.type === 'hit' && e.attacker === 0) hits.push(e.damage);
        if (e.type === 'teleport' && e.id === 0) { tpTick = i; xAtTp = s.x; foeAtTp = f.x; }
      }
    }
    return { w, s, f, x0, hits, tpTick, xAtTp, foeAtTp };
  }

  it('charges only while the command\'s last button (Jump) is held: width and damage scale', () => {
    // a foe 250 px ahead is out of the 180 px tap cut, inside a 10-tick charge (180 + 10/30 * 240 = 260)
    expect(iaido(250, 0, 0).hits).toEqual([]);
    expect(iaido(250, A, 10).hits).toEqual([]); // Attack does not charge a J command
    expect(iaido(250, J, 10).hits).toEqual([65 + Math.round((10 / 30) * 70)]);
    expect(iaido(120, J, 15).hits).toEqual([100]); // mid charge
    expect(iaido(400, J, 40).hits).toEqual([135]); // full charge caps at maxTicks (420 px)
  });

  it('teleports forward by the cut width, past the victims', () => {
    const tap = iaido(400, 0, 0);
    expect(tap.xAtTp - tap.x0).toBe(180);
    const full = iaido(300, J, 40);
    expect(full.hits).toEqual([135]);
    expect(full.xAtTp - full.x0).toBe(420);
    const near = iaido(170, 0, 0); // victim near the tip of the cut: she ends past it, not on it
    expect(near.hits).toHaveLength(1);
    expect(near.xAtTp).toBeGreaterThan(near.foeAtTp);
    // the victim was knocked back the way she came: it ends behind her
    expect(near.s.x).toBeGreaterThan(near.f.x);
  });

  it('the teleport is clamped to the stage', () => {
    const { w, s } = duel(dummy(), -200);
    s.x = w.stage.width - 100;
    const c = cmd(R, J);
    for (let i = 0; i < 30; i++) step(w, { 0: i < 3 ? c[i]! : 0 });
    expect(s.x).toBe(w.stage.width);
  });

  it('is invulnerable on its 2 active ticks only', () => {
    const { w, s } = duel(dummy(), 400);
    const c = cmd(R, J);
    const inv: boolean[] = [];
    for (let i = 0; i < 25; i++) {
      step(w, { 0: i < 3 ? c[i]! : 0 });
      if (s.moveId === 'iaido') inv.push(isInvulnerable(s));
    }
    expect(inv.filter(Boolean)).toHaveLength(2);
    expect(inv[0]).toBe(false); // the sheathe is open to a hit
  });

  it('a hit during the sheathe cancels the charge', () => {
    const { w, s, f } = duel(char('kael'), 40);
    const c = cmd(R, J);
    for (let i = 0; i < 40; i++) step(w, { 0: i < 3 ? c[i]! : J, 1: i === 4 ? A : 0 });
    expect(s.hp).toBeLessThan(s.def.stats.hp);
    expect(f.hp).toBe(f.def.stats.hp);
  });
});

describe('charge button: existing Attack-charged moves are unchanged', () => {
  it('Wren\'s Charged Shot (D^A) charges on Attack, not on Jump', () => {
    const shotDamage = (held: number) => {
      const w = createWorld(stage, 1);
      const wren = addFighter(w, char('wren'), 0, 0);
      const d = addFighter(w, dummy(), 1, 1);
      d.x = wren.x + 300; d.z = wren.z;
      const c = cmd(Button.Up, A);
      let dmg = 0;
      for (let i = 0; i < 80; i++) {
        step(w, { 0: i < 3 ? c[i]! : i < 33 ? held : 0 });
        for (const e of w.events) if (e.type === 'hit' && e.attacker === 0) dmg += e.damage;
      }
      return dmg;
    };
    expect(shotDamage(A)).toBe(90);
    expect(shotDamage(J)).toBe(30);
  });
});

describe('schema: Sable\'s new fields', () => {
  const sable = () => load('../../data/characters/sable.json');
  const errors = (j: unknown) => { const r = validateCharacter(j, rigR.value); return r.ok ? [] : r.errors; };
  it('accepts the shipped data and rejects bad values', () => {
    expect(errors(sable())).toEqual([]);
    const badParry = sable(); badParry.parry = 'yes';
    expect(errors(badParry).join()).toContain('parry');
    const noCharge = sable(); noCharge.moves.iaido.frames[0].charge = undefined;
    expect(errors(noCharge).join()).toContain('chargeScale requires a frame with charge');
    const badScale = sable(); badScale.moves.iaido.frames[1].hitbox.chargeScale.w = [180];
    expect(errors(badScale).join()).toContain('chargeScale.w');
    const noCut = sable(); noCut.moves.crescentSlash.frames[2].teleport = { to: 'cut' };
    expect(errors(noCut).join()).toContain('teleport.to "cut"');
  });
});
