import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, JUGGLE_MAX, JUGGLE_MIN_VY, JUGGLE_VY_DECAY, MP_MAX, MP_REGEN_PER_TICK, addFighter, applyStatus, createWorld,
  juggleLaunch, restoreWorld, snapshotWorld, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type MoveDef, type World,
} from '../src';
import { testChar } from './fixtures';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const rig = rigR.value;
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;

const D = Button.Defend, A = Button.Attack, R = Button.Right, UP = Button.Up, DN = Button.Down;

/**
 * Kael's data with the Part 1 hooks switched on in memory (Part 2 ships the real data): attack1 and attack2 cancel from
 * their hit frame (attack2 into galeShot only), attack1 branches down to `lowSweep`, and attack3 (no chain) branches
 * forward to `lowSweep`. `lowSweep` is attack2's frames without a chain.
 */
function kaelJson(): any {
  const j = load('../../data/characters/kael.json');
  j.moves.attack1.cancel = { from: 1 };
  j.moves.attack1.branches = [{ dir: 'down', to: 'lowSweep' }];
  j.moves.attack2.cancel = { from: 1, into: ['galeShot'] };
  j.moves.attack3.branches = [{ dir: 'forward', to: 'lowSweep' }];
  j.moves.lowSweep = { frames: j.moves.attack2.frames };
  return j;
}
function kael(): CharacterDef {
  const r = validateCharacter(kaelJson(), rig);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
}
const dummy = () => testChar({ stats: { hp: 5000 } });

/** Kael (id 0, facing right, x 300) and a dummy (id 1) `dx` px ahead, facing him. */
function setup(dx = 40): { w: World; k: Fighter; t: Fighter } {
  const w = createWorld(stage, 7);
  const k = addFighter(w, kael(), 0, 0);
  const t = addFighter(w, dummy(), 1, 1);
  k.x = 300; k.z = 100; k.facing = 1;
  t.x = 300 + dx; t.z = 100; t.facing = -1;
  return { w, k, t };
}

type Seen = { moveId: string | null; frameIndex: number }[];
/** Step with Kael's input (and the dummy's), recording Kael's move/frame after each tick. */
function press(w: World, input: number, seen?: Seen, foe = 0): void {
  step(w, { 0: input, 1: foe });
  const k = w.fighters[0]!;
  seen?.push({ moveId: k.moveId, frameIndex: k.frameIndex });
}
function until(w: World, cond: () => boolean, input = 0, seen?: Seen, foe = 0, max = 60): void {
  for (let i = 0; i < max && !cond(); i++) press(w, input, seen, foe);
  expect(cond()).toBe(true);
}
/** A, A: attack1 then its chain attack2; returns once attack2 is playing. */
function intoAttack2(w: World, k: Fighter, seen?: Seen, foe = 0): void {
  press(w, A, seen, foe);
  press(w, 0, seen, foe);
  press(w, A, seen, foe);
  until(w, () => k.moveId === 'attack2', 0, seen, foe);
}
const sent = (w: World, input: number[], seen?: Seen, foe = 0) => { for (const i of input) press(w, i, seen, foe); };
const DFA = [D, D | R, D | R | A];

