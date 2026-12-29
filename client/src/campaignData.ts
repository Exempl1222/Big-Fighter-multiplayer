import { DIFFICULTIES, campaignRegistry, validateCampaign, type CampaignDef, type CharacterRegistry, type Difficulty } from '@bf/shared';
import campaignJson from '../../data/campaign/campaign.json';
import { LOCAL_REGISTRY, STAGE_IDS } from './gameData';

/** data/campaign/campaign.json, validated once. */
export const CAMPAIGN: CampaignDef = (() => {
  const errors = validateCampaign(campaignJson, Object.keys(LOCAL_REGISTRY), STAGE_IDS);
  if (errors.length) throw new Error(`invalid campaign: ${errors.join('; ')}`);
  return campaignJson as unknown as CampaignDef;
})();

/** Boss Rush: the campaign's boss waves alone, and no lives back between the fights. */
export const BOSS_RUSH: CampaignDef = {
  ...CAMPAIGN,
  difficulty: Object.fromEntries(DIFFICULTIES.map((d) => [d, { ...CAMPAIGN.difficulty[d], clearLives: 0 }])) as CampaignDef['difficulty'],
  stages: CAMPAIGN.stages.map((st) => ({ ...st, waves: st.waves.filter((w) => w.bosses?.length) })).filter((st) => st.waves.length > 0)
    .map((st, i, all) => ({ ...st, name: `Boss Rush ${i + 1} / ${all.length}` })),
};
export const runDef = (run: Pick<CampaignRun, 'rush'>): CampaignDef => (run.rush ? BOSS_RUSH : CAMPAIGN);

const bestKey = (run: CampaignRun): string => `bf-rush-${run.difficulty}-${run.picks.length}`;
/** Best Boss Rush time in ticks for this difficulty and number of fighters, or null. Keeps `ticks` when it beats it. */
export function bestRush(run: CampaignRun, ticks?: number): number | null {
  try {
    const best = Number(localStorage.getItem(bestKey(run))) || null;
    if (ticks !== undefined && (best === null || ticks < best)) localStorage.setItem(bestKey(run), String(ticks));
    return best;
  } catch { return null; } // private mode: no record kept
}

/** Every def plus this run's Hollowed bosses. */
export const runRegistry = (difficulty: Difficulty, players: number): CharacterRegistry =>
  campaignRegistry(LOCAL_REGISTRY, CAMPAIGN, difficulty, players);

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
export { DIFFICULTIES };

/** A campaign stage takes 1 to 4 fighters on the players' side (local players plus bot friends). */
export const CAMPAIGN_MAX_SEATS = 4;

/** What a campaign run carries from stage to stage. */
export interface CampaignRun {
  difficulty: Difficulty;
  /** character id per seat: the local players (1 or 2) first, then any bot friends */ picks: string[];
  /** how many of the last picks are bot friends (AI allies on the players' side); undefined = none */ bots?: number;
  /** each bot friend's own lives carried into this stage (-1 = out); undefined = fresh */ botLives?: number[];
  stage: number;
  /** shared lives carried into this stage (undefined = the difficulty's starting lives) */ lives?: number;
  /** enemies KO'd per player so far */ kos: number[];
  /** Boss Rush: bosses only, one set of lives, against the clock */ rush?: boolean;
  /** Boss Rush: ticks fought in the stages before this one */ ticks?: number;
}
