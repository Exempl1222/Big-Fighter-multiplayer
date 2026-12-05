import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, addFighter, createWorld, restoreWorld, snapshotWorld, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type World,
} from '../src';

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

/** Echo (id 0, facing right) and `foe` (id 1, facing left) `dx` px ahead on the same depth. */
function duel(foe: string, dx: number): { w: World; e: Fighter; f: Fighter } {
  const w = createWorld(stage, 7);
  const e = addFighter(w, char('echo'), 0, 0);
  const f = addFighter(w, char(foe), 1, 1);
  f.x = e.x + dx; f.z = e.z; f.facing = -1; e.facing = 1;
  return { w, e, f };
}
const run = (w: World, frames: Record<number, number>[]) => { for (const fr of frames) step(w, fr); };
const idle = (n: number) => Array.from({ length: n }, () => ({}));
const as = (id: number, inputs: number[]) => inputs.map((i) => ({ [id]: i }));

describe('Echo: Sample and Playback', () => {
  it('a Gale Shot caught in Sample is played back as Echo\'s own Gale Shot, with Kael\'s numbers', () => {
    const { w, e, f } = duel('kael', 100);
    // Echo opens the sample window while Kael fires into it
    run(w, cmd(R, J).map((x, i) => ({ 0: x, 1: cmd(L, A)[i]! })));
    run(w, idle(30)); // the 24-tick sample move plays out
    expect(e.hp).toBe(e.def.stats.hp);
    expect(e.sample).toEqual({ kind: 'projectile', from: 1, key: 'galeShot' });
    const hp0 = f.hp;
    run(w, as(0, cmd(R, A)));
    run(w, idle(5)); // playback fires after a 4-tick wind-up
    const shot = w.projectiles.find((p) => p.ownerId === 0);
    expect(shot).toMatchObject({ defKey: 'galeShot', defFrom: 1, team: 0 });
    run(w, idle(20));
    expect(hp0 - f.hp).toBe(char('kael').projectiles!.galeShot!.hit!.damage);
    expect(e.sample).not.toBeNull(); // a sample stays until something new replaces it
  });

  it('passive mimic: taking a special stores it, a basic does not', () => {
    const { w, e } = duel('kael', 40);
    run(w, as(1, [A]));
    run(w, idle(15));
    expect(e.hp).toBeLessThan(e.def.stats.hp);
    expect(e.sample).toBeNull(); // a jab is not a special
    w.fighters[1]!.x = e.x + 120;
    run(w, as(1, cmd(L, A)));
    run(w, idle(20));
    expect(e.sample).toEqual({ kind: 'projectile', from: 1, key: 'galeShot' });
  });

  it('a copied strike (Sable\'s Crescent Slash) plays back as a hitbox carrying the copied hit', () => {
    const { w, e, f } = duel('sable', 50);
    f.mp = 300;
    run(w, as(1, cmd(L, A)));
    run(w, idle(40));
    expect(e.sample).toMatchObject({ kind: 'hit', name: 'crescentSlash', element: 'steel' });
    const dmg = e.sample!.kind === 'hit' ? e.sample!.hit.damage : 0;
    expect(dmg).toBeGreaterThan(0);
    // stand Echo up next to Sable, facing it, and play it back
    e.x = f.x - 60; e.facing = 1; e.state = 'idle'; e.y = 0; e.hitstop = 0;
    const hp0 = f.hp;
    run(w, as(0, cmd(R, A)));
    run(w, idle(10));
    expect(hp0 - f.hp).toBe(dmg);
    expect(w.projectiles.filter((p) => p.ownerId === 0)).toHaveLength(0); // a strike, not the fallback bolt
  });

  it('a copied projectile in flight survives a snapshot round trip (its def comes from the fighter it was copied from)', () => {
    const { w, e } = duel('kael', 300);
    e.sample = { kind: 'projectile', from: 1, key: 'galeShot' };
    run(w, as(0, cmd(R, A)));
    run(w, idle(6));
    expect(w.projectiles.some((p) => p.ownerId === 0 && p.defFrom === 1)).toBe(true);
    const registry = { echo: char('echo'), kael: char('kael') };
    const copy = restoreWorld(snapshotWorld(w), stage, registry);
    for (let i = 0; i < 20; i++) { step(w, {}); step(copy, {}); }
    expect(snapshotWorld(copy)).toEqual(snapshotWorld(w));
  });
});

