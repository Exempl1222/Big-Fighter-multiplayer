import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BOT_PROFILES, createAiState, createWorld, spawnFighter, step, validateCharacter, validateRig, validateStage, type BotProfile } from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const stage = validateStage(load('../../data/stages/training-yard.json')), rig = validateRig(load('../../data/rigs/humanoid.json'));
if (!stage.ok || !rig.ok) throw new Error('data');
const lancer = validateCharacter(load('../../data/npcs/lancer.json'), rig.value), kael = validateCharacter(load('../../data/characters/kael.json'), rig.value);
if (!lancer.ok || !kael.ok) throw new Error('characters');
const base: BotProfile = { ...BOT_PROFILES.normal, attackPeriod: 8, specialMin: 90, specialSpread: 90, branchChance: 0, cancelChance: 0, chaseChance: 0, reaction: 12, useItems: false };

/** One Lancer against a Kael who stands still: how far away each move starts, and which moves land. */
function fight(p: BotProfile, seed: number, ticks = 900) {
  const w = createWorld(stage.ok ? stage.value : (undefined as never), seed);
  const l = spawnFighter(w, lancer.ok ? lancer.value : (undefined as never), 1, 200, 100, 1, createAiState(seed, p));
  const foe = spawnFighter(w, kael.ok ? kael.value : (undefined as never), 0, 700, 100, 1);
  const starts: { move: string; dist: number }[] = [], landed = new Set<string>();
  let prev: string | null = null;
  for (let i = 0; i < ticks; i++) {
    foe.hp = foe.def.stats.hp;
    step(w, {});
    if (l.moveId !== prev && l.moveId) starts.push({ move: l.moveId, dist: Math.abs(foe.x - l.x) });
    prev = l.moveId;
    if (l.moveId && l.hitTargets.length > 0) landed.add(l.moveId);
  }
  return { starts, landed };
}
const SEEDS = [1, 2, 3, 4, 5, 6];
const first = (p: BotProfile, move: string) => SEEDS.flatMap((s) => fight(p, s).starts.filter((x) => x.move === move).map((x) => x.dist));

describe('usesReach', () => {
  it('the Lancer opens his combo from spear range, not fist range, and the whole combo still lands', () => {
    const near = first(base, 'attack1'), far = first({ ...base, usesReach: true }, 'attack1');
    const avg = (a: number[]) => a.reduce((n, x) => n + x, 0) / a.length;
    expect(avg(far)).toBeGreaterThan(avg(near) + 12);
    const landed = new Set(SEEDS.flatMap((s) => [...fight({ ...base, usesReach: true }, s).landed]));
    for (const m of ['attack1', 'attack2', 'attack3', 'lanceThrust']) expect(landed.has(m), m).toBe(true);
  });

  it('Lance Thrust starts from further out, but never from past what it can cover', () => {
    const near = first(base, 'lanceThrust'), far = first({ ...base, usesReach: true }, 'lanceThrust');
    expect(Math.max(...far)).toBeGreaterThan(Math.max(...near));
    expect(Math.max(...far)).toBeLessThanOrEqual(130 + 9 * 6);
  });
});
