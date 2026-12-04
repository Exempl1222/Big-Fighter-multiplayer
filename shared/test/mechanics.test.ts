import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, HOLD_MAX_TICKS, MP_MAX, addFighter, checksumWorld, createWorld, hasStatus, restoreWorld, snapshotWorld, step,
  validateCharacter, validateRig, validateStage, type CharacterDef, type Fighter, type World, type WorldSnapshot,
} from '../src';
import { testChar } from './fixtures';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const rig = rigR.value;
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rig);
  if (!r.ok) throw new Error(`${name}: ${r.errors.join('\n')}`);
  return r.value;
};
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;

const D = Button.Defend, A = Button.Attack, J = Button.Jump, R = Button.Right, U = Button.Up, Dn = Button.Down;
const dummy = (): CharacterDef => testChar({ stats: { hp: 5000 } });

/** Fighter 0 at spawn 0 (facing right) plus foes on team 1 at the given x offsets, same depth, facing left. */
function arena(def: CharacterDef, foes: { def?: CharacterDef; dx: number; dz?: number; team?: number }[]) {
  const w = createWorld(stage, 1);
  const a = addFighter(w, def, 0, 0);
  const others = foes.map((o, i) => {
    const f = addFighter(w, o.def ?? dummy(), o.team ?? 1, i + 1);
    f.x = a.x + o.dx; f.z = a.z + (o.dz ?? 0); f.facing = -1;
    return f;
  });
  return { w, a, others };
}
/** Step with per-fighter inputs (missing ids idle). */
const tick = (w: World, inputs: Record<number, number> = {}) => step(w, inputs);
const cmd = (dir: number, end: number) => [D, D | dir, D | dir | end];

/** Double-tap right into a run, run `ticks` more, then pin `target` `gap` px ahead; returns ticks used. */
function runAt(w: World, a: Fighter, target: Fighter, gap: number, ticks = 4): void {
  for (const f of [R, 0, R]) tick(w, { [a.id]: f });
  for (let i = 0; i < ticks; i++) tick(w, { [a.id]: R });
  expect(a.state).toBe('run');
  target.x = a.x + gap;
}

