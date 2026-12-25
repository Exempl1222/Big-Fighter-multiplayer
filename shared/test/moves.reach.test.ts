import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { BASIC_HITBOXES, ITEM_MOVES, SIGNATURE_REACH, SPEAR_HITBOXES, validateCharacter, validateRig, type CharacterDef } from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rig = validateRig(load('../../data/rigs/humanoid.json'));
if (!rig.ok) throw new Error('rig');
const all: CharacterDef[] = ['characters', 'npcs'].flatMap((dir) => readdirSync(new URL(`../../data/${dir}/`, import.meta.url)).map((n) => {
  const r = validateCharacter(load(`../../data/${dir}/${n}`), rig.value);
  if (!r.ok) throw new Error(n);
  return r.value;
}));
const reach = (h: { x: number; w: number }) => h.x + h.w;

describe('basic attack reach', () => {
  it('every fighter (roster and NPCs) shares the same basic hitboxes; a signature weapon adds a little reach', () => {
    for (const def of all) {
      if (def.weapon?.kind === 'spear') continue; // its own boxes, below
      const bonus = def.weapon ? SIGNATURE_REACH[def.weapon.kind] : 0;
      for (const [id, box] of Object.entries(BASIC_HITBOXES)) {
        for (const fr of def.moves[id]?.frames ?? []) {
          if (!fr.hitbox) continue;
          const { x, y, w, h } = fr.hitbox;
          expect({ x, y, w, h }, `${def.id}.${id}`).toEqual({ ...box, w: box.w + bonus });
        }
      }
    }
  });

  it('only the Lancer has the spear boxes: longer and thinner than a staff, for every basic', () => {
    const spears = all.filter((d) => d.weapon?.kind === 'spear');
    expect(spears.map((d) => d.id)).toEqual(['npc-lancer']);
    for (const [id, box] of Object.entries(BASIC_HITBOXES)) {
      const { x, y, w, h } = spears[0]!.moves[id]!.frames.find((f) => f.hitbox)!.hitbox!;
      expect({ x, y, w, h }, id).toEqual(SPEAR_HITBOXES[id]);
      expect(reach({ x, w }), id).toBeGreaterThan(reach(box) + SIGNATURE_REACH.staff);
      expect(h, id).toBeLessThan(box.h);
    }
  });

  it('per-fighter damage is kept', () => {
    const dmg = new Set(all.map((d) => d.moves.attack1?.frames.find((f) => f.hitbox)?.hitbox?.damage).filter((n) => n !== undefined));
    expect(dmg.size).toBeGreaterThan(1);
  });

  it('a picked-up weapon reaches further than bare hands, but only somewhat (at most 2x)', () => {
    const bare = Math.max(...Object.values(BASIC_HITBOXES).map(reach));
    const base = reach(BASIC_HITBOXES.attack1!);
    for (const [id, m] of Object.entries(ITEM_MOVES)) for (const fr of m.frames) {
      if (!fr.hitbox) continue;
      expect(reach(fr.hitbox), id).toBeGreaterThanOrEqual(base);
      expect(reach(fr.hitbox), id).toBeLessThanOrEqual(2 * bare);
    }
  });
});
