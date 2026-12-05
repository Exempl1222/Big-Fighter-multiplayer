import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, CLASSIC_RULES, addFighter, checksumWorld, createWorld, hasStatus, restoreWorld, snapshotWorld, step,
  validateCharacter, validateRig, validateStage, type CharacterDef, type Fighter, type SimEvent, type World, type WorldSnapshot,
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

const D = Button.Defend, A = Button.Attack, J = Button.Jump, R = Button.Right, L = Button.Left, U = Button.Up, DN = Button.Down;
const cmd = (dir: number, end: number) => [D, D | dir, D | dir | end];
const dummy = () => testChar({ stats: { hp: 5000 } });
const of = <T extends SimEvent['type']>(w: World, type: T) => w.events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);

/** Brakka (id 0, x 300, facing right) and a foe (id 1, team 1) `dx` ahead, facing him. */
function duel(foe: CharacterDef, dx: number, w = createWorld(stage, 5)): { w: World; b: Fighter; f: Fighter } {
  const b = addFighter(w, char('brakka'), 0, 0);
  const f = addFighter(w, foe, 1, 1);
  b.x = 300; b.z = 100; b.facing = 1;
  f.x = b.x + dx; f.z = b.z; f.facing = -1;
  return { w, b, f };
}

/** A grabber: D>A reaches for 4 ticks; its throw hits for 50, fall 100. */
const grabber = () => testChar({
  stats: { hp: 5000 },
  moves: {
    ...testChar().moves,
    reach: { frames: [{ ticks: 4, pose: 'grabReach', grab: { x: 0, y: 0, w: 70, h: 100, move: 'toss' } }] },
    toss: { frames: [{ ticks: 2, pose: 'suplexArch' }, { ticks: 4, pose: 'slam', release: { damage: 50, knockback: [4, 6], hitstun: 10, fall: 100 } }] },
  },
  commands: { 'D>A': 'reach' },
});

describe('Brakka super armor', () => {
  it('the four heavy specials have armored wind-ups of 12-16 ticks', () => {
    const c = char('brakka');
    for (const m of ['groundSlam', 'seismicUppercut', 'boulderToss', 'faultLine']) {
      const f0 = c.moves[m]!.frames[0]!;
      expect(f0.armor, m).toBe(true);
      expect(f0.ticks, m).toBeGreaterThanOrEqual(12);
      expect(f0.ticks, m).toBeLessThanOrEqual(16);
    }
  });

  it('a hit on an armored frame deals 75% and hit-stop only; the move goes on and lands', () => {
    const { w, b, f: k } = duel(char('kael'), 40);
    const ins = cmd(DN, A);
    let armorEvents = 0, slamHit = false;
    for (let i = 0; i < 40; i++) {
      step(w, { 0: ins[i] ?? 0, 1: i === 2 ? A : 0 });
      armorEvents += of(w, 'armor').filter((e) => e.id === b.id).length;
      if (of(w, 'hit').some((e) => e.attacker === b.id && e.target === k.id)) slamHit = true;
      if (i === 8) {
        expect(b.hp).toBe(600 - Math.round(25 * 0.75)); // Kael's jab: 25 -> 19
        expect(b.state).toBe('move');
        expect(b.moveId).toBe('groundSlam');
        expect(b.x).toBe(300); // no knockback
        expect(b.fall).toBe(0);
      }
    }
    expect(armorEvents).toBe(1);
    expect(slamHit).toBe(true); // the slam still came out
  });

  it('Stone Skin gives the armor status: knockback, fall, push and statuses are shrugged off while it lasts', () => {
    const pusher = testChar({
      stats: { hp: 5000 },
      moves: { ...testChar().moves, attack1: { frames: [{ ticks: 2, pose: 'punchHit', hitbox: { x: 0, y: 0, w: 60, h: 100, damage: 40, knockback: [8, 8], hitstun: 10, fall: 100, push: 100, status: { kind: 'slow', ticks: 60 } } }, { ticks: 30, pose: 'idle' }] } },
    });
    const { w, b, f } = duel(pusher, 40);
    for (const x of cmd(DN, J)) step(w, { 0: x });
    expect(hasStatus(b, 'armor')).toBe(true);
    expect(hasStatus(b, 'shield')).toBe(false); // the old shield is gone
    for (let i = 0; i < 20; i++) step(w, {}); // the stance move ends; the status stays
    expect(b.state).toBe('idle');
    step(w, { 1: A });
    for (let i = 0; i < 3; i++) step(w, {});
    expect(b.hp).toBe(600 - 30);
    expect(b.state).toBe('idle');
    expect(b.x).toBe(300);
    expect(b.shove).toBe(0);
    expect(hasStatus(b, 'slow')).toBe(false);
    // once it runs out, hits land normally
    for (let i = 0; i < 150; i++) step(w, {});
    expect(hasStatus(b, 'armor')).toBe(false);
    f.x = b.x + 40;
    step(w, { 1: A });
    for (let i = 0; i < 3; i++) step(w, {});
    expect(b.hp).toBe(600 - 30 - 40);
    expect(b.state).toBe('fall');
  });

  it('grabs and throws ignore armor (status and armored frames)', () => {
    // armor status
    {
      const { w, b, f } = duel(grabber(), 50);
      for (const x of cmd(DN, J)) step(w, { 0: x });
      for (let i = 0; i < 20; i++) step(w, {});
      expect(hasStatus(b, 'armor')).toBe(true);
      f.x = b.x + 50;
      for (const x of cmd(L, A)) step(w, { 1: x });
      let held = b.state === 'held';
      for (let i = 0; i < 4 && !held; i++) { step(w, {}); held = b.state === 'held'; }
      expect(held).toBe(true);
      for (let i = 0; i < 10; i++) step(w, {});
      expect(b.hp).toBe(600 - 50);
      expect(['fall', 'lying']).toContain(b.state);
    }
    // armored wind-up frame
    {
      const { w, b } = duel(grabber(), 50);
      const ins = cmd(DN, A), gi = cmd(L, A);
      let held = false;
      for (let i = 0; i < 6; i++) { step(w, { 0: ins[i] ?? 0, 1: gi[i] ?? 0 }); if (b.state === 'held') held = true; }
      expect(held).toBe(true);
      for (let i = 0; i < 10; i++) step(w, {});
      expect(b.hp).toBe(600 - 50);
    }
  });
});

