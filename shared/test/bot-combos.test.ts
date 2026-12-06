import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  BOT_PROFILES, Button, CLASSIC_RULES, checksumWorld, createAiState, createWorld, snapshotWorld, restoreWorld, spawnFighter, step,
  validateCharacter, validateRig, validateStage, type BotDifficulty, type CharacterDef, type World,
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
/** no crates: the bot would go for them (useItems) instead of the dummy */
const stage = { ...stageR.value, crates: [] };
const rules = { ...CLASSIC_RULES, stocks: 1, timeLimitTicks: 0, items: false };
const registry = Object.fromEntries(roster.map((d) => [d.id, d]));

interface Tally {
  /** hits landed per branch move */ branchHits: Record<string, number>;
  /** cancels per "basic>special" */ cancels: Record<string, number>;
  /** jump-attack hits (its strike or its shot) on the airborne dummy, the jump straight out of a launcher's jump cancel */
  juggles: number;
  checksum: number;
}
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
const bump = (r: Record<string, number>, k: string) => { r[k] = (r[k] ?? 0) + 1; };

/**
 * A bot (in-sim AI at `profile`) against a standing dummy that never acts and never dies. Tallies the hits its branch
 * moves land, its cancels (a basic with a cancel window followed directly by a special) and its juggles. Halfway through,
 * the world goes through a snapshot and restore, so the AI's combo state must survive it.
 */
function vsDummy(def: CharacterDef, profile: BotDifficulty, seed: number, ticks = 3600, dummyInput = 0, restore = true): Tally {
  let w: World = createWorld(stage, seed, rules);
  const sp0 = stage.spawns[0]!, sp1 = stage.spawns[1]!;
  spawnFighter(w, def, 0, sp0.x, sp0.z, 1, createAiState(seed, BOT_PROFILES[profile]));
  spawnFighter(w, def, 1, sp1.x, sp1.z, 1);
  const branchMoves = new Set(Object.values(def.moves).flatMap((m) => (m.branches ?? []).map((b) => b.to)));
  const specials = new Set(Object.values(def.commands));
  const jumpSources = new Set(['jumpAttack', ...(def.moves.jumpAttack?.frames ?? []).flatMap((fr) => (fr.spawn ? [fr.spawn.projectile] : []))]);
  const t: Tally = { branchHits: {}, cancels: {}, juggles: 0, checksum: 0 };
  let prev: string | null = null, chasing = false;
  for (let i = 0; i < ticks; i++) {
    if (restore && i === ticks >> 1) w = restoreWorld(snapshotWorld(w), stage, registry);
    const airborne = w.fighters[1]!.y > 0 || w.fighters[1]!.state === 'fall';
    step(w, { 1: dummyInput });
    const bot = w.fighters[0]!, d = w.fighters[1]!;
    d.hp = d.def.stats.hp;
    // knocked into a wall, the dummy steps back to mid-stage once it stands (a bot pinned on top of it at a wall stalls)
    if (d.state === 'idle' && Math.abs(d.x - stage.width / 2) > stage.width / 2 - 200) d.x = stage.width / 2;
    const cur = bot.state === 'move' ? bot.moveId : null;
    if (prev !== null && cur !== null && cur !== prev && def.moves[prev]?.cancel && specials.has(cur)) bump(t.cancels, `${prev}>${cur}`);
    if (prev !== null && def.moves[prev]?.cancel?.jump && bot.state === 'jump') chasing = true; // left the launcher for a jump
    if (bot.y <= 0 && bot.state !== 'jump' && bot.state !== 'move') chasing = false;
    for (const e of w.events) {
      if (e.type !== 'hit' || e.attacker !== 0 || e.target !== 1 || e.source === undefined) continue;
      if (branchMoves.has(e.source)) bump(t.branchHits, e.source);
      if (chasing && airborne && jumpSources.has(e.source)) t.juggles++;
    }
    prev = cur;
  }
  t.checksum = checksumWorld(w);
  return t;
}

/** Data, not names: a cancel window with a special to cash in, and a launcher branch (jump cancel) to chase from. */
const cancelable = (d: CharacterDef) => Object.values(d.moves).some((m) => m.cancel && (m.cancel.into ?? ['any']).length > 0);
const launcher = (d: CharacterDef) =>
  Object.values(d.moves).flatMap((m) => m.branches ?? []).find((b) => d.moves[b.to]?.cancel?.jump)?.to ?? null;
/** a trip branch: its first hitbox is at the feet and knocks down */
const trip = (d: CharacterDef) => Object.values(d.moves).flatMap((m) => m.branches ?? []).find((b) => {
  const hb = d.moves[b.to]?.frames.find((fr) => fr.hitbox)?.hitbox;
  return !!hb && hb.y <= 0 && hb.fall >= 60;
})?.to ?? null;

describe('bot combos', () => {
  it.each(roster.map((d) => [d.id, d] as const))('%s: hard lands branches, hit-confirm cancels and a jump-cancel juggle on a dummy', (_id, def) => {
    const a = vsDummy(def, 'hard', 11);
    expect(sum(a.branchHits)).toBeGreaterThan(0);
    const lift = launcher(def);
    if (lift) {
      expect(a.branchHits[lift]).toBeGreaterThan(0);
      expect(a.juggles).toBeGreaterThan(0);
    }
    if (cancelable(def)) expect(sum(a.cancels)).toBeGreaterThan(0);
    expect(vsDummy(def, 'hard', 11)).toEqual(a); // deterministic: seeded rng and world state only
  });

  it('the combo plan and chase ride through a snapshot: restoring mid-run changes nothing', () => {
    for (const def of roster) expect(vsDummy(def, 'hard', 3, 1200, 0, true)).toEqual(vsDummy(def, 'hard', 3, 1200, 0, false));
  });

  it('normal combos too, less often than hard', () => {
    let hard = 0, normal = 0;
    for (const def of roster) {
      const h = vsDummy(def, 'hard', 5), n = vsDummy(def, 'normal', 5);
      hard += sum(h.branchHits) + sum(h.cancels) + h.juggles;
      const mine = sum(n.branchHits) + sum(n.cancels) + n.juggles;
      expect(mine).toBeGreaterThan(0);
      normal += mine;
    }
    expect(hard).toBeGreaterThan(normal);
  });

  it.each(roster.filter((d) => trip(d) && launcher(d)).map((d) => [d.id, d] as const))(
    '%s: against a guard it trips more and launches less than against an open dummy', (_id, def) => {
      const g = vsDummy(def, 'hard', 7, 3600, Button.Defend), open = vsDummy(def, 'hard', 7);
      // a guard turned away (hit from behind) is open again, so the launcher still shows up now and then
      expect(g.branchHits[trip(def)!]).toBeGreaterThan(0);
      expect(g.branchHits[trip(def)!] ?? 0).toBeGreaterThan(open.branchHits[trip(def)!] ?? 0);
      expect(g.branchHits[launcher(def)!] ?? 0).toBeLessThanOrEqual(open.branchHits[launcher(def)!] ?? 0);
    });

  it.each(roster.map((d) => [d.id, d] as const))('%s: easy never branches, cancels or chases', (_id, def) => {
    const e = vsDummy(def, 'easy', 11);
    expect(e.branchHits).toEqual({});
    expect(e.cancels).toEqual({});
    expect(e.juggles).toBe(0);
  });
});
