import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, MP_MAX, addFighter, checksumWorld, createWorld, restoreWorld, snapshotWorld, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type CharacterRegistry, type Fighter, type Helper, type World, type WorldSnapshot,
} from '../src';
import { testChar } from './fixtures';

/** Rook's second turret: up to turret.maxActive (2) live per owner, a third replaces the oldest; Overclock and Recall act on all. */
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

const D = Button.Defend, A = Button.Attack, DN = Button.Down, UP = Button.Up, R = Button.Right;
const DVA = [D, D | DN, D | DN | A], D_A = [D, D | R, D | R | A], DUA = [D, D | UP, D | UP | A];
type Turret = Extract<Helper, { kind: 'turret' }>;
const turrets = (w: World, owner = 0): Turret[] => w.helpers.filter((h): h is Turret => h.kind === 'turret' && h.ownerId === owner);

function setup(def: CharacterDef = char('rook')): { w: World; k: Fighter; t: Fighter; tick: (input: number) => void; cast: (cmd: number[]) => void } {
  const w = createWorld(stage, 7);
  const k = addFighter(w, def, 0, 0);
  k.x = 300; k.z = 100; k.facing = 1;
  const t = addFighter(w, testChar({ stats: { hp: 5000 } }), 1, 1);
  t.x = 700; t.z = 100; t.facing = -1;
  const tick = (input: number) => step(w, { 0: input });
  const cast = (cmd: number[]) => { for (const f of cmd) tick(f); for (let i = 0; i < 40 && k.moveId !== null; i++) tick(0); tick(0); };
  return { w, k, t, tick, cast };
}

describe('Rook: two turrets', () => {
  it('data: up to 2 turrets, each a 150-MP signature (two turrets spend the whole bar)', () => {
    const d = char('rook');
    expect(d.turret).toMatchObject({ maxActive: 2, ttl: 300, fireEvery: 20 });
    expect(d.moves.deployTurret!.mpCost).toBe(MP_MAX / 2);
    expect(d.moves.recall!.frames.find((f) => f.helper)!.refundMp).toBe(40);
  });

  it('a second deploy keeps the first turret; both stand and both shoot', () => {
    const { w, k, tick, cast } = setup();
    cast(DVA);
    k.x += 60; // step aside so the second turret stands elsewhere
    cast(DVA);
    expect(k.mp).toBeLessThan(MP_MAX / 2); // paid twice
    const ts = turrets(w);
    expect(ts).toHaveLength(2);
    expect(ts[0]!.x).not.toBe(ts[1]!.x);
    const shooters = new Set<string>();
    for (let i = 0; i < 40; i++) {
      tick(0);
      for (const p of w.projectiles) if (p.defKey === 'bolt') shooters.add(`${p.x - p.vx * p.age},${p.z}`); // where it was fired from
    }
    expect(shooters.size).toBe(2);
  });

  it('a third deploy replaces the oldest turret (lowest id), like projectile maxActive', () => {
    const { w, k, cast } = setup();
    cast(DVA); cast(DVA);
    const [first, second] = turrets(w).map((h) => h.id);
    k.mp = MP_MAX;
    cast(DVA);
    const ids = turrets(w).map((h) => h.id);
    expect(ids).toHaveLength(2);
    expect(ids).not.toContain(first);
    expect(ids[0]).toBe(second);
    expect(ids[1]).toBeGreaterThan(second!);
  });

  it('without maxActive a turret def keeps one turret: a new deploy replaces the old', () => {
    const def = char('rook');
    const one: CharacterDef = { ...def, turret: { ...def.turret!, maxActive: undefined } };
    const { w, cast } = setup(one);
    cast(DVA);
    const first = turrets(w)[0]!.id;
    cast(DVA);
    expect(turrets(w).map((h) => h.id)).toHaveLength(1);
    expect(turrets(w)[0]!.id).not.toBe(first);
  });

  it('Overclock refreshes both turrets', () => {
    const { w, k, tick, cast } = setup();
    cast(DVA); cast(DVA);
    k.mp = MP_MAX;
    for (const f of D_A) tick(f);
    expect(k.moveId).toBe('overclock');
    const ts = turrets(w);
    expect(ts).toHaveLength(2);
    // set on the cast tick, then the same tick's turret update counts one off
    for (const t of ts) expect(t.overclockLeft).toBe(char('rook').turret!.overclockTicks - 1);
  });

  it('Recall picks up both turrets and refunds 40 MP per turret (capped at MP_MAX)', () => {
    const { w, k, tick, cast } = setup();
    cast(DVA); cast(DVA);
    const recall = (mp: number) => { tick(DUA[0]!); tick(DUA[1]!); k.mp = mp; tick(DUA[2]!); expect(k.moveId).toBe('recall'); };
    recall(0);
    expect(turrets(w)).toHaveLength(0);
    expect(k.mp).toBe(80 + 0.5); // 40 per turret, plus one tick of regen
    // one turret: 40; near full: capped
    cast([0]); k.mp = MP_MAX; cast(DVA);
    recall(10);
    expect(k.mp).toBe(50 + 0.5);
    cast([0]); k.mp = MP_MAX; cast(DVA); cast(DVA);
    recall(MP_MAX - 30);
    expect(k.mp).toBe(MP_MAX);
  });

  it('an enemy EMP removes both turrets when they are in range', () => {
    const { w, k, t, cast } = setup();
    cast(DVA); cast(DVA);
    expect(turrets(w)).toHaveLength(2);
    // a second Rook on the other team bursts next to them
    const foe = addFighter(w, char('rook'), 1, 1);
    foe.x = k.x + 40; foe.z = k.z + 60; foe.facing = -1; t.x = 1200; // off the bolts' lane (z), inside the EMP range
    for (const f of [D, D | UP, D | UP | Button.Jump]) step(w, { 0: 0, [foe.id]: f });
    for (let i = 0; i < 20; i++) step(w, {});
    expect(turrets(w)).toHaveLength(0);
  });

  it('two turrets are deterministic and survive snapshot / restore', () => {
    const run = () => {
      const s = setup();
      s.cast(DVA); s.k.x += 80; s.cast(DVA);
      return s;
    };
    const a = run(), b = run();
    expect(turrets(a.w)).toHaveLength(2);
    expect(checksumWorld(a.w)).toBe(checksumWorld(b.w));
    const registry: CharacterRegistry = Object.fromEntries(a.w.fighters.map((f) => [f.def.id, f.def]));
    const snap = snapshotWorld(a.w);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
    expect(snap.helpers.filter((h) => h.kind === 'turret')).toHaveLength(2);
    const r = restoreWorld(JSON.parse(JSON.stringify(snap)) as WorldSnapshot, stage, registry);
    for (let i = 0; i < 200; i++) {
      const input = i === 30 ? D : i === 31 ? D | R : i === 32 ? D | R | A : 0; // overclock both mid-run
      step(a.w, { 0: input }); step(r, { 0: input }); step(b.w, { 0: input });
    }
    expect(snapshotWorld(r)).toEqual(snapshotWorld(a.w));
    expect(checksumWorld(b.w)).toBe(checksumWorld(a.w));
  });
});
