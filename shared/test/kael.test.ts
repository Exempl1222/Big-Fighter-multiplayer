import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, HOLD_DIST, addFighter, createWorld, spawnProjectiles, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type SimEvent, type World,
} from '../src';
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

const D = Button.Defend, A = Button.Attack, J = Button.Jump, L = Button.Left, DN = Button.Down;
const dummy = () => testChar({ stats: { hp: 5000 } });
const events = (w: World, type: SimEvent['type']) => w.events.filter((e) => e.type === type);

/** Kael (id 0, facing right, x 300) plus enemies (team 1) at the given offsets. */
function setup(spots: { dx: number; dz?: number; def?: CharacterDef }[] = []): { w: World; k: Fighter; foes: Fighter[] } {
  const w = createWorld(stage, 3);
  const k = addFighter(w, char('kael'), 0, 0);
  k.x = 300; k.z = 100; k.facing = 1;
  const foes = spots.map((s) => {
    const f = addFighter(w, s.def ?? dummy(), 1, 1);
    f.x = k.x + s.dx; f.z = k.z + (s.dz ?? 0); f.facing = -1;
    return f;
  });
  return { w, k, foes };
}

describe('Kael Tornado: a slow pulling vortex', () => {
  it('pulls enemies within pullRange toward it on x and z, never past it; farther ones stay put', () => {
    const { w, k, foes: [near, far] } = setup([{ dx: 140, dz: 30 }, { dx: 400 }]);
    spawnProjectiles(w, k, { projectile: 'tornado' }); // at x 340, the projectile moves before it pulls
    const n0 = { x: near!.x, z: near!.z }, f0 = far!.x;
    step(w, {});
    const p = w.projectiles[0]!;
    expect(p.x).toBe(343);
    expect(near!.x).toBe(n0.x - 3);
    expect(near!.z).toBe(n0.z - 3);
    expect(far!.x).toBe(f0);
    // a target already closer than `pull` on an axis is drawn exactly onto it, not past
    near!.z = p.z + 1;
    step(w, {});
    expect(near!.z).toBe(p.z);
  });

  it('does not pull lying, invulnerable or held targets', () => {
    const { w, k, foes: [lying, invuln, held, free] } = setup([{ dx: 140 }, { dx: 140, dz: 20 }, { dx: 140, dz: -20 }, { dx: 140, dz: 10 }]);
    lying!.state = 'lying'; lying!.stateTick = 0;
    invuln!.respawnInvuln = 30;
    // a team-0 holder keeps `held` pinned; it plays a looping move so the hold lasts
    const holder = addFighter(w, dummy(), 0, 0);
    holder.x = held!.x + HOLD_DIST; holder.z = held!.z; holder.facing = -1;
    holder.state = 'move'; holder.moveId = 'idle'; holder.def.moves.idle!.loop = true;
    holder.grabbedId = held!.id; held!.heldBy = holder.id; held!.state = 'held';
    spawnProjectiles(w, k, { projectile: 'tornado' });
    const x0 = [lying!.x, invuln!.x, free!.x];
    step(w, {});
    expect(lying!.x).toBe(x0[0]);
    expect(invuln!.x).toBe(x0[1]);
    expect(held!.state).toBe('held');
    expect(held!.x).toBe(holder.x - HOLD_DIST); // pinned in front of its holder, not dragged
    expect(free!.x).toBe(x0[2]! - 3);
  });

  it('drags a target in, lifts it on the third hit and juggles it for the rest of its life', () => {
    const { w, k, foes: [t] } = setup([{ dx: 150 }]);
    const ins = [D, D | DN, D | DN | J];
    const hits: { damage: number; knockdown: boolean }[] = [];
    let maxY = 0;
    for (let i = 0; i < 90; i++) {
      step(w, { 0: ins[i] ?? 0 });
      for (const e of w.events) if (e.type === 'hit' && e.attacker === k.id) hits.push({ damage: e.damage, knockdown: e.knockdown });
      maxY = Math.max(maxY, t!.y);
    }
    expect(hits.map((h) => h.damage)).toEqual([12, 12, 12, 12, 12, 12]);
    expect(hits.map((h) => h.knockdown)).toEqual([false, false, true, true, true, true]);
    expect(maxY).toBeGreaterThan(20); // lifted
    expect(t!.hp).toBe(5000 - 72);
  });

  it('pulls clone bodies too', () => {
    const { w, k, foes: [echo] } = setup([{ dx: 300, def: char('echo') }]);
    for (const f of [D, D | Button.Up, D | Button.Up | A]) step(w, { 1: f }); // Echo casts her clone, which appears beyond Kael
    for (let i = 0; i < 20 && !w.helpers.some((h) => h.kind === 'clone'); i++) step(w, {});
    const clone = w.helpers.find((h) => h.kind === 'clone');
    if (!clone || clone.kind !== 'clone') throw new Error('no clone');
    expect(echo!.team).toBe(1);
    // put the clone 100 px ahead of the vortex
    clone.body.x = k.x + 140; clone.body.z = k.z; clone.body.state = 'idle';
    spawnProjectiles(w, k, { projectile: 'tornado' });
    step(w, {});
    expect(clone.body.x).toBeLessThan(k.x + 140);
  });
});