describe('Brakka Mountain Drop: the Avalanche Throw lands with a shockwave', () => {
  /** Brakka runs into foe `t` and throws it; `others` are extra fighters. Returns once the thrown fighter carries the shock. */
  function throwSetup(opts: { tHp?: number; stocks?: number } = {}) {
    const w = createWorld(stage, 9, { ...CLASSIC_RULES, stocks: opts.stocks ?? 1 });
    const { b, f: t } = duel(dummy(), 300, w);
    const e = addFighter(w, dummy(), 1, 1), far = addFighter(w, dummy(), 1, 1), ally = addFighter(w, dummy(), 0, 0);
    for (const x of [e, far, ally]) { x.x = 1500; x.z = 100; }
    if (opts.tHp !== undefined) t.hp = opts.tHp;
    for (const x of [R, 0, R, R, R, R, R]) step(w, { 0: x });
    expect(b.state).toBe('run');
    t.x = b.x + 60;
    const log: SimEvent[] = [];
    for (const x of cmd(U, J)) { step(w, { 0: x }); log.push(...w.events); }
    return { w, b, t, e, far, ally, log };
  }
  const until = (w: World, log: SimEvent[], done: () => boolean, max = 80) => {
    for (let i = 0; i < max && !done(); i++) { step(w, {}); log.push(...w.events); }
  };

  it('hits everyone else on the landing spot, credited to Brakka, never the thrown fighter or his team', () => {
    const { w, b, t, e, far, ally, log } = throwSetup();
    until(w, log, () => t.landingShock !== null);
    expect(t.landingShock).toMatchObject({ by: b.id, landed: false, w: 240, damage: 45 });
    expect(t.state).toBe('fall');
    // stand others around where it will come down
    let sim = { x: t.x, y: t.y, vx: t.vx, vy: t.vy };
    while (sim.y > 0) { sim = { x: sim.x + sim.vx, y: sim.y + sim.vy, vx: sim.vx, vy: sim.vy - 1.2 }; }
    e.x = sim.x + 60; e.z = t.z + 20;
    ally.x = sim.x - 40; ally.z = t.z;
    far.x = sim.x + 400; far.z = t.z;
    until(w, log, () => log.some((x) => x.type === 'quake'));
    const quake = log.find((x): x is Extract<SimEvent, { type: 'quake' }> => x.type === 'quake')!;
    expect(quake).toMatchObject({ type: 'quake', id: b.id, z: t.z });
    expect(t.landingShock).toBeNull();
    expect(t.state).toBe('lying');
    expect(t.hp).toBe(5000 - 90); // the throw only
    expect(e.hp).toBe(5000 - 45);
    expect(['fall', 'lying']).toContain(e.state);
    expect(Math.abs(e.x - quake.x)).toBeLessThanOrEqual(120);
    expect(Math.sign(e.vx)).toBe(Math.sign(e.x - quake.x)); // knocked away from the spot
    expect(far.hp).toBe(5000);
    expect(ally.hp).toBe(5000);
    expect(log.filter((x) => x.type === 'hit' && x.target === e.id)).toMatchObject([{ attacker: b.id, damage: 45, source: 'quake' }]);
    until(w, log, () => false, 60);
    expect(log.filter((x) => x.type === 'quake')).toHaveLength(1); // one shock per throw
  });

  it('a throw that KOs leaves no shock behind; a respawn clears one', () => {
    const { w, t, log } = throwSetup({ tHp: 50, stocks: 2 });
    until(w, log, () => t.state === 'ko');
    expect(t.landingShock).toBeNull();
    t.landingShock = { w: 240, damage: 45, knockback: [3, 8], hitstun: 14, fall: 100, zRange: 60, by: 0, landed: false };
    until(w, log, () => t.state !== 'ko', 200);
    expect(t.state).toBe('jump'); // dropped back in
    expect(t.landingShock).toBeNull();
    until(w, log, () => false, 60);
    expect(log.some((x) => x.type === 'quake')).toBe(false);
  });

  it('snapshot round trip mid-throw (held, then flying with the shock) replays identically', () => {
    const registry = { brakka: char('brakka'), test: dummy() };
    const play = (restoreWhen: 'held' | 'shock' | null): { sum: number; quakes: number } => {
      let { w, t, e } = throwSetup();
      let restored = false, quakes = 0;
      for (let i = 0; i < 90; i++) {
        const ready = restoreWhen === 'held' ? w.fighters[1]!.state === 'held' : restoreWhen === 'shock' ? w.fighters[1]!.landingShock !== null : false;
        if (!restored && ready) {
          w = restoreWorld(JSON.parse(JSON.stringify(snapshotWorld(w))) as WorldSnapshot, stage, registry);
          restored = true;
        }
        if (i === 0) { e = w.fighters[2]!; t = w.fighters[1]!; e.x = t.x + 80; e.z = t.z; }
        step(w, {});
        quakes += w.events.filter((x) => x.type === 'quake').length;
      }
      if (restoreWhen) expect(restored).toBe(true);
      return { sum: checksumWorld(w), quakes };
    };
    const base = play(null);
    expect(base.quakes).toBe(1);
    expect(play('held')).toEqual(base);
    expect(play('shock')).toEqual(base);
  });
});

