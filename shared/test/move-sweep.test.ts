import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { addFighter, createWorld, step, validateBoss, validateCharacter, validateRig, validateStage, type CharacterDef, type CharacterRegistry } from '../src';
import { applyFrame, startMove } from '../src/fighter';
import { testChar } from './fixtures';

/**
 * Move sweep: every move of every fighter is run once against a dummy standing in reach. Each must end on its own (no stuck move, no
 * fighter left airborne or frozen), reference only poses the rig has, and any move that carries a hitbox, grab or projectile must
 * do something to a dummy in front of it at one of three ranges. A cheap "did anything break" pass over the whole roster.
 */
const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const rig = rigR.value;
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;
const IDS = ['kael', 'brakka', 'morrow', 'vesh', 'tide', 'pyra', 'rook', 'sable', 'wren', 'echo'];
const LOCO = new Set(['idle', 'walk', 'run', 'jump', 'defend', 'hurt', 'fall', 'lying', 'getUp', 'getUpRoll', 'getUpRollBack', 'pick', 'throw']);
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rig);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
};
// bosses: every phase def is swept too; the world gets them and the NPCs, so phases and Royal Decree's summons resolve
const BOSS_DEFS: CharacterDef[] = readdirSync(new URL('../../data/bosses/', import.meta.url)).sort().flatMap((f) => {
  const r = validateBoss(load(`../../data/bosses/${f}`), rig);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
});
const NPC_DEFS: CharacterDef[] = readdirSync(new URL('../../data/npcs/', import.meta.url)).sort().map((f) => {
  const r = validateCharacter(load(`../../data/npcs/${f}`), rig);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
});
const REG: CharacterRegistry = Object.fromEntries([...BOSS_DEFS, ...NPC_DEFS].map((d) => [d.id, d]));

describe('move sweep: every move of every fighter', () => {
  for (const def of [...IDS.map(char), ...BOSS_DEFS]) {
    const id = def.id;
    // a grab's follow-up (avalancheThrow) needs a held foe: the grab move that reaches it is swept instead
    const grabFollowUps = new Set(Object.values(def.moves).flatMap((m) => m.frames.flatMap((f) => (f.grab ? [f.grab.move] : []))));
    for (const [moveId, move] of Object.entries(def.moves)) {
      if (LOCO.has(moveId) || grabFollowUps.has(moveId)) continue;
      it(`${id}.${moveId} runs to the end and does what its data says`, () => {
        const total = move.frames.reduce((n, f) => n + f.ticks, 0);
        const acts = move.frames.some((f) => f.hitbox || f.spawn || f.grab || f.release);
        let didSomething = !acts;
        for (const dx of [50, 130, 260]) {
          const w = createWorld(stage, 7, undefined, REG);
          const me = addFighter(w, def, 0, 0);
          const foe = addFighter(w, testChar({ stats: { hp: 99999 } }), 1, 1);
          me.x = 300; me.z = 100; me.facing = 1; me.mp = 999;
          foe.x = 300 + dx; foe.z = 100; foe.facing = -1;
          startMove(me, moveId);
          applyFrame(w, me); // like the command path: the first frame's effects fire on entry
          let ticks = 0;
          let spawned = false;
          for (; ticks < total * 2 + 120 && (me.state === 'move' || me.y > 0 || me.state === 'jump'); ticks++) {
            step(w, {});
            if (w.projectiles.length > 0 || w.helpers.length > 0) spawned = true;
          }
          for (let i = 0; i < 60; i++) step(w, {}); // let a launched or knocked foe settle, a landing finish
          expect(me.state, `${id}.${moveId} @${dx} ended`).toBe('idle');
          expect(me.moveId, `${id}.${moveId} @${dx} moveId cleared`).toBeNull();
          expect(me.y, `${id}.${moveId} @${dx} landed`).toBe(0);
          for (const f of move.frames) expect(rig.poses[f.pose], `${id}.${moveId} pose ${f.pose}`).toBeDefined();
          if (foe.hp < 99999 || spawned || foe.state !== 'idle') didSomething = true;
          expect(ticks, `${id}.${moveId} duration`).toBeLessThanOrEqual(total * 2 + 120);
        }
        expect(didSomething, `${id}.${moveId} did nothing at 50, 130 or 260 px`).toBe(true);
      });
    }
  }
});