describe('H1 cancel windows', () => {
  it('a connected attack2 cancels into galeShot with D>A: MP spent, its remaining frames never play', () => {
    const { w, k } = setup();
    const seen: Seen = [];
    intoAttack2(w, k, seen);
    until(w, () => k.moveId === 'attack2' && k.hitTargets.length > 0 && k.hitstop === 0, 0, seen);
    expect(k.mp).toBe(MP_MAX);
    sent(w, DFA, seen);
    expect(k.moveId).toBe('galeShot');
    expect(k.mp).toBe(MP_MAX - 50 + MP_REGEN_PER_TICK);
    expect(seen.some((s) => s.moveId === 'attack2' && s.frameIndex === 2)).toBe(false);
    // the special plays on: its shot comes out (and, this close, may land on the same tick)
    until(w, () => w.projectiles.some((p) => p.defKey === 'galeShot') || w.events.some((e) => e.type === 'hit' && e.source === 'galeShot'), 0, seen);
  });

  it('a cancel entered during hit-stop is not lost', () => {
    const { w, k } = setup();
    intoAttack2(w, k);
    until(w, () => k.hitTargets.length > 0);
    expect(k.hitstop).toBeGreaterThanOrEqual(DFA.length - 1);
    sent(w, DFA);
    expect(k.moveId).toBe('galeShot');
  });

  it('on a whiff the same input does nothing: the basic carries on, the presses are consumed (no chain)', () => {
    const { w, k } = setup(400);
    const seen: Seen = [];
    intoAttack2(w, k, seen);
    until(w, () => k.frameIndex >= 1, 0, seen);
    sent(w, DFA, seen);
    expect(k.moveId).toBe('attack2');
    expect(k.chainQueued).toBe(false);
    expect(k.mp).toBe(MP_MAX);
    until(w, () => k.state === 'idle', 0, seen);
    expect(seen.some((s) => s.moveId === 'galeShot' || s.moveId === 'attack3')).toBe(false);
    expect(seen.some((s) => s.moveId === 'attack2' && s.frameIndex === 2)).toBe(true);
  });

  it('a blocked hit counts as connected', () => {
    const { w, k, t } = setup();
    intoAttack2(w, k, undefined, D);
    until(w, () => k.hitTargets.length > 0 && k.hitstop === 0, 0, undefined, D);
    expect(t.state).toBe('defend');
    expect(w.fighters[1]!.hp).toBeGreaterThan(5000 - 30); // chip damage only: it was blocked
    sent(w, DFA, undefined, D);
    expect(k.moveId).toBe('galeShot');
  });

  it('fails safe under silence, on low MP and into a special outside `into`', () => {
    for (const fail of ['silence', 'mp', 'into'] as const) {
      const { w, k } = setup();
      intoAttack2(w, k);
      until(w, () => k.hitTargets.length > 0 && k.hitstop === 0);
      if (fail === 'silence') applyStatus(k, { kind: 'silence', ticks: 100 });
      if (fail === 'mp') k.mp = 10;
      const mp = k.mp;
      sent(w, fail === 'into' ? [D, D | UP, D | UP | A] : DFA); // D^A is spinKick, not in attack2's `into`
      expect(k.moveId, fail).toBe('attack2');
      expect(k.chainQueued, fail).toBe(false); // the presses were consumed
      expect(k.mp, fail).toBe(Math.min(MP_MAX, mp + 3 * MP_REGEN_PER_TICK));
      until(w, () => k.state === 'idle');
    }
  });

  it('without `into`, any special is a cancel target', () => {
    const { w, k } = setup();
    press(w, A);
    until(w, () => k.moveId === 'attack1' && k.hitTargets.length > 0 && k.hitstop === 0);
    sent(w, [D, D | UP, D | UP | A]);
    expect(k.moveId).toBe('spinKick');
    expect(k.mp).toBe(MP_MAX - 80 + MP_REGEN_PER_TICK);
  });
});

describe('H2 directional branches', () => {
  it('Down+A during attack1 plays its down branch; plain A plays the chain', () => {
    for (const [second, next] of [[DN | A, 'lowSweep'], [A, 'attack2']] as const) {
      const { w, k } = setup(400);
      press(w, A);
      press(w, 0);
      press(w, second);
      expect(k.chainBranch).toBe(second === A ? null : 'lowSweep');
      until(w, () => k.moveId !== 'attack1');
      expect(k.moveId).toBe(next);
      expect(k.chainBranch).toBe(null); // reset by startMove
    }
  });

  it('the last press wins: a later plain A clears the branch', () => {
    const { w, k } = setup(400);
    sent(w, [A, 0, DN | A, 0, A]);
    expect(k.moveId).toBe('attack1');
    expect(k.chainBranch).toBe(null);
    until(w, () => k.moveId !== 'attack1');
    expect(k.moveId).toBe('attack2');
  });

  it('a branch fires on a move with no chain (attack3, forward)', () => {
    const { w, k } = setup(400);
    intoAttack2(w, k);
    press(w, A);
    until(w, () => k.moveId === 'attack3');
    press(w, R | A);
    expect(k.facing).toBe(1);
    until(w, () => k.moveId !== 'attack3');
    expect(k.moveId).toBe('lowSweep');
    until(w, () => k.state === 'idle');
  });

  it('a branch pressed during hit-stop is latched', () => {
    const { w, k } = setup();
    press(w, A);
    until(w, () => k.hitTargets.length > 0);
    expect(k.hitstop).toBeGreaterThan(0);
    press(w, DN | A);
    expect(k.chainBranch).toBe('lowSweep');
    until(w, () => k.moveId !== 'attack1');
    expect(k.moveId).toBe('lowSweep');
  });

  it('a hit on the fighter clears a queued branch', () => {
    const w = createWorld(stage, 7);
    const k = addFighter(w, kael(), 0, 0);
    const foe = addFighter(w, juggler(8), 1, 1);
    k.x = 300; k.z = 100; k.facing = 1;
    foe.x = 700; foe.z = 100; foe.facing = -1;
    sent(w, [A, 0, DN | A]);
    expect(k.chainBranch).toBe('lowSweep');
    foe.x = k.x + 40;
    press(w, 0, undefined, A); // the foe's launcher lands: knocked down, move and branch gone
    expect(k.state).toBe('fall');
    expect(k.chainQueued).toBe(false);
    expect(k.chainBranch).toBe(null);
  });
});

