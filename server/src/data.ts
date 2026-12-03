import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateCharacter, validateRig, validateStage, type CharacterRegistry, type StageDef } from '@bf/shared';

const DATA = fileURLToPath(new URL('../../data/', import.meta.url));
const read = (rel: string): unknown => JSON.parse(readFileSync(DATA + rel, 'utf8'));

/** Loads and validates the rig, every data/characters/*.json and the stage. Throws with all errors on invalid data. */
export function loadGameData(stageId = 'training-yard'): { registry: CharacterRegistry; stage: StageDef } {
  const rig = validateRig(read('rigs/humanoid.json'));
  if (!rig.ok) throw new Error(`rig: ${rig.errors.join('; ')}`);
  const registry: CharacterRegistry = {};
  for (const file of readdirSync(DATA + 'characters').filter((f) => f.endsWith('.json')).sort()) {
    const r = validateCharacter(read(`characters/${file}`), rig.value);
    if (!r.ok) throw new Error(`${file}: ${r.errors.join('; ')}`);
    registry[r.value.id] = r.value;
  }
  const st = validateStage(read(`stages/${stageId}.json`));
  if (!st.ok) throw new Error(`stage ${stageId}: ${st.errors.join('; ')}`);
  return { registry, stage: st.value };
}
