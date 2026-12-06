import { DIFFICULTIES, campaignRegistry, validateCampaign, type CampaignDef, type CharacterRegistry, type Difficulty } from '@bf/shared';
import campaignJson from '../../data/campaign/campaign.json';
import { STAGE_IDS } from './gameData';
import { BOSS_DEFS, NPCS, ROSTER } from './roster';

/** Roster + campaign NPCs + bosses (Hollowed bosses are added per run by campaignRegistry). */
export const CAMPAIGN_BASE: CharacterRegistry = Object.fromEntries([...ROSTER, ...NPCS, ...BOSS_DEFS].map((c) => [c.id, c]));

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
/** A campaign stage takes 1 to 4 fighters on the players' side (local players plus bot friends). */
export const CAMPAIGN_MAX_SEATS = 4;

export interface CampaignRun {
  difficulty: Difficulty;
  /** character id per seat: the local players (1 or 2) first, then any bot friends */ picks: string[];
  /** how many of the last picks are bot friends (AI allies on the players' side); undefined = none */ bots?: number;
  /** each bot friend's own lives carried into this stage (-1 = out); undefined = fresh */ botLives?: number[];
  stage: number;
  /** shared lives carried into this stage (undefined = the difficulty's starting lives) */ lives?: number;
  /** enemies KO'd per player so far */ kos: number[];
}