/** An attacker whose looping move re-hits every tick with a box that covers the air in front of it. */
function juggler(kby: number, damage = 20): CharacterDef {
  const loop: MoveDef = {
    loop: true,
    frames: [{ ticks: 1, pose: 'idle', hitbox: { x: -100, y: -50, w: 300, h: 600, damage, knockback: [0, kby], hitstun: 10, fall: 60, rehit: 1 } }],
  };
  const d = testChar({ stats: { hp: 5000 } });
  return { ...d, id: 'juggler', moves: { ...d.moves, attack1: loop } };
}
function jugglerWorld(kby: number): { w: World; a: Fighter; t: Fighter } {
  const w = createWorld(stage, 9);
  const a = addFighter(w, juggler(kby), 0, 0);
  const t = addFighter(w, dummy(), 1, 1);
  a.x = 300; a.z = 100; a.facing = 1;
  t.x = 340; t.z = 100; t.facing = -1;
  return { w, a, t };
}

describe('H3 juggle limit', () => {
  it('constants and the decay rule', () => {
    expect([JUGGLE_VY_DECAY, JUGGLE_MIN_VY, JUGGLE_MAX]).toEqual([0.85, 4, 4]);
    expect(juggleLaunch(8, 0)).toBe(8);
    expect(juggleLaunch(8, 2)).toBeCloseTo(5.78);
    expect(juggleLaunch(8, 3)).toBeCloseTo(4.913);
    expect(juggleLaunch(5, 3)).toBe(JUGGLE_MIN_VY); // 3.07 floored
  });

  it('launcher + 10 air hits: vy decays, hit 5+ does half damage and does not lift', () => {
    const { w, a, t } = jugglerWorld(8);
    step(w, { 0: A }); // launcher from the ground: juggle stays 0
    const launch = w.events.find((e) => e.type === 'hit');
    expect(launch && launch.type === 'hit' && launch.damage).toBe(20);
    expect(t.vy).toBe(12); // lift 8 is a launcher: 8 x 1.5, at the LAUNCH_VY_CAP
    expect(t.juggle).toBe(0);
    const damage: number[] = [], vy: number[] = [];
    for (let i = 0; i < 10; i++) {
      // scripted: hold the target in the air, falling, and let both bodies act this tick
      t.y = 100; t.vy = -1; t.state = 'fall'; t.hitstop = 0; a.hitstop = 0;
      step(w, {});
      const hit = w.events.find((e) => e.type === 'hit');
      expect(hit, `air hit ${i + 1}`).toBeDefined();
      damage.push(hit!.type === 'hit' ? hit!.damage : 0);
      vy.push(t.vy);
      expect(t.juggle).toBe(i + 1);
    }
    const fallen = -1 - 1.2; // the target's own air step this tick (vy -1, gravity 1.2) before the hit
    expect(damage).toEqual([20, 20, 20, 20, 10, 10, 10, 10, 10, 10]);
    expect(vy.slice(0, 4).map((v) => Math.round(v * 100) / 100)).toEqual([12, 10.2, 8.67, 7.37]);
    for (const v of vy.slice(4)) expect(v).toBeCloseTo(fallen);
  });

  it('no infinite: under a re-hit every tick the target still lands, and landing resets the count', () => {
    const { w, t } = jugglerWorld(20);
    step(w, { 0: A });
    let ticks = 0, airHits = 0;
    while (t.state !== 'lying' && ticks < 400) {
      step(w, {});
      ticks++;
      if (w.events.some((e) => e.type === 'hit')) airHits++;
    }
    expect(t.state).toBe('lying');
    expect(ticks).toBeLessThan(250); // each re-hit also freezes the target for hit-stop, so the fall is slow but finite
    expect(airHits).toBeGreaterThan(JUGGLE_MAX); // the cap was reached and the target still came down
    expect(t.juggle).toBe(0);
  });

  it('KO and respawn reset the count', () => {
    const w = createWorld(stage, 9, { mode: 'teams', stocks: 2, timeLimitTicks: 0, stageId: stage.id, items: false });
    const a = addFighter(w, juggler(8, 400), 0, 0);
    const t = addFighter(w, testChar({ stats: { hp: 100 } }), 1, 1);
    a.x = 300; a.z = 100; t.x = 340; t.z = 100;
    t.juggle = 3; t.y = 50; t.state = 'fall';
    step(w, { 0: A });
    expect(t.state).toBe('ko');
    expect(t.juggle).toBe(0);
    t.juggle = 2; t.chainBranch = 'x'; // stale values: respawn clears them
    for (let i = 0; i < 400 && (t.state as string) === 'ko'; i++) step(w, {});
    expect(t.state).not.toBe('ko');
    expect(t.juggle).toBe(0);
    expect(t.chainBranch).toBe(null);
  });
});

