import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  BOT_DIFFICULTIES, BOT_PROFILES, Button, DEFAULT_RULES, RESPAWN_INVULN_TICKS, addFighter, botInput, botTarget, checksumWorld, createBotMind,
  CLASSIC_RULES, createRng, createWorld, newItem, step, validateCharacter, validateRig, validateStage,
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

  it.each([['at range', 200, false], ['at range, Attack held since the pick-up', 200, true], ['right on top of the foe', 2, false]] as const)(
    'throws a carried crate %s instead of freezing with it', (_what, gap, attackHeld) => {
      const w = createWorld({ ...stage, crates: [] }, 1);
      const foe = addFighter(w, roster[0]!, 0, 0), bot = addFighter(w, roster[1]!, 1, 1);
      foe.x = 600; bot.x = 600 + gap; bot.z = foe.z;
      bot.facing = attackHeld ? -1 : 1; // facing the foe, or away from it
      const crate = newItem(w, 'crate', bot.x, bot.z);
      crate.heldBy = bot.id; bot.heldItemId = crate.id;
      if (attackHeld) bot.input.push(Button.Attack);
      const mind = createBotMind(createRng(1), 'normal');
      mind.specialIn = 1e9; // no specials: only the throw is under test
      for (let t = 0; t < 90 && bot.heldItemId !== null; t++) step(w, { 1: botInput(w, 1, mind) });
      expect(bot.heldItemId).toBeNull();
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

  it('turns round to face a foe that is in range behind it (it used to swing at the air forever)', () => {
    const w = createWorld(stage, 1, DEFAULT_RULES);
    const me = addFighter(w, roster[0]!, 0, 0), foe = addFighter(w, roster[1]!, 1, 1);
    me.x = 400; foe.x = 440; me.z = foe.z = 110; me.facing = -1;
    const mind = createBotMind(createRng(3), 'normal');
    let swingsAway = 0;
    for (let i = 0; i < 20; i++) {
      const out = botInput(w, 0, mind);
      if (me.facing === -1 && out & Button.Attack) swingsAway++;
      step(w, { 0: out });
      foe.x = 440; foe.state = 'idle';
    }
    expect(me.facing).toBe(1);
    expect(swingsAway).toBe(0);
  });

  it('keeps its target between two foes unless the other is much nearer (no flip-flopping)', () => {
    const w = createWorld(stage, 1, DEFAULT_RULES);
    const me = addFighter(w, roster[0]!, 0, 0), a = addFighter(w, roster[1]!, 1, 1), b = addFighter(w, roster[2]!, 1, 2);
    me.x = 500; a.x = 380; b.x = 630; me.z = a.z = b.z = 110;
    const mind = createBotMind(createRng(3), 'easy');
    botInput(w, 0, mind);
    expect(mind.targetId).toBe(a.id); // 120 vs 130 px
    b.x = 610; // now b is a little nearer (110 px): stays on a
    botInput(w, 0, mind);
    expect(mind.targetId).toBe(a.id);
    b.x = 520; // much nearer: switches
    botInput(w, 0, mind);
    expect(mind.targetId).toBe(b.id);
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

describe('bots use items', () => {
  const kael = roster.find((c) => c.id === 'kael')!;
  const freshWorld = () => {
    const w = createWorld({ ...stage, crates: [] }, 3, CLASSIC_RULES);
    const bot = addFighter(w, kael, 0, 0), foe = addFighter(w, kael, 1, 1);
    bot.x = 200; bot.z = 100; foe.x = 760; foe.z = 100;
    return { w, bot, foe };
  };

  for (const d of BOT_DIFFICULTIES) {
    it(`a ${d} bot fetches a sword lying between it and its foe, then fights with it`, () => {
      const { w, bot } = freshWorld();
      const sword = newItem(w, 'sword', 300, 100);
      const mind = createBotMind(createRng(5), d);
      const used = new Set<string>();
      for (let t = 0; t < 600; t++) {
        step(w, { 0: botInput(w, 0, mind), 1: 0 });
        if (bot.moveId) used.add(bot.moveId);
      }
      expect(used.has('pick')).toBe(true);
      expect([...used].some((m) => m.startsWith('item:sword'))).toBe(true);
      expect(sword.gone || sword.heldBy === bot.id || sword.thrownBy !== null || sword.y === 0).toBe(true);
    });
  }

  it('drinks a potion when hurt', () => {
    const { w, bot } = freshWorld();
    bot.hp = Math.round(bot.def.stats.hp * 0.4);
    const before = bot.hp;
    const potion = newItem(w, 'potion', 260, 100);
    const mind = createBotMind(createRng(6), 'normal');
    for (let t = 0; t < 120 && !potion.gone && potion.heldBy === null; t++) step(w, { 0: botInput(w, 0, mind), 1: 0 });
    for (let t = 0; t < 30; t++) step(w, { 0: 0, 1: 0 });
    expect(bot.hp).toBeGreaterThan(before);
  });

  it('does not walk off to an item while its foe is in its face', () => {
    const { w, bot, foe } = freshWorld();
    foe.x = 300;
    newItem(w, 'sword', 60, 100);
    const mind = createBotMind(createRng(7), 'hard');
    for (let t = 0; t < 60; t++) step(w, { 0: botInput(w, 0, mind), 1: 0 });
    expect(bot.heldItemId).toBeNull();
    expect(bot.x).toBeGreaterThan(150);
  });
});
