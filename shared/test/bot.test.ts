import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  BOT_PROFILES, Button, DEFAULT_RULES, RESPAWN_INVULN_TICKS, addFighter, botInput, botTarget, checksumWorld, createBotMind,
  createRng, createWorld, step, validateCharacter, validateRig, validateStage,
  type ArenaRules, type BotDifficulty, type CharacterDef, type World,
} from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const roster: CharacterDef[] = readdirSync(new URL('../../data/characters/', import.meta.url)).sort().map((n) => {
  const r = validateCharacter(load(`../../data/characters/${n}`), rigR.value);
  if (!r.ok) throw new Error(n);
  return r.value;
});
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;

const seedFor = (seed: number, seat: number) => (seed ^ Math.imul(seat + 1, 0x9e3779b1)) >>> 0;

/** Headless match: every seat is a bot. Returns the finished (or timed-out) world. */
function botMatch(seed: number, diffs: BotDifficulty[], rules: ArenaRules, teams = diffs.map((_, i) => i), maxTicks = rules.timeLimitTicks || 9000): World {
  const w = createWorld(stage, seed, rules);
  diffs.forEach((_, i) => addFighter(w, roster[(seed + i) % roster.length]!, teams[i]!, i));
  const minds = diffs.map((d, i) => createBotMind(createRng(seedFor(seed, i)), d));
  while (!w.over && w.tick < maxTicks) {
    const inputs: Record<number, number> = {};
    minds.forEach((m, i) => { inputs[i] = botInput(w, i, m); });
    step(w, inputs);
  }
  return w;
}

describe('bot', () => {
  it('normal is the Phase 2 bot', () => {
    expect(BOT_PROFILES.normal).toMatchObject({ attackPeriod: 6, specialMin: 60, specialSpread: 60, guardChance: 0 });
  });

  it('never touches the world (rng, state) when deciding', () => {
    const w = createWorld(stage, 3, DEFAULT_RULES);
    addFighter(w, roster[0]!, 0, 0); addFighter(w, roster[1]!, 1, 1);
    for (let i = 0; i < 20; i++) step(w, { 0: Button.Right, 1: Button.Left });
    const before = checksumWorld(w);
    const minds = (['easy', 'normal', 'hard'] as const).map((d) => createBotMind(createRng(7), d));
    for (let i = 0; i < 200; i++) for (const m of minds) botInput(w, 1, m);
    expect(checksumWorld(w)).toBe(before);
  });

  it('targets the nearest hittable opponent, skipping KO\'d and respawn-invulnerable ones', () => {
    const w = createWorld(stage, 1, DEFAULT_RULES);
    const me = addFighter(w, roster[0]!, 0, 0);
    const near = addFighter(w, roster[1]!, 1, 1), far = addFighter(w, roster[2]!, 2, 2), mate = addFighter(w, roster[3]!, 0, 3);
    me.x = 400; near.x = 450; far.x = 900; mate.x = 410;
    for (const f of [me, near, far, mate]) f.z = 110;
    expect(botTarget(w, me)).toBe(near);
    near.respawnInvuln = RESPAWN_INVULN_TICKS;
    expect(botTarget(w, me)).toBe(far);
    far.state = 'ko';
    expect(botTarget(w, me)).toBe(near); // only an invulnerable one left: still chase it
    near.state = 'ko';
    expect(botTarget(w, me)).toBeNull();
  });

  it('8 normal bots, 3 stocks, 3 minutes: the match produces a result after at least a minute, the same for the same seed', () => {
    const a = botMatch(11, Array(8).fill('normal'), DEFAULT_RULES);
    expect(a.result).not.toBeNull();
    expect(a.result!.endTick).toBeGreaterThanOrEqual(60 * 30);
    expect(a.result!.endTick).toBeLessThanOrEqual(DEFAULT_RULES.timeLimitTicks);
    expect(a.result!.standings).toHaveLength(8);
    const b = botMatch(11, Array(8).fill('normal'), DEFAULT_RULES);
    expect(b.result).toEqual(a.result);
  });

  it('hard beats easy in most seeded 1v1s', () => {
    const rules: ArenaRules = { ...DEFAULT_RULES, stocks: 2 };
    let hardWins = 0;
    for (let k = 0; k < 20; k++) {
      // each seed twice with the same fighters and spawns, difficulties swapped, so neither spawn nor kit decides it
      const s = (k >> 1) + 1, hardFirst = k % 2 === 0;
      const w = botMatch(s, hardFirst ? ['hard', 'easy'] : ['easy', 'hard'], rules);
      const hardTeam = hardFirst ? 0 : 1;
      if (w.result?.winnerTeam === hardTeam) hardWins++;
    }
    expect(hardWins).toBeGreaterThanOrEqual(14); // 85% over 80 mirrored games; 20 keep the test quick but not flaky
  });
});
