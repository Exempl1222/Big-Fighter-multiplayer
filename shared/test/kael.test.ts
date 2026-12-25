import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, HOLD_DIST, JUGGLE_MAX, MP_MAX, addFighter, createWorld, spawnProjectiles, step, validateCharacter, validateRig, validateStage,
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
    const { w, k, foes: [near, far] } = setup([{ dx: 130, dz: 30 }, { dx: 160 }]); // 100 px reach: 92 px away, and 117 px away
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

describe('Kael basic strings: branches and cancels (combos spec Part 2)', () => {
  const R = Button.Right, UP = Button.Up;
  /** A step is one tick of input, or a wait: idle ticks until the condition holds (at most 80). */
  type Step = number | ((k: Fighter, t: Fighter) => boolean);
  type Run = { w: World; k: Fighter; t: Fighter; played: string[]; dealt: Record<string, number> };
  /** Play Kael's steps against a dummy 40 px ahead (then 70 idle ticks), recording moves played and damage dealt per move. */
  function play(steps: Step[], dx = 40, after = 70): Run {
    const { w, k, foes: [t] } = setup([{ dx }]);
    const r: Run = { w, k, t: t!, played: [], dealt: {} };
    const tick = (input: number) => {
      step(w, { 0: input });
      if (k.moveId && !r.played.includes(k.moveId)) r.played.push(k.moveId);
      for (const e of w.events) if (e.type === 'hit' && e.attacker === 0) r.dealt[e.source ?? '?'] = (r.dealt[e.source ?? '?'] ?? 0) + e.damage;
    };
    for (const s of steps) {
      if (typeof s === 'number') tick(s);
      else for (let i = 0; i < 80 && !s(k, t!); i++) tick(0);
    }
    for (let i = 0; i < after; i++) tick(0);
    return r;
  }
  const inMove = (id: string) => (k: Fighter) => k.moveId === id;
  /** the move has connected and its hit-stop is over: the cancel / chain window is open */
  const hitOn = (id: string) => (k: Fighter) => k.moveId === id && k.hitTargets.length > 0 && k.hitstop === 0;
  const DFA = [D, D | R, D | R | A], DUA = [D, D | UP, D | UP | A], DDA = [D, D | DN, D | DN | A];

  it('data: cancel windows and branches as specced', () => {
    const d = char('kael');
    expect(d.moves.attack1!.cancel).toEqual({ from: 1, into: ['galeShot'] });
    expect(d.moves.attack2!.cancel).toEqual({ from: 1, into: ['galeShot', 'spinKick', 'downburst'] });
    for (const id of ['attack3', 'galeKick', 'sweep']) expect(d.moves[id]!.cancel, id).toBeUndefined();
    expect(d.moves.risingKnee!.cancel).toEqual({ from: 1, into: [], jump: true }); // no special cancel, only the jump chase
    expect(d.moves.attack1!.branches).toEqual([{ dir: 'up', to: 'risingKnee' }]);
    expect(d.moves.attack2!.branches).toEqual([{ dir: 'forward', to: 'galeKick' }, { dir: 'down', to: 'sweep' }]);
    const hit = (id: string) => d.moves[id]!.frames.find((f) => f.hitbox)!.hitbox!;
    expect(hit('galeKick')).toMatchObject({ knockback: [6, 2], fall: 30 });
    expect(d.moves.galeKick!.frames.find((f) => f.hitbox)).toMatchObject({ ticks: 6, vx: 6 });
    expect(hit('sweep')).toMatchObject({ y: 0, h: 20, knockback: [2, 3], fall: 60 });
    expect(hit('risingKnee')).toMatchObject({ knockback: [3, 8], fall: 60 });
    expect(d.moves.risingKnee!.frames[0]!.ticks).toBe(6); // the wind-up
  });

  it('default route A A A: punch, kick, uppercut launch (25 + 30 + 45)', () => {
    const r = play([A, 0, A, inMove('attack2'), 0, A]);
    expect(r.played).toEqual(['attack1', 'attack2', 'attack3']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, attack3: 45 });
  });

  it('Gale Kick route: A A, forward + A replaces the uppercut (25 + 30 + 35)', () => {
    const r = play([A, 0, A, inMove('attack2'), 0, R | A]);
    expect(r.played).toEqual(['attack1', 'attack2', 'galeKick']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, galeKick: 35 });
  });

  it('Sweep route: A A, down + A replaces the uppercut (25 + 30 + 30); it trips', () => {
    const r = play([A, 0, A, inMove('attack2'), 0, DN | A], 40, 20);
    expect(r.played).toEqual(['attack1', 'attack2', 'sweep']);
    expect(r.dealt).toEqual({ attack1: 25, attack2: 30, sweep: 30 });
    expect(['fall', 'lying']).toContain(r.t.state); // fall 60: a knockdown, not a stagger
  });

  it('Rising Knee route: A, up + A skips the kick and launches (25 + 40)', () => {
    const r = play([A, 0, UP | A], 40, 30);
    expect(r.played).toEqual(['attack1', 'risingKnee']);
    expect(r.dealt).toEqual({ attack1: 25, risingKnee: 40 });
    expect(['fall', 'lying']).toContain(r.t.state);
  });

  it('a branch needs its direction: A A with up held at the second press is still the plain chain', () => {
    const r = play([A, 0, UP | A, inMove('attack2'), 0, DN | A]);
    expect(r.played).toEqual(['attack1', 'risingKnee']); // up on the first press is the Rising Knee branch
    const plain = play([A, 0, A, inMove('attack2'), 0, A]);
    expect(plain.played).toContain('attack3');
  });

  it('cancels: attack1 into Gale Shot only; attack2 into Gale Shot, Updraft and Downburst', () => {
    const a1 = [A, hitOn('attack1')];
    expect(play([...a1, ...DFA]).played).toEqual(['attack1', 'galeShot']);
    expect(play([...a1, ...DUA]).played).toEqual(['attack1']); // spinKick is not in attack1's `into`
    expect(play([...a1, ...DDA]).played).toEqual(['attack1']);
    const a2 = [A, 0, A, hitOn('attack2')];
    expect(play([...a2, ...DFA]).played).toEqual(['attack1', 'attack2', 'galeShot']);
    expect(play([...a2, ...DUA]).played).toEqual(['attack1', 'attack2', 'spinKick']);
    expect(play([...a2, ...DDA]).played).toEqual(['attack1', 'attack2', 'downburst']);
  });

  it('the finishers do not cancel (a special input during attack3, Gale Kick, Sweep or Rising Knee does nothing)', () => {
    const cases: [Step[], string][] = [
      [[A, 0, A, inMove('attack2'), 0, A, hitOn('attack3'), ...DFA], 'attack3'],
      [[A, 0, A, inMove('attack2'), 0, R | A, hitOn('galeKick'), ...DFA], 'galeKick'],
      [[A, 0, A, inMove('attack2'), 0, DN | A, hitOn('sweep'), ...DFA], 'sweep'],
      [[A, 0, UP | A, hitOn('risingKnee'), ...DFA], 'risingKnee'],
    ];
    for (const [steps, last] of cases) {
      const r = play(steps);
      expect(r.played, last).toContain(last);
      expect(r.played, last).not.toContain('galeShot');
    }
  });

  it('a cancel needs a connected hit: on a whiff the special input does nothing', () => {
    const r = play([A, inMove('attack1'), 0, 0, ...DFA], 400);
    expect(r.played).toEqual(['attack1']);
    expect(r.k.mp).toBe(MP_MAX);
  });

  it('cancel routes: damage totals (the budget test prices them)', () => {
    const a1 = [A, hitOn('attack1')], a2 = [A, 0, A, hitOn('attack2')];
    expect(play([...a1, ...DFA], 40, 1).dealt).toEqual({ attack1: 25 }); // the shot is still in flight
    const up = play([...a2, ...DUA], 40, 20).dealt;
    expect(up).toMatchObject({ attack1: 25, attack2: 30, spinKick: 60 });
    expect(play([...a2, ...DDA], 40, 20).dealt).toMatchObject({ attack1: 25, attack2: 30, downburst: 55 });
  });
});