describe('determinism and rollback', () => {
  const script = [A, 0, DN | A, 0, 0, 0, 0, 0, 0, A, 0, A, 0, D, D | R, D | R | A, 0, 0, A, 0, R | A, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const run = (w: World, from: number) => { for (let i = from; i < script.length; i++) step(w, { 0: script[i]!, 1: 0 }); };

  it('snapshot mid-string, restore, replay: same result', () => {
    const { w, k } = setup();
    const registry = { kael: k.def, test: w.fighters[1]!.def };
    let mid = -1;
    for (let i = 0; i < script.length; i++) {
      step(w, { 0: script[i]!, 1: 0 });
      if (k.chainBranch !== null) { mid = i + 1; break; }
    }
    expect(mid).toBeGreaterThan(0);
    const snap = snapshotWorld(w);
    expect(snap.fighters[0]!.chainBranch).toBe('lowSweep');
    expect('juggle' in snap.fighters[1]!).toBe(true);
    const restored = restoreWorld(JSON.parse(JSON.stringify(snap)), stage, registry);
    run(w, mid);
    run(restored, mid);
    expect(snapshotWorld(restored)).toEqual(snapshotWorld(w));
    // and an unbroken run from scratch ends the same way
    const fresh = setup();
    run(fresh.w, 0);
    expect(snapshotWorld(fresh.w)).toEqual(snapshotWorld(w));
  });
});

describe('validator', () => {
  const errs = (j: any): string => { const r = validateCharacter(j, rig); return r.ok ? '' : r.errors.join('\n'); };
  it('accepts the hooked-up Kael', () => expect(errs(kaelJson())).toBe(''));
  it('rejects a bad cancel.from', () => {
    for (const bad of [-1, 99, 1.5, 'x']) {
      const j = kaelJson(); j.moves.attack2.cancel.from = bad;
      expect(errs(j)).toContain('moves.attack2.cancel.from');
    }
  });
  it('rejects an unknown or non-special `into`, and a cancel on a special', () => {
    let j = kaelJson(); j.moves.attack2.cancel.into = ['nope'];
    expect(errs(j)).toContain('moves.attack2.cancel.into[0]: unknown move "nope"');
    j = kaelJson(); j.moves.attack2.cancel.into = ['attack3'];
    expect(errs(j)).toContain('is not the target of a command');
    j = kaelJson(); j.moves.galeShot.cancel = { from: 0 };
    expect(errs(j)).toContain('moves.galeShot.cancel: a special');
  });
  it('rejects an unknown branch target, a bad dir and a duplicate dir', () => {
    let j = kaelJson(); j.moves.attack1.branches = [{ dir: 'down', to: 'nope' }];
    expect(errs(j)).toContain('moves.attack1.branches[0].to: unknown move "nope"');
    j = kaelJson(); j.moves.attack1.branches = [{ dir: 'back', to: 'attack3' }];
    expect(errs(j)).toContain('moves.attack1.branches[0].dir');
    j = kaelJson(); j.moves.attack1.branches = [{ dir: 'down', to: 'attack3' }, { dir: 'down', to: 'lowSweep' }];
    expect(errs(j)).toContain('moves.attack1.branches[1].dir: duplicate "down"');
  });
});
