import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BOT_PROFILES, createAiState, createWorld, spawnFighter, step, validateCharacter, validateRig, validateStage, type BotProfile } from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const stage = validateStage(load('../../data/stages/training-yard.json')), rig = validateRig(load('../../data/rigs/humanoid.json'));
if (!stage.ok || !rig.ok) throw new Error('data');
const marksman = validateCharacter(load('../../data/npcs/marksman.json'), rig.value), kael = validateCharacter(load('../../data/characters/kael.json'), rig.value);
if (!marksman.ok || !kael.ok) throw new Error('characters');
const base: BotProfile = { ...BOT_PROFILES.normal, attackPeriod: 8, specialMin: 9999, specialSpread: 1, guardChance: 0, runGuardChance: 0, keepAway: 260, branchChance: 0, cancelChance: 0, chaseChance: 0, reaction: 12, useItems: false };

const shots: BotProfile = { ...base, shotCombo: { min: 60, spread: 30 } };

/** Marksmen (one profile each) against a Kael who stands still in the middle of the yard. */
function fight(ps: BotProfile[], ticks = 600) {
  const w = createWorld(stage.ok ? stage.value : (undefined as never), 3);
  const foe = spawnFighter(w, kael.ok ? kael.value : (undefined as never), 0, 600, 100, 1);
  const ms = ps.map((p, i) => spawnFighter(w, marksman.ok ? marksman.value : (undefined as never), 1, 340 - 60 * i, 100, 1, createAiState(i + 1, p)));
  const starts: { id: number; move: string; dist: number }[] = [], hits = new Set<string>(), prev: Record<number, string | null> = {};
  let far = 0;
  for (let i = 0; i < ticks; i++) {
    foe.hp = foe.def.stats.hp;
    step(w, {});
    for (const e of w.events) if (e.type === 'hit' && e.target === foe.id && e.source) hits.add(e.source);
    for (const m of ms) {
      if (m.moveId && m.moveId !== prev[m.id]) starts.push({ id: m.id, move: m.moveId, dist: Math.abs(foe.x - m.x) });
      prev[m.id] = m.moveId;
    }
    if (starts.some((s) => s.move === 'attack3') && ms[0]!.state !== 'move') far = Math.max(far, Math.abs(foe.x - ms[0]!.x));
  }
  return { ms, starts, hits, far };
}

describe('shotCombo', () => {
  it('the Marksman steps in to mid range, lands all three shots, then backs off', () => {
    const r = fight([shots]), opens = r.starts.filter((s) => s.move === 'attack1');
    expect(opens.length).toBeGreaterThan(1);
    for (const o of opens) { expect(o.dist).toBeGreaterThanOrEqual(90); expect(o.dist).toBeLessThanOrEqual(180); }
    for (const shot of ['snapShot', 'quickShot', 'powerShot']) expect(r.hits.has(shot), shot).toBe(true);
    expect(r.far).toBeGreaterThan(195);
  });

  it('without the knob he never opens it at range, and keeps no combo timer', () => {
    const r = fight([base]);
    expect(r.starts).toEqual([]);
    expect(r.ms[0]!.ai!.comboIn).toBeUndefined();
  });

  it('waits for its turn: with no attack token free it does not start one', () => {
    expect(fight([{ ...shots, tokens: 0 }]).starts).toEqual([]);
  });
});