describe('grab (running grab + throw)', () => {
  it('Brakka running grab catches a defending foe and throws it: defend does not help', () => {
    const { w, a, others: [t] } = arena(char('brakka'), [{ dx: 300 }]);
    runAt(w, a, t!, 60);
    for (const f of cmd(U, J)) tick(w, { 0: f, 1: D }); // foe holds defend throughout
    expect(a.moveId).toBe('avalancheGrab');
    let caught = false;
    for (let i = 0; i < 60; i++) {
      tick(w, { 1: D });
      if (t!.state === 'held') {
        caught = true;
        expect(t!.heldBy).toBe(a.id);
        expect(a.grabbedId).toBe(t!.id);
        expect(t!.x).toBe(a.x + 36 * a.facing); // pinned in front
      }
    }
    expect(caught).toBe(true);
    expect(t!.def.stats.hp - t!.hp).toBe(90); // the full throw, not a defended 10%
    expect(['fall', 'lying', 'getUp']).toContain(t!.state);
    expect(t!.heldBy).toBeNull();
    expect(a.grabbedId).toBeNull();
  });

  it('the grab needs a run: from a standstill it fails, costs nothing and does nothing', () => {
    const { w, a, others: [t] } = arena(char('brakka'), [{ dx: 40 }]);
    for (const f of cmd(U, J)) tick(w, { 0: f });
    expect(a.moveId).toBeNull();
    expect(a.mp).toBe(MP_MAX);
    expect(t!.state).not.toBe('held');
  });

  it('a whiffed grab plays out without holding anyone', () => {
    const { w, a, others: [t] } = arena(char('brakka'), [{ dx: 300 }]);
    runAt(w, a, t!, 400);
    for (const f of cmd(U, J)) tick(w, { 0: f });
    for (let i = 0; i < 30; i++) tick(w);
    expect(t!.hp).toBe(t!.def.stats.hp);
    expect(a.grabbedId).toBeNull();
    expect(a.state).toBe('idle');
  });

  it('hitting the grabber breaks the hold and frees the target', () => {
    const { w, a, others: [t, ally] } = arena(char('brakka'), [{ dx: 300 }, { def: char('kael'), dx: -200 }]);
    runAt(w, a, t!, 60);
    for (const f of cmd(U, J)) tick(w, { 0: f });
    for (let i = 0; i < 4 && t!.state !== 'held'; i++) tick(w);
    expect(t!.state).toBe('held');
    ally!.x = a.x - 40; ally!.z = a.z; ally!.facing = 1; // Kael (team 1) jabs Brakka from behind
    tick(w, { [ally!.id]: A });
    for (let i = 0; i < 6; i++) tick(w);
    expect(a.hp).toBeLessThan(a.def.stats.hp);
    expect(t!.state).not.toBe('held');
    expect(t!.heldBy).toBeNull();
    expect(a.grabbedId).toBeNull();
    expect(t!.hp).toBe(t!.def.stats.hp); // never thrown
  });

  it('a grabber KO\'d mid-hold lets go on the next tick', () => {
    const { w, a, others: [t, ally] } = arena(char('brakka'), [{ dx: 300 }, { def: char('kael'), dx: -200 }]);
    runAt(w, a, t!, 60);
    for (const f of cmd(U, J)) tick(w, { 0: f });
    for (let i = 0; i < 4 && t!.state !== 'held'; i++) tick(w);
    expect(t!.state).toBe('held');
    a.hp = 1;
    ally!.x = a.x - 40; ally!.z = a.z; ally!.facing = 1;
    tick(w, { [ally!.id]: A });
    for (let i = 0; i < 6 && a.state !== 'ko'; i++) tick(w);
    expect(a.state).toBe('ko');
    tick(w);
    expect(t!.state).not.toBe('held');
    expect(t!.heldBy).toBeNull();
    expect(a.grabbedId).toBeNull();
  });

  it('Vesh Shadow Clutch throws the target behind her', () => {
    const { w, a, others: [t] } = arena(char('vesh'), [{ dx: 300 }]);
    runAt(w, a, t!, 60);
    for (const f of cmd(U, J)) tick(w, { 0: f });
    for (let i = 0; i < 50; i++) tick(w);
    expect(t!.def.stats.hp - t!.hp).toBe(110);
    expect(t!.x).toBeLessThan(a.x); // landed on the far side
  });

  it('a hold that is never thrown ends after HOLD_MAX_TICKS', () => {
    const grabOnly = testChar({
      moves: {
        ...testChar().moves,
        g: { frames: [{ ticks: 2, pose: 'lunge', grab: { x: 0, y: 0, w: 60, h: 80, move: 'hug' } }] },
        hug: { frames: [{ ticks: 200, pose: 'holdOverhead' }] },
      },
      commands: { 'D>A': 'g' },
    });
    const { w, a, others: [t] } = arena(grabOnly, [{ dx: 40 }]);
    for (const f of cmd(R, A)) tick(w, { 0: f });
    expect(t!.state).toBe('held');
    for (let i = 0; i < HOLD_MAX_TICKS + 2; i++) tick(w);
    expect(t!.state).not.toBe('held');
    expect(a.grabbedId).toBeNull();
  });

  it('snapshot/restore in the middle of a hold continues identically', () => {
    const play = (restoreAt: number | null) => {
      let { w, a, others: [t] } = arena(char('brakka'), [{ dx: 300 }]);
      runAt(w, a, t!, 60);
      const inputs = [...cmd(U, J), ...Array<number>(40).fill(0)];
      const registry = { brakka: char('brakka'), test: dummy() };
      inputs.forEach((f, i) => {
        if (i === restoreAt) {
          expect(w.fighters[1]!.state).toBe('held');
          w = restoreWorld(JSON.parse(JSON.stringify(snapshotWorld(w))) as WorldSnapshot, stage, registry);
        }
        tick(w, { 0: f });
      });
      return checksumWorld(w);
    };
    expect(play(8)).toBe(play(null));
  });
});

