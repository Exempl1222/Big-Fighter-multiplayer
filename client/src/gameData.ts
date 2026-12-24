import { RANDOM_STAGE, dataVersion, validateStage, type CharacterRegistry, type StageDef } from '@bf/shared';
import campaignJson from '../../data/campaign/campaign.json';
import { BOSS_DEFS, NPCS, ROSTER } from './roster';

/** Every playable character by id (the client's copy of the server's registry). */
export const REGISTRY: CharacterRegistry = Object.fromEntries(ROSTER.map((c) => [c.id, c]));

/** NPCs and bosses (with their phase defs), by id: never in the online lobby; the server keeps the same set as `npcs`. */
export const EXTRA_DEFS: CharacterRegistry = Object.fromEntries([...NPCS, ...BOSS_DEFS].map((c) => [c.id, c]));

/** Local versus: the roster, plus bosses (picked for testing) and NPCs (a boss's summons). */
export const LOCAL_REGISTRY: CharacterRegistry = { ...REGISTRY, ...EXTRA_DEFS };

/** Menu order (stages missing here go last, by id). */
export const STAGE_ORDER: readonly string[] = ['training-yard', 'old-market', 'harbour-docks', 'watchtower-road', 'ember-shrine', 'hollow-keep', 'hollow-throne'];

const stageJson = import.meta.glob<unknown>('../../data/stages/*.json', { eager: true, import: 'default' });

/** Every stage, in menu order: the Training Yard first, then the campaign route (data/stages/*.json, validated). */
export const STAGES: readonly StageDef[] = (() => {
  const all = Object.values(stageJson).map((j) => {
    const r = validateStage(j);
    if (!r.ok) throw new Error(`invalid stage: ${r.errors.join('; ')}`);
    return r.value;
  });
  const rank = (id: string) => { const i = STAGE_ORDER.indexOf(id); return i < 0 ? STAGE_ORDER.length : i; };
  return all.sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
})();

export const STAGE_IDS: readonly string[] = STAGES.map((s) => s.id);

/** The stage with `id`, or the first stage for an unknown id. */
export function loadStage(id: string = STAGES[0]!.id): StageDef {
  return STAGES.find((s) => s.id === id) ?? STAGES[0]!;
}

/** Display name of a stage choice ("Random" for RANDOM_STAGE). */
export const stageName = (id: string): string => (id === RANDOM_STAGE ? 'Random' : loadStage(id).name);

/** The next stage choice in menu order, with Random after the last stage (lobby and local stage pickers). */
export function nextStageChoice(id: string, dir: 1 | -1 = 1): string {
  const choices = [...STAGE_IDS, RANDOM_STAGE];
  const i = choices.indexOf(id);
  return choices[((i < 0 ? 0 : i) + dir + choices.length) % choices.length]!;
}

/** Home stage of each fighter (theme decision 2026-12-04: the stage's palette and props come from its fighters' element). */
export const HOME_STAGE: Readonly<Record<string, string>> = {
  kael: 'training-yard', brakka: 'old-market', tide: 'harbour-docks', rook: 'harbour-docks', sable: 'watchtower-road',
  wren: 'watchtower-road', pyra: 'ember-shrine', morrow: 'ember-shrine', vesh: 'hollow-keep', echo: 'hollow-keep',
  malcor: 'hollow-throne',
};

/** Names of the fighters (then bosses) whose home is `stageId`, in roster order. */
export const homeFighters = (stageId: string): string[] => [...ROSTER, ...BOSS_DEFS].filter((c) => HOME_STAGE[c.id] === stageId).map((c) => c.name);

/** Hash of this build's character + stage data. Sent when creating/joining a room; the server refuses a different one. */
export const clientDataVersion = (): number =>
  dataVersion(REGISTRY, STAGES, { npcs: EXTRA_DEFS, campaign: campaignJson });