describe('Kael juggle route: launch, Tempest Step, jump attack', () => {
  const R = Button.Right, UP = Button.Up;
  type Hit = { source: string; damage: number; juggle: number };
  /** Launch the dummy with `launch`, then jump, air-jump (Tempest Step) and jump-attack; returns every hit Kael lands, in order. */
  function route(launch: 'attack3' | 'risingKnee'): { hits: Hit[]; airJumped: boolean; t: Fighter; k: Fighter; w: World } {
    const { w, k, foes: [t] } = setup([{ dx: 40 }]);
    const hits: Hit[] = [];
    let airJumped = false;
    const tick = (input: number) => {
      step(w, { 0: input });
      for (const e of w.events) {
        if (e.type === 'hit' && e.attacker === 0) hits.push({ source: e.source ?? '?', damage: e.damage, juggle: t!.juggle });
        if (e.type === 'airJump') airJumped = true;
      }
    };
    const until = (cond: () => boolean, input: number | (() => number) = 0, max = 90) => {
      for (let i = 0; i < max && !cond(); i++) tick(typeof input === 'number' ? input : input());
    };
    tick(A); tick(0);
    if (launch === 'risingKnee') tick(UP | A);
    else { tick(A); until(() => k.moveId === 'attack2'); tick(0); tick(A); }
    until(() => t!.state === 'fall' && k.moveId === null); // launched, Kael recovered
    tick(J | R); // jump after it
    until(() => k.y > 10, R); // off the ground: step again at once
    tick(J | R); // Tempest Step
    until(() => hits.some((h) => h.source === 'jumpAttack') || (k.y <= 0 && k.moveId === null), () => A | R, 40);
    return { hits, airJumped, t: t!, k, w };
  }
  it('risingKnee launches, Tempest Step re-chases, jumpAttack connects: three hits in order, a reward and not a kill', () => {
    const r = route('risingKnee');
    expect(r.hits.map((h) => [h.source, h.damage])).toEqual([['attack1', 25], ['risingKnee', 40], ['jumpAttack', 40]]);
    expect(r.airJumped).toBe(true);
    expect(r.t.juggle).toBeLessThanOrEqual(JUGGLE_MAX);
    expect(r.t.hp).toBe(5000 - 105);
    expect(r.k.def.stats.hp).toBeGreaterThan(105 * 3); // 105 of a 500-HP bar is a clear reward, never a kill
  });

  it('jump cancel: Jump pressed right after the knee connects (even in hit-stop) jumps at once, no waiting for recovery', () => {
    const { w, k, foes: [t] } = setup([{ dx: 40 }]);
    const tick = (input: number) => step(w, { 0: input });
    tick(A); tick(0); tick(UP | A);
    for (let i = 0; i < 40 && !(k.moveId === 'risingKnee' && k.hitTargets.length > 0); i++) tick(0);
    expect(k.moveId).toBe('risingKnee');
    tick(J); // pressed on the connecting tick: latched through hit-stop, the move is left for a jump
    expect(k.state).toBe('jump'); expect(k.moveId).toBeNull(); expect(k.vy).toBeGreaterThan(0);
    expect(t!.state).toBe('fall');
    let hit = false;
    for (let i = 0; i < 40 && !hit; i++) { step(w, { 0: i % 2 === 0 ? A | R : R }); hit = w.events.some((e) => e.type === 'hit' && e.attacker === 0 && e.source === 'jumpAttack'); }
    expect(hit).toBe(true);
  });

  it('the attack3 launch flies too far for the same chase (its job is the payoff, the follow-up is air play)', () => {
    const r = route('attack3');
    expect(r.hits.map((h) => h.source)).toEqual(['attack1', 'attack2', 'attack3']);
  });
});
