import { describe, expect, it } from 'vitest';
import { step } from '@bf/shared';
import { createCampaignWorld } from '@bf/shared';
import { CAMPAIGN, runRegistry } from '../src/campaignData';
import { loadStage } from '../src/gameData';
import { framesFor } from '../src/render/frames';
import { BEATS, entranceAt, entranceOf } from '../src/render/entrance';

const stage = CAMPAIGN.stages.findIndex((s) => s.entrance);
const make = () => createCampaignWorld({ def: CAMPAIGN, stage, difficulty: 'normal', players: ['kael'], registry: runRegistry('normal', 1), stageDef: loadStage(CAMPAIGN.stages[stage]!.stage), seed: 7 });

describe('boss entrance (Stage 6)', () => {
  it('has a sprite for every beat and is over before the fight starts', () => {
    const { ticks, z } = CAMPAIGN.stages[stage]!.entrance!;
    expect(ticks).toBeGreaterThan(BEATS.stand);
    for (let t = 0; t <= ticks; t++) expect(framesFor('malcor')!.poses[entranceAt(t, z).pose], `tick ${t}`).toBeDefined();
    expect(entranceAt(ticks, z)).toMatchObject({ pose: 'idle', y: 0, z });
  });

  it('shows during the intro, then the boss stands where he landed, facing the player', () => {
    const w = make();
    const e = w.campaign!.entrance!;
    expect(entranceOf(w)).toMatchObject({ boss: 'malcor', t: 0 });
    for (let i = 0; i < e.ticks; i++) { expect(entranceOf(w)).not.toBeNull(); expect(w.fighters).toHaveLength(1); step(w, {}); }
    expect(entranceOf(w)).toBeNull();
    const boss = w.fighters[1]!;
    expect(boss.def.id).toBe('malcor');
    expect(Math.abs(boss.x - e.x)).toBeLessThan(12);
    expect(Math.abs(boss.z - e.z)).toBeLessThan(12);
    expect(boss.facing).toBe(w.fighters[0]!.x < boss.x ? -1 : 1);
  });
});