describe('Brakka Avalanche Rush: Attack out of a run grabs for less MP', () => {
  const runAt = (gap: number, mp: number) => {
    const { w, b, f } = duel(dummy(), 400);
    b.mp = mp;
    for (const x of [R, 0, R, R, R, R, R]) step(w, { 0: x });
    expect(b.state).toBe('run');
    f.x = b.x + gap;
    const mp0 = b.mp;
    step(w, { 0: R | A });
    return { w, b, f, spent: mp0 - b.mp };
  };

  it('with 50 MP the run attack becomes the grab, costs 50 and throws for the Avalanche damage', () => {
    const { w, b, f, spent } = runAt(80, 120);
    expect(b.moveId).toBe('avalancheRush');
    expect(spent).toBeGreaterThan(49); // 50, less this tick's regen
    expect(spent).toBeLessThanOrEqual(50);
    const hp = f.hp;
    for (let i = 0; i < 60; i++) step(w, {});
    expect(hp - f.hp).toBe(90);
    expect(['fall', 'lying', 'getUp']).toContain(f.state);
  });

  it('without the MP it is the normal run attack, and MP is untouched', () => {
    const { b, spent } = runAt(80, 40);
    expect(b.moveId).toBe('runAttack');
    expect(spent).toBeLessThanOrEqual(0);
  });

  it('silenced: the normal run attack', () => {
    const { w, b, f } = duel(dummy(), 400);
    b.mp = 200;
    for (const x of [R, 0, R, R, R, R, R]) step(w, { 0: x });
    b.statuses.push({ kind: 'silence', ticks: 60, amount: 0 });
    f.x = b.x + 80;
    const mp0 = b.mp;
    step(w, { 0: R | A });
    expect(b.moveId).toBe('runAttack');
    expect(b.mp).toBeGreaterThanOrEqual(mp0);
  });
});