describe('Kael Tempest Step: one air jump per airtime', () => {
  const jumpThen = (w: World, k: Fighter, later: number[]) => {
    step(w, { 0: J });
    step(w, { 0: 0 });
    for (const f of later) step(w, { 0: f });
  };

  it('jumps again in mid-air once, with 0.85 x jumpVy, and pushes an airJump event', () => {
    const { w, k } = setup();
    jumpThen(w, k, [0, 0, 0]);
    expect(k.state).toBe('jump');
    const y0 = k.y;
    step(w, { 0: J });
    expect(events(w, 'airJump')).toEqual([{ type: 'airJump', id: k.id, x: k.x, y: y0, z: k.z }]);
    expect(k.vy).toBeCloseTo(0.85 * 13, 10);
    expect(k.airJumpsLeft).toBe(0);
    step(w, { 0: 0 });
    step(w, { 0: J }); // no second air jump
    expect(events(w, 'airJump')).toHaveLength(0);
    expect(k.vy).toBeLessThan(0.85 * 13 - 1);
  });

  it('steers by the held direction and turns to face it', () => {
    const { w, k } = setup();
    jumpThen(w, k, [0, 0]);
    step(w, { 0: J | L });
    expect(k.facing).toBe(-1);
    expect(k.vx).toBe(-k.def.stats.walkX);
  });

  it('refills on landing', () => {
    const { w, k } = setup();
    jumpThen(w, k, [0, J]);
    expect(k.airJumpsLeft).toBe(0);
    for (let i = 0; i < 60 && k.state !== 'idle'; i++) step(w, {});
    expect(k.state).toBe('idle');
    step(w, {});
    expect(k.airJumpsLeft).toBe(1);
    jumpThen(w, k, [0, J]);
    expect(events(w, 'airJump')).toHaveLength(1);
  });

  it('gives the air attack back: attack, step, attack again', () => {
    const { w, k } = setup();
    step(w, { 0: J });
    step(w, { 0: A });
    expect(k.moveId).toBe('jumpAttack');
    for (let i = 0; i < 20 && k.state !== 'jump'; i++) step(w, {});
    expect(k.state).toBe('jump'); // the air attack ran out in the air
    step(w, { 0: A });
    expect(k.moveId).toBeNull(); // spent for this jump
    step(w, { 0: J });
    expect(k.airJumpsLeft).toBe(0);
    step(w, { 0: A });
    expect(k.moveId).toBe('jumpAttack');
  });

  it('fighters without airJumps (Brakka) cannot', () => {
    const w = createWorld(stage, 3);
    const b = addFighter(w, char('brakka'), 0, 0);
    step(w, { 0: J }); step(w, {}); step(w, {});
    const vy = b.vy;
    step(w, { 0: J });
    expect(events(w, 'airJump')).toHaveLength(0);
    expect(b.vy).toBeLessThan(vy);
  });
});
