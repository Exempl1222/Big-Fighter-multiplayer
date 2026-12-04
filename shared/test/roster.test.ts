import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateRig, validateCharacter, validateStage, type CharacterDef } from '../src/schema';
import { addFighter, createWorld, step, type World } from '../src/world';
import { Button } from '../src/input';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const rig = rigR.value;
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rig);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
};
const stage = () => {
  const r = validateStage(load('../../data/stages/training-yard.json'));
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
};

/** Attacker (team 0, id 0) at spawn 0 facing right; dummy (team 1, id 1, Kael) placed `dx` px from attacker. */
function duel(attacker: CharacterDef, dx: number): World {
  const w = createWorld(stage(), 1);
  const a = addFighter(w, attacker, 0, 0);
  const d = addFighter(w, char('kael'), 1, 1);
  d.x = a.x + dx; d.z = a.z;
  return w;
}
const run = (w: World, frames: number[], extra = 0) => {
  for (const f of frames) step(w, { 0: f });
  for (let i = 0; i < extra; i++) step(w, {});
};

describe('roster', () => {
  it('kael, brakka and training-yard pass validation', () => {
    expect(validateCharacter(load('../../data/characters/kael.json'), rig).ok).toBe(true);
    expect(validateCharacter(load('../../data/characters/brakka.json'), rig).ok).toBe(true);
    expect(validateStage(load('../../data/stages/training-yard.json')).ok).toBe(true);
    const k = char('kael'), b = char('brakka');
    expect(k.stats.hp).toBe(500);
    expect(b.stats.hp).toBe(600);
    expect(k.commands['D>A']).toBe('galeShot');
    expect(b.commands['DvA']).toBe('groundSlam');
    const s = stage();
    // Ruling R3: spawns 0 and 1 unchanged, six more added for 8-seat online matches
    expect(s.spawns.slice(0, 2)).toEqual([{ x: 400, z: 110 }, { x: 1200, z: 110 }]);
    expect(s.spawns).toHaveLength(8);
    expect(s.crates).toEqual([{ x: 800, z: 60 }, { x: 800, z: 170 }]);
  });

  it('kael D>A (Gale Shot) in a sim costs 50 mp and damages a dummy by 55', () => {
    const k = char('kael');
    const w = duel(k, 60);
    const a = w.fighters[0]!, d = w.fighters[1]!;
    const dmg = k.projectiles!.galeShot!.hit!.damage;
    expect(dmg).toBe(55);
    const mp0 = a.mp, hp0 = d.hp;
    const D = Button.Defend, R = Button.Right, A = Button.Attack;
    run(w, [D, D | R, D | R | A]);
    // right after the cast tick: cost paid (minus at most a few ticks of regen)
    expect(mp0 - a.mp).toBeGreaterThan(50 - 3);
    expect(mp0 - a.mp).toBeLessThanOrEqual(50);
    run(w, [], 20);
    expect(hp0 - d.hp).toBe(dmg);
    expect(a.mp).toBeLessThan(mp0 - 30);
  });

  it('brakka DvA (Ground Slam, 150 mp, 120 dmg) hits a dummy standing 70px behind him', () => {
    const b = char('brakka');
    const w = duel(b, -70);
    const a = w.fighters[0]!, d = w.fighters[1]!;
    const dmg = b.moves.groundSlam!.frames.find((f) => f.hitbox)!.hitbox!.damage;
    expect(dmg).toBe(120);
    const hp0 = d.hp, mp0 = a.mp;
    const D = Button.Defend, Dn = Button.Down, A = Button.Attack;
    run(w, [D, D | Dn, D | Dn | A], 20);
    expect(hp0 - d.hp).toBe(dmg);
    expect(mp0 - a.mp).toBeGreaterThan(100);
  });

  it('attack1-attack2-attack3 chain connects and knocks down, for every fighter', () => {
    for (const name of ['kael', 'brakka', 'morrow', 'vesh', 'tide', 'pyra', 'sable', 'wren', 'rook', 'echo']) {
      const c = char(name);
      expect(c.moves.attack1!.chain).toBe('attack2');
      expect(c.moves.attack2!.chain).toBe('attack3');
      const hb = (m: string) => {
        const f = c.moves[m]!.frames.find((fr) => fr.hitbox || fr.spawn)!;
        return f.hitbox ?? c.projectiles![f.spawn!.projectile]!.hit!;
      };
      expect(hb('attack3').fall).toBeGreaterThanOrEqual(60);
      expect(hb('attack1').fall).toBeLessThan(60);

      // sim: tap attack three times during the chain, dummy ends up knocked down
      const w = duel(c, 40);
      const d = w.fighters[1]!;
      const hp0 = d.hp;
      const A = Button.Attack;
      for (let i = 0; i < 90 && d.state !== 'fall' && d.state !== 'lying'; i++) {
        step(w, { 0: i % 6 === 0 ? A : 0 });
      }
      expect(['fall', 'lying'], name).toContain(d.state);
      const total = (m: string) => c.moves[m]!.frames.reduce((t, f) => t + (f.hitbox?.damage ?? 0)
        + (f.spawn ? c.projectiles![f.spawn.projectile]!.hit?.damage ?? 0 : 0), 0);
      expect(hp0 - d.hp, name).toBe(total('attack1') + total('attack2') + total('attack3'));
    }
  });

  it('brakka basics hit 1.2x as hard as kael over the combo', () => {
    const combo = (c: CharacterDef) => ['attack1', 'attack2', 'attack3'].reduce((t, m) => t + c.moves[m]!.frames.reduce((u, f) => u + (f.hitbox?.damage ?? 0), 0), 0);
    expect(combo(char('brakka'))).toBe(combo(char('kael')) * 1.2);
  });
});
