import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  Button, addFighter, createWorld, restoreWorld, snapshotWorld, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type CharacterRegistry, type Fighter, type World, type WorldSnapshot,
} from '../src';
import { testChar } from './fixtures';

/**
 * Wren's bow-shot cancels: a projectile fired by a basic with a cancel window (no MP cost) is linked to that move instance;
 * while the very same move is still playing, its hit (blocked or not) is recorded in the owner's hitTargets like a melee
 * hit, so attack1 / attack2 can cancel into Volley (and attack2 into Snare Arrow, Retreat Shot). Nothing else is linked.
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

const D = Button.Defend, A = Button.Attack, J = Button.Jump, DN = Button.Down, R = Button.Right;
const DFA = [D, D | R, D | R | A], DDA = [D, D | DN, D | DN | A], DFJ = [D, D | R, D | R | J];

type Run = { w: World; k: Fighter; t: Fighter; tick: (i: number) => void; played: string[]; dealt: Record<string, number>; foe: number };

function setup(dx = 60, name = 'wren'): Run {
  const w = createWorld(stage, 5);
  const k = addFighter(w, char(name), 0, 0);
  k.x = 300; k.z = 100; k.facing = 1;
  const t = addFighter(w, testChar({ stats: { hp: 5000 } }), 1, 1);
  t.x = k.x + dx; t.z = k.z; t.facing = -1;
  const r: Run = { w, k, t, played: [], dealt: {}, tick: () => {}, foe: 0 };
  r.tick = (input: number) => {
    step(w, { 0: input, 1: r.foe });
    if (k.moveId && r.played[r.played.length - 1] !== k.moveId) r.played.push(k.moveId);
    for (const e of w.events) if (e.type === 'hit' && e.attacker === 0) r.dealt[e.source ?? '?'] = (r.dealt[e.source ?? '?'] ?? 0) + e.damage;
  };
  return r;
}
const until = (r: Run, ok: () => boolean, max = 40) => { for (let i = 0; i < max && !ok(); i++) r.tick(0); };
const connected = (r: Run, id: string) => () => r.k.moveId === id && r.k.hitTargets.length > 0;
const finish = (r: Run, n = 60) => { for (let i = 0; i < n; i++) r.tick(0); };

describe('Wren: bow-shot basics cancel once the arrow connects', () => {
  it('A, D > A: the snap shot connects, Volley cancels attack1 (25 + 3 x 21)', () => {
    const r = setup();
    r.tick(A);
    until(r, connected(r, 'attack1'));
    expect(r.k.hitTargets.map((h) => h.id)).toEqual([r.t.id]);
    for (const f of DFA) r.tick(f);
    finish(r);
    expect(r.played).toEqual(['attack1', 'volley']);
    expect(r.dealt).toEqual({ snapShot: 25, arrow: 63 });
  });

  for (const [label, cmd, special, dealt] of [
    ['D > A Volley', DFA, 'volley', { arrow: 63 }],
    ['D v A Snare Arrow', DDA, 'snareArrow', { snareArrow: 40 }],
    ['D > J Retreat Shot', DFJ, 'retreatShot', { retreatArrow: 55 }],
  ] as const) {
    it(`A A, ${label}: attack2 cancels on the quick shot's hit`, () => {
      const r = setup();
      r.tick(A); r.tick(0); r.tick(A);
      until(r, connected(r, 'attack2'));
      for (const f of cmd) r.tick(f);
      finish(r);
      expect(r.played).toEqual(['attack1', 'attack2', special]);
      expect(r.dealt).toEqual({ snapShot: 25, quickShot: 30, ...dealt });
    });
  }

  it('attack1 cancels into Volley only (its cancel list)', () => {
    const r = setup();
    r.tick(A);
    until(r, connected(r, 'attack1'));
    for (const f of DDA) r.tick(f);
    finish(r, 20);
    expect(r.played).not.toContain('snareArrow');
  });

  it('a whiff does not cancel: the arrow never reaches a far target', () => {
    const r = setup(500);
    r.tick(A);
    until(r, () => r.k.moveId === 'attack1' && r.k.frameIndex >= 2);
    for (const f of DFA) r.tick(f);
    finish(r, 20);
    expect(r.played).toEqual(['attack1']);
    expect(r.dealt).toEqual({});
  });

  it('a blocked arrow counts like a blocked melee hit: the cancel is still open', () => {
    const r = setup();
    r.foe = D; // the dummy holds Defend, facing Wren
    for (let i = 0; i < 20; i++) r.tick(0); // past any parry window
    expect(r.t.state).toBe('defend');
    r.tick(A);
    until(r, connected(r, 'attack1'));
    expect(r.w.events.some((e) => e.type === 'hit' && e.defended)).toBe(true);
    expect(r.t.state).toBe('defend');
    for (const f of DFA) r.tick(f);
    expect(r.played).toEqual(['attack1', 'volley']);
  });

  it('a shot that lands after its move ended (or after the chain moved on) never fills a later move', () => {
    // target out of reach while attack1 plays; chain into attack2, then step the target into the old snap shot's path
    const r = setup(400);
    r.tick(A);
    until(r, () => r.w.projectiles.some((p) => p.defKey === 'snapShot'));
    const snap = r.w.projectiles.find((p) => p.defKey === 'snapShot')!;
    expect(snap.link).toBe(r.k.moveSeq);
    r.tick(A); // queue the chain
    until(r, () => r.k.moveId === 'attack2');
    expect(r.k.frameIndex).toBe(0); // attack2's own shot is not out yet
    expect(r.w.projectiles).toContain(snap);
    snap.age = 0; // direct setup: keep the old shot alive (with real data it expires a tick into attack2)
    r.t.x = snap.x + snap.vx;
    r.tick(0);
    expect(r.dealt.snapShot).toBe(25); // the old shot hit...
    expect(r.k.hitTargets).toEqual([]); // ...but attack2 did not connect
    for (const f of DFA) r.tick(f);
    finish(r, 20);
    expect(r.played).not.toContain('volley');
  });

  it('other projectile moves stay outside: attack3 and the specials fire unlinked shots', () => {
    const r = setup(150);
    r.tick(A); r.tick(0); r.tick(A); until(r, () => r.k.moveId === 'attack2'); r.tick(A);
    until(r, () => r.w.projectiles.some((p) => p.defKey === 'powerShot'));
    expect(r.w.projectiles.find((p) => p.defKey === 'powerShot')!.link).toBe(-1);
    until(r, () => r.dealt.powerShot !== undefined);
    expect(r.k.moveId).toBe('attack3');
    expect(r.k.hitTargets).toEqual([]);
    finish(r);
    for (const f of DFA) r.tick(f);
    until(r, () => r.w.projectiles.some((p) => p.defKey === 'arrow'));
    expect(r.w.projectiles.filter((p) => p.defKey === 'arrow').every((p) => p.link === -1)).toBe(true);
    until(r, () => r.dealt.arrow !== undefined);
    expect(r.k.hitTargets).toEqual([]);
  });

  it('the turret bolt and a thrown wrench are unlinked: Rook is unchanged', () => {
    const r = setup(200, 'rook');
    for (const f of [D, D | DN, D | DN | A]) r.tick(f);
    until(r, () => r.w.projectiles.some((p) => p.defKey === 'bolt'), 60);
    expect(r.w.projectiles.filter((p) => p.defKey === 'bolt').every((p) => p.link === -1)).toBe(true);
  });

  it('data: across the roster only Wren attack1 and attack2 fire linked shots', () => {
    const linked: string[] = [];
    for (const n of readdirSync(new URL('../../data/characters/', import.meta.url)).filter((x) => x.endsWith('.json')).sort()) {
      const d = char(n.replace('.json', ''));
      for (const [id, m] of Object.entries(d.moves)) if (m.cancel && !(m.mpCost ?? 0) && m.frames.some((f) => f.spawn)) linked.push(`${d.id}.${id}`);
    }
    expect(linked).toEqual(['wren.attack1', 'wren.attack2']);
  });

  it('moveSeq and the shot link survive snapshot / restore: the restored world cancels the same way', () => {
    const r = setup(120);
    r.tick(A);
    until(r, () => r.w.projectiles.some((p) => p.defKey === 'snapShot'));
    const snap = snapshotWorld(r.w);
    expect(snap.fighters[0]!.moveSeq).toBe(r.k.moveSeq);
    expect(snap.projectiles.find((p) => p.defKey === 'snapShot')!.link).toBe(r.k.moveSeq);
    const registry: CharacterRegistry = Object.fromEntries(r.w.fighters.map((f) => [f.def.id, f.def]));
    const back = restoreWorld(JSON.parse(JSON.stringify(snap)) as WorldSnapshot, stage, registry);
    const inputs = [0, 0, 0, 0, ...DFA, ...new Array<number>(30).fill(0)];
    for (const i of inputs) { step(r.w, { 0: i }); step(back, { 0: i }); }
    expect(snapshotWorld(back)).toEqual(snapshotWorld(r.w));
  });
});