describe('Echo: Echo Clone', () => {
  const clone = (w: World) => w.helpers.find((h) => h.kind === 'clone') as Extract<World['helpers'][number], { kind: 'clone' }> | undefined;

  it('mirrors Echo\'s movement 8 ticks late: she walks right, it walks left', () => {
    const { w } = duel('brakka', 300);
    run(w, as(0, cmd(DN, A)));
    run(w, idle(20));
    const c = clone(w)!;
    const x0 = c.body.x;
    run(w, as(0, Array<number>(8).fill(R)));
    expect(clone(w)!.body.x).toBe(x0); // still playing the idle frames before the delay
    run(w, as(0, Array<number>(10).fill(R)));
    expect(clone(w)!.body.x).toBeLessThan(x0);
  });

  it('can be hit by anyone on the other team and is destroyed without a KO or stock loss', () => {
    const { w, e, f } = duel('kael', 200);
    run(w, as(0, cmd(DN, A)));
    run(w, idle(12));
    // Kael turns to the clone (it stands behind him) and jabs until it breaks
    const events: string[] = [];
    for (let i = 0; i < 400 && clone(w); i++) {
      f.facing = 1; f.x = clone(w)!.body.x - 40; f.z = clone(w)!.body.z;
      step(w, { 1: i % 12 === 0 ? A : 0 });
      for (const ev of w.events) events.push(ev.type);
    }
    expect(clone(w)).toBeUndefined();
    expect(events).toContain('cloneGone');
    expect(events).not.toContain('ko');
    expect(e.stocks).toBe(w.rules.stocks);
    expect(f.stats.kos).toBe(0);
  });

  it('one clone per Echo: casting again replaces it; it vanishes when Echo is KO\'d', () => {
    const { w, e } = duel('brakka', 200);
    run(w, as(0, cmd(DN, A)));
    run(w, idle(25));
    const first = clone(w)!.id;
    e.mp = 300;
    run(w, as(0, cmd(DN, A)));
    run(w, idle(12));
    expect(w.helpers.filter((h) => h.kind === 'clone')).toHaveLength(1);
    expect(clone(w)!.id).not.toBe(first);
    e.state = 'ko';
    step(w, {});
    expect(clone(w)).toBeUndefined();
  });

  it('is a pure clone: it casts her specials 8 ticks after her, from its own MP, credited to Echo at 60%', () => {
    const { w, e } = duel('brakka', 300);
    run(w, as(0, cmd(DN, A)));
    run(w, idle(20));
    const c0 = clone(w)!;
    expect(c0.body.mp).toBeGreaterThan(100); // starts with Echo's MP (after paying for the clone)
    const mp0 = c0.body.mp;
    // Echo fires Playback (nothing sampled: the Feedback bolt), out of reach of Brakka 300 px away; the clone, standing
    // next to Brakka, mirrors it 8 ticks later and its bolt lands at once
    const b = w.fighters[1]!;
    const hits: { attacker: number; source?: string; damage: number }[] = [];
    for (const f of [...cmd(R, A), ...Array<number>(20).fill(0)]) {
      step(w, { 0: f });
      for (const ev of w.events) if (ev.type === 'hit') hits.push(ev);
    }
    expect(hits).toEqual([{ ...hits[0], attacker: 0, source: 'feedback', damage: Math.round(40 * 0.6) }]);
    expect(b.hp).toBe(b.def.stats.hp - 24);
    expect(clone(w)!.body.mp).toBeLessThan(mp0); // it paid for its own cast
    expect(e.sample).toBeNull();
  });

  it('plays back what Echo holds, cannot clone itself, and survives a snapshot round trip', () => {
    const { w, e } = duel('brakka', 300);
    e.sample = { kind: 'projectile', from: 1, key: 'boulder' };
    run(w, as(0, cmd(DN, A)));
    run(w, idle(20));
    expect(clone(w)!.body.sample).toEqual(e.sample);
    e.mp = 300;
    run(w, as(0, cmd(DN, A)));
    run(w, idle(30)); // Echo recasts (replacing the clone); the new clone's mirrored DvA must not spawn a third
    expect(w.helpers.filter((h) => h.kind === 'clone')).toHaveLength(1);
    run(w, as(0, cmd(R, A)));
    run(w, idle(10));
    expect(w.projectiles.filter((p) => p.ownerId === 0 && p.defKey === 'boulder' && p.defFrom === 1).length).toBeGreaterThanOrEqual(1);
    const copy = restoreWorld(snapshotWorld(w), stage, { echo: char('echo'), brakka: char('brakka') });
    for (let i = 0; i < 30; i++) { step(w, {}); step(copy, {}); }
    expect(snapshotWorld(copy)).toEqual(snapshotWorld(w));
  });
});

describe('Echo: Sample arms a ward (no timing window)', () => {
  const ward = (e: Fighter) => e.statuses.find((s) => s.kind === 'ward');

  it('the ward outlasts the cast and catches a special fired well after it, unharmed', () => {
    const { w, e } = duel('kael', 150);
    run(w, as(0, cmd(R, J)));
    run(w, idle(60)); // the cast is long over
    expect(e.state).toBe('idle');
    expect(ward(e)).toBeDefined();
    run(w, as(1, cmd(L, A)));
    run(w, idle(25));
    expect(e.hp).toBe(e.def.stats.hp);
    expect(e.sample).toEqual({ kind: 'projectile', from: 1, key: 'galeShot' });
    expect(ward(e)).toBeUndefined(); // spent on the catch
  });

  it('catches once: the next special lands as normal', () => {
    const { w, e, f } = duel('kael', 150);
    f.mp = 300;
    run(w, as(0, cmd(R, J)));
    run(w, idle(10));
    run(w, as(1, cmd(L, A)));
    run(w, idle(25));
    expect(e.hp).toBe(e.def.stats.hp);
    run(w, as(1, cmd(L, A)));
    run(w, idle(25));
    expect(e.hp).toBeLessThan(e.def.stats.hp);
  });

  it('a basic attack hurts and does not spend the ward', () => {
    const { w, e } = duel('kael', 40);
    run(w, as(0, cmd(R, J)));
    run(w, idle(15));
    run(w, as(1, [A]));
    run(w, idle(10));
    expect(e.hp).toBeLessThan(e.def.stats.hp);
    expect(ward(e)).toBeDefined();
  });

  it('runs out after 5 seconds', () => {
    const { w, e } = duel('kael', 400);
    run(w, as(0, cmd(R, J)));
    run(w, idle(140));
    expect(ward(e)).toBeDefined();
    run(w, idle(20));
    expect(ward(e)).toBeUndefined();
  });
});
