import { DIFFICULTIES, campaignRegistry, validateCampaign, type CampaignDef, type CharacterRegistry, type Difficulty } from '@bf/shared';
import campaignJson from '../../data/campaign/campaign.json';
import { STAGE_IDS } from './gameData';
import { NPCS, ROSTER } from './roster';

/** Roster + campaign NPCs (Hollowed bosses are added per run by campaignRegistry). */
export const CAMPAIGN_BASE: CharacterRegistry = Object.fromEntries([...ROSTER, ...NPCS].map((c) => [c.id, c]));

/** data/campaign/campaign.json, validated once. */
export const CAMPAIGN: CampaignDef = (() => {
  const errors = validateCampaign(campaignJson, Object.keys(CAMPAIGN_BASE), STAGE_IDS);
  if (errors.length) throw new Error(`invalid campaign: ${errors.join('; ')}`);
  return campaignJson as unknown as CampaignDef;
})();

export const runRegistry = (difficulty: Difficulty, players: number): CharacterRegistry =>
  campaignRegistry(CAMPAIGN_BASE, CAMPAIGN, difficulty, players);

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
export { DIFFICULTIES };

/** What a campaign run carries from stage to stage. */
export interface CampaignRun {
  difficulty: Difficulty;
  /** character id per local player (1 or 2) */ picks: string[];
  stage: number;
  /** shared lives carried into this stage (undefined = the difficulty's starting lives) */ lives?: number;
  /** enemies KO'd per player so far */ kos: number[];
}
