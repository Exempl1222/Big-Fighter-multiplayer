import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { validateRig, validateSkin, type RigDef, type SkinDef } from '../src/schema';
import { skinnedRig, solveRig } from '../src/rig';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigRes = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigRes.ok) throw new Error('invalid rig');
const RIG: RigDef = rigRes.value;
const fighters = readdirSync(new URL('../../data/characters/', import.meta.url)).map((f) => f.replace(/\.json$/, ''));
const npcs = readdirSync(new URL('../../data/npcs/', import.meta.url)).map((f) => `npc-${f.replace(/\.json$/, '')}`);
const bosses = readdirSync(new URL('../../data/bosses/', import.meta.url)).map((f) => f.replace(/\.json$/, ''));

/** Lowest point of any limb end (feet), in rig px above the ground. */
function lowestFoot(rig: RigDef, pose: string): number {
  const t = solveRig(rig, RIG.poses[pose]!, 1, 1);
  let min = Infinity;
  for (const name of ['legBackLower', 'legFrontLower']) {
    const p = t.find((q) => q.name === name)!;
    const len = rig.parts.find((q) => q.name === name)!.length;
    const rad = (p.angle * Math.PI) / 180;
    min = Math.min(min, p.y - len * Math.cos(rad));
  }
  return min;
}

describe('fighter skins', () => {
  it('every fighter, campaign NPC and boss has a skin', () => {
    const skins = readdirSync(new URL('../../data/skins/', import.meta.url)).map((f) => f.replace(/\.json$/, ''));
    expect(skins.sort()).toEqual([...fighters, ...npcs, ...bosses].sort());
  });

  for (const id of [...fighters, ...npcs, ...bosses]) {
    describe(id, () => {
      const json = load(`../../data/skins/${id}.json`);
      const res = validateSkin(json, RIG);
      it('passes validateSkin', () => expect(res.ok ? [] : res.errors).toEqual([]));
      const skin = json as SkinDef;
      it('references images that exist', () => {
        for (const p of Object.values(skin.parts)) {
          expect(existsSync(new URL(`../../assets/characters/${id}/${p.image}.png`, import.meta.url)), p.image).toBe(true);
        }
      });
      it.skipIf(id.startsWith('npc-'))('has gear whose images exist', () => {
        expect(skin.gear?.length).toBeGreaterThanOrEqual(1);
        for (const g of skin.gear ?? []) expect(existsSync(new URL(`../../assets/characters/${id}/${g.image}.png`, import.meta.url)), g.image).toBe(true);
      });
      it('stands on the ground in idle', () => {
        expect(Math.abs(lowestFoot(skinnedRig(RIG, skin), 'idle'))).toBeLessThan(3);
      });
    });
  }

  it('rejects gear on an unknown part', () => {
    const skin = load('../../data/skins/kael.json');
    skin.gear[0].part = 'tail';
    expect(validateSkin(skin, RIG).ok).toBe(false);
  });

  it('rejects a skin missing a part', () => {
    const skin = load('../../data/skins/kael.json');
    delete skin.parts.head;
    const r = validateSkin(skin, RIG);
    expect(r.ok).toBe(false);
  });
});
