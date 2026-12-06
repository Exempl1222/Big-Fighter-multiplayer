import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  dataVersion, validateBoss, validateCampaign, validateCharacter, validateRig, validateStage, type CampaignDef, type CharacterRegistry, type StageDef,
} from '@bf/shared';

const DATA = fileURLToPath(new URL('../../data/', import.meta.url));
const read = (rel: string): unknown => JSON.parse(readFileSync(DATA + rel, 'utf8'));
const jsonFiles = (dir: string): string[] => readdirSync(DATA + dir).filter((f) => f.endsWith('.json')).sort();

export interface GameData {
  registry: CharacterRegistry;
  /** Every data/stages/*.json, sorted by id. */
  stages: StageDef[];
  /** Campaign NPCs (data/npcs) and bosses (data/bosses, with their phase defs), by id; never pickable in a lobby. */
  npcs: CharacterRegistry;
  /** data/campaign/campaign.json */
  campaign: CampaignDef;
}

/** Hash the client must match: roster, stages, NPCs and the campaign script. */
export const gameDataVersion = (d: Pick<GameData, 'registry' | 'stages' | 'npcs' | 'campaign'>): number =>
  dataVersion(d.registry, d.stages, { npcs: d.npcs, campaign: d.campaign });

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
  const npcs: CharacterRegistry = {};
  for (const file of jsonFiles('npcs')) {
    const r = validateCharacter(read(`npcs/${file}`), rig.value);
    if (!r.ok) throw new Error(`npc ${file}: ${r.errors.join('; ')}`);
    npcs[r.value.id] = r.value;
  }
  for (const file of jsonFiles('bosses')) {
    const r = validateBoss(read(`bosses/${file}`), rig.value);
    if (!r.ok) throw new Error(`boss ${file}: ${r.errors.join('; ')}`);
    for (const d of r.value) npcs[d.id] = d;
  }
  const campaign = read('campaign/campaign.json');
  const errors = validateCampaign(campaign, [...Object.keys(registry), ...Object.keys(npcs)], stages.map((s) => s.id));
  if (errors.length) throw new Error(`campaign: ${errors.join('; ')}`);
  return { registry, stages, npcs, campaign: campaign as CampaignDef };
}

/** The stage with `id`; throws if there is none (callers pass ids the server already resolved). */
export function stageById(data: Pick<GameData, 'stages'>, id: string): StageDef {
  const s = data.stages.find((x) => x.id === id);
  if (!s) throw new Error(`unknown stage ${id}`);
  return s;
}
