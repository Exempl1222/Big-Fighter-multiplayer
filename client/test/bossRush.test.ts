import { describe, expect, it } from 'vitest';
import { createCampaignWorld, step, validateCampaign } from '@bf/shared';
import { BOSS_RUSH, CAMPAIGN, runRegistry } from '../src/campaignData';
import { LOCAL_REGISTRY, STAGE_IDS, loadStage } from '../src/gameData';

const bosses = (def: typeof CAMPAIGN) => def.stages.flatMap((s) => s.waves.flatMap((w) => w.bosses ?? []));

describe('boss rush', () => {
  it('is every campaign boss in order, nothing else, and no lives back', () => {
    expect(validateCampaign(BOSS_RUSH, Object.keys(LOCAL_REGISTRY), STAGE_IDS)).toEqual([]);
    expect(bosses(BOSS_RUSH)).toEqual(bosses(CAMPAIGN));
    expect(BOSS_RUSH.stages.flatMap((s) => s.waves.flatMap((w) => w.enemies ?? []))).toEqual([]);
    expect(BOSS_RUSH.difficulty.normal).toEqual({ ...CAMPAIGN.difficulty.normal, clearLives: 0 });
  });

  it('starts each stage with its boss', () => {
    BOSS_RUSH.stages.forEach((st, stage) => {
      const w = createCampaignWorld({ def: BOSS_RUSH, stage, difficulty: 'normal', players: ['kael'], registry: runRegistry('normal', 1), stageDef: loadStage(st.stage), seed: 3 });
      for (let i = 0; i < 200 && w.campaign!.bossIds.length === 0; i++) step(w, {});
      expect(w.campaign!.bossIds.length, st.name).toBeGreaterThan(0);
    });
  });
});
