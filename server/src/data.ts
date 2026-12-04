import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateCharacter, validateRig, validateStage, type CharacterRegistry, type StageDef } from '@bf/shared';

const DATA = fileURLToPath(new URL('../../data/', import.meta.url));
const read = (rel: string): unknown => JSON.parse(readFileSync(DATA + rel, 'utf8'));
const jsonFiles = (dir: string): string[] => readdirSync(DATA + dir).filter((f) => f.endsWith('.json')).sort();

export interface GameData {
  registry: CharacterRegistry;
  /** Every data/stages/*.json, sorted by id. */
  stages: StageDef[];
}

/** Loads and validates the rig, every character and every stage. Throws with all errors on invalid data. */
export function loadGameData(): GameData {
  const rig = validateRig(read('rigs/humanoid.json'));
  if (!rig.ok) throw new Error(`rig: ${rig.errors.join('; ')}`);
  const registry: CharacterRegistry = {};
  for (const file of jsonFiles('characters')) {
    const r = validateCharacter(read(`characters/${file}`), rig.value);
    if (!r.ok) throw new Error(`${file}: ${r.errors.join('; ')}`);
    registry[r.value.id] = r.value;
  }
  const stages = jsonFiles('stages').map((file) => {
    const st = validateStage(read(`stages/${file}`));
    if (!st.ok) throw new Error(`stage ${file}: ${st.errors.join('; ')}`);
    return st.value;
  });
  return { registry, stages };
}

/** The stage with `id`; throws if there is none (callers pass ids the server already resolved). */
export function stageById(data: Pick<GameData, 'stages'>, id: string): StageDef {
  const s = data.stages.find((x) => x.id === id);
  if (!s) throw new Error(`unknown stage ${id}`);
  return s;
}