describe('force push and reflect', () => {
  it('Repulse Gale shoves a defending foe 140 px: unblockable, full damage, weight ignored', () => {
    for (const weight of [1, 1.4]) {
      const heavy = testChar({ stats: { hp: 5000, weight } });
      const { w, others: [t] } = arena(char('kael'), [{ def: heavy, dx: 100 }]);
      const x0 = t!.x;
      for (const f of cmd(Dn, J)) tick(w, { 0: f, 1: D });
      for (let i = 0; i < 40; i++) tick(w, { 1: D });
      expect(t!.def.stats.hp - t!.hp).toBe(40);
      expect(t!.x - x0).toBe(140);
    }
  });

  it('Force Wave pushes several foes (pierce) 180 px each', () => {
    const { w, others } = arena(char('morrow'), [{ dx: 90 }, { dx: 130, dz: 10 }]);
    const x0 = others.map((o) => o.x);
    for (const f of cmd(U, J)) tick(w, { 0: f });
    for (let i = 0; i < 50; i++) tick(w);
    others.forEach((o, i) => expect(o.x - x0[i]!).toBe(180));
  });

  it('Repulse Gale reflects an incoming Gale Shot: it turns around and the hit is credited to the reflector', () => {
    const { w, a, others: [k] } = arena(char('kael'), [{ def: char('kael'), dx: 400 }]);
    for (const f of cmd(Button.Left, A)) tick(w, { 1: f }); // foe Kael (facing left) fires a Gale Shot at us
    for (let i = 0; i < 12; i++) tick(w);
    let reflected = false;
    const hits: { attacker: number; target: number }[] = [];
    for (const f of [...cmd(Dn, J), ...Array<number>(60).fill(0)]) {
      tick(w, { 0: f });
      if (w.events.some((e) => e.type === 'reflect')) reflected = true;
      for (const e of w.events) if (e.type === 'hit') hits.push({ attacker: e.attacker, target: e.target });
    }
    expect(reflected).toBe(true);
    expect(a.hp).toBe(a.def.stats.hp); // the shot never reached us
    expect(hits).toContainEqual({ attacker: a.id, target: k!.id }); // it went back and hit its caster, credited to us
    expect(k!.def.stats.hp - k!.hp).toBe(55); // its own Gale Shot (the wave's 315 px reach stops short of 400)
  });

  it('defended pushes without unblockable are reduced, not ignored', () => {
    const pusher = testChar({
      projectiles: { p: { w: 30, h: 80, speed: 10, ttl: 30, element: 'x', hit: { damage: 10, knockback: [0, 0], hitstun: 8, fall: 0, push: 100 } } },
      moves: { ...testChar().moves, m: { frames: [{ ticks: 2, pose: 'cast', spawn: { projectile: 'p' } }] } },
      commands: { 'D>A': 'm' },
    });
    const { w, others: [t] } = arena(pusher, [{ dx: 100 }]);
    const x0 = t!.x;
    for (const f of cmd(R, A)) tick(w, { 0: f, 1: D });
    for (let i = 0; i < 30; i++) tick(w, { 1: D });
    expect(t!.x - x0).toBe(30); // 100 × DEFEND_KNOCKBACK_MULT
  });
});

describe('area disable', () => {
  it('Mute Pulse silences every enemy in range (defending or not); silenced fighters cannot cast specials', () => {
    const { w, a, others: [near, defending, far] } = arena(char('echo'), [
      { def: char('kael'), dx: 120 }, { def: char('kael'), dx: -150, dz: 40 }, { def: char('kael'), dx: 400 },
    ]);
    for (const f of [...cmd(U, J), ...Array<number>(14).fill(0)]) tick(w, { 0: f, 2: D });
    expect(a.moveId === null || a.moveId === 'mutePulse').toBe(true);
    expect(hasStatus(near!, 'silence')).toBe(true);
    expect(hasStatus(defending!, 'silence')).toBe(true);
    expect(hasStatus(far!, 'silence')).toBe(false);
    expect(near!.hp).toBe(near!.def.stats.hp); // a disable, not damage

    near!.mp = 200;
    const mp0 = near!.mp;
    for (const f of cmd(Button.Left, A)) tick(w, { [near!.id]: f });
    expect(near!.moveId).toBeNull(); // Gale Shot refused, and no plain jab either
    expect(near!.mp).toBe(mp0 + 1.5); // three ticks of regen, nothing spent
    for (const f of cmd(Button.Left, A)) tick(w, { [far!.id]: f });
    expect(far!.moveId).toBe('galeShot');
  });

  it('silence wears off', () => {
    const { w, others: [k] } = arena(char('echo'), [{ def: char('kael'), dx: 120 }]);
    for (const f of [...cmd(U, J), ...Array<number>(170).fill(0)]) tick(w, { 0: f }); // windup 10 + silence 150
    expect(hasStatus(k!, 'silence')).toBe(false);
    for (const f of cmd(Button.Left, A)) tick(w, { 1: f });
    expect(k!.moveId).toBe('galeShot');
  });

  it('EMP Burst stuns and silences everything in range, through defend; invulnerable (lying) foes are skipped', () => {
    const { w, others: [def, lying, far] } = arena(char('rook'), [{ dx: 100 }, { dx: -100 }, { dx: 300 }]);
    lying!.state = 'lying';
    for (const f of [...cmd(U, J), ...Array<number>(16).fill(0)]) { // burst lands 12 ticks in, silence 2 later
      lying!.state = 'lying'; lying!.stateTick = 0; // keep it down for the test
      tick(w, { 0: f, 1: D });
    }
    expect(hasStatus(def!, 'stun')).toBe(true);
    expect(def!.state).toBe('hurt');
    expect(hasStatus(def!, 'silence')).toBe(true);
    expect(hasStatus(lying!, 'stun')).toBe(false);
    expect(hasStatus(far!, 'stun')).toBe(false);
  });
});
