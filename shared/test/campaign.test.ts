import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  botInput, campaignRegistry, checksumWorld, createBotMind, createCampaignWorld, createRng, restoreWorld, snapshotWorld, step,
  validateCampaign, validateCharacter, validateRig, validateStage,
  type BotMind, type CampaignDef, type CharacterDef, type CharacterRegistry, type Difficulty, type StageDef, type World,
} from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig');
const chars = (dir: string): CharacterDef[] => readdirSync(new URL(`../../data/${dir}/`, import.meta.url)).sort().map((n) => {
  const r = validateCharacter(load(`../../data/${dir}/${n}`), rigR.value);
  if (!r.ok) throw new Error(`${dir}/${n}: ${r.errors.join('; ')}`);
  return r.value;
});
const roster = chars('characters');
const npcs = chars('npcs');
const base: CharacterRegistry = Object.fromEntries([...roster, ...npcs].map((c) => [c.id, c]));
const stages: StageDef[] = readdirSync(new URL('../../data/stages/', import.meta.url)).map((n) => {
  const r = validateStage(load(`../../data/stages/${n}`));
  if (!r.ok) throw new Error(n);
  return r.value;
});
const def = load('../../data/campaign/campaign.json') as CampaignDef;

function world(stage: number, difficulty: Difficulty, players: string[], seed = 5, lives?: number): World {
  const registry = campaignRegistry(base, def, difficulty, players.length);
  const st = def.stages[stage]!;
  return createCampaignWorld({ def, stage, difficulty, players, registry, stageDef: stages.find((s) => s.id === st.stage)!, seed, ...(lives === undefined ? {} : { lives }) });
}

describe('campaign data', () => {
  it('npc characters and campaign.json are valid', () => {
    expect(npcs.map((n) => n.id)).toEqual(['npc-bruiser', 'npc-duelist', 'npc-lancer', 'npc-marksman', 'npc-scrapper']);
    expect(validateCampaign(def, Object.keys(base), stages.map((s) => s.id))).toEqual([]);
  });
  it('Hollowed bosses get roster HP x 1.5, scaled by difficulty and players', () => {
    expect(campaignRegistry(base, def, 'normal', 1)['hollow-brakka']!.stats.hp).toBe(900);
    expect(campaignRegistry(base, def, 'normal', 2)['hollow-brakka']!.stats.hp).toBe(1440);
    expect(campaignRegistry(base, def, 'easy', 1)['hollow-brakka']!.stats.hp).toBe(720);
  });
});

describe('campaign director', () => {
  it('runs intro, waves with co-op scaled counts, then the boss', () => {
    const w = world(0, 'normal', ['kael', 'pyra']);
    expect(w.campaign!.waves[0]!.spawn).toHaveLength(5); // ceil(3 x 1.5)
    expect(w.campaign!.lives).toBe(3);
    // nobody fights back: players stand still, enemies arrive one per SPAWN_GAP
    for (let i = 0; i < 61; i++) step(w, {});
    expect(w.campaign!.phase).toBe('fight');
    expect(w.campaign!.wave).toBe(0);
    for (let i = 0; i < 80; i++) step(w, {});
    expect(w.fighters.filter((f) => f.team === 1).length).toBe(5);
    expect(w.fighters.filter((f) => f.team === 1).every((f) => f.ai !== null && f.def.id === 'npc-scrapper')).toBe(true);
  });

  it('players share lives; the stage fails when every player is out', () => {
    const w = world(0, 'normal', ['kael'], 3, 0);
    w.fighters[0]!.hp = 1;
    for (let i = 0; i < 3000 && !w.over; i++) step(w, {});
    expect(w.over).toBe(true);
    expect(w.campaign!.outcome).toBe('failed');
  });

  it('is deterministic through snapshot and restore mid-wave', () => {
    const a = world(1, 'normal', ['brakka', 'tide']);
    for (let i = 0; i < 400; i++) step(a, { 0: i % 7 === 0 ? 8 : 2, 1: i % 5 === 0 ? 8 : 1 });
    const reg = campaignRegistry(base, def, 'normal', 2);
    const b = restoreWorld(snapshotWorld(a), a.stage, reg);
    for (let i = 0; i < 300; i++) {
      const inp = { 0: i % 3 === 0 ? 8 : 0, 1: 1 };
      step(a, inp); step(b, inp);
    }
    expect(checksumWorld(b)).toBe(checksumWorld(a));
  });

  for (const stage of [0, 1, 2]) {
    it(`stage ${stage + 1} is clearable solo by a strong player (hard bot on easy)`, () => {
      const w = world(stage, 'easy', [['kael', 'brakka', 'sable'][stage]!], 11, 99);
      const p = w.fighters[0]!;
      for (let i = 0; i < 30 * 60 * 12 && !w.over; i++) step(w, { 0: playerInput(w) });
      expect(w.campaign!.outcome, `stage ${stage + 1} at wave ${w.campaign!.wave} lives ${w.campaign!.lives}`).toBe('clear');
      expect(p.stats.kos).toBeGreaterThan(0);
    }, 60000);
  }
});

/** Drive player 0 with the hard arena bot from outside the sim (as a seat bot would), so it still counts as a player. */
const minds = new WeakMap<World, BotMind>();
function playerInput(w: World): number {
  let m = minds.get(w);
  if (!m) { m = createBotMind(createRng(42), 'hard'); m.profile = { ...m.profile, useItems: true }; minds.set(w, m); }
  return botInput(w, 0, m);
}
