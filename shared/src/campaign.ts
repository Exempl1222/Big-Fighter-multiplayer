import { isOut, type MatchResult } from './arena';
import { BOT_PROFILES, createAiState, type BotProfile } from './bot';
import { TICK_HZ } from './constants';
import { ITEM_KINDS, ITEM_SPECS, dropRandomItem, newItem } from './items';
import { MOMENT_KINDS, newMoment, updateMoment, type MomentKind, type MomentState } from './moments';
import type { StageDef } from './schema';
import type { CharacterRegistry } from './snapshot';
import { addFighter, createWorld, spawnFighter, type Fighter, type ItemKind, type World } from './world';

/**
 * Campaign mode (docs/superpowers/specs/2026-12-03-campaign-design.md): co-op stages of enemy waves ending in Hollowed
 * roster mini-bosses. The director runs inside the deterministic sim (step calls updateCampaign) and keeps all of its
 * state in `World.campaign`, so online co-op rolls back like any other match.
 */
export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

/** Difficulty mostly changes how the AI behaves (spec §6), then boss HP and lives. */
export interface DifficultyDef {
  /** ticks every NPC sees its foe late */ reaction: number;
  /** attack tokens per player */ tokens: number;
  guardChance: number; runGuardChance: number;
  /** multiplies NPC special-move intervals (smaller = more specials) */ specialScale: number;
  /** multiplies Hollowed boss HP */ bossHp: number;
  /** multiplies the damage enemies' hits deal to the players' team */ enemyDamage: number;
  /** shared lives for the whole team; `perPlayer` multiplies by the player count */ lives: number; perPlayer?: boolean;
  /** shared lives gained for clearing a stage (not the last one) */ clearLives: number;
}

/** An NPC type's own AI knobs (difficulty fills in the rest). */
export interface NpcAi {
  tier: number; attackPeriod: number; specialMin: number; specialSpread: number;
  /** extra reaction ticks (grunts are slower than the difficulty row) */ slower?: number;
  keepAway?: number; useItems?: boolean; noSpecials?: boolean; usesReach?: boolean;
  /** ranged: how often (ticks) it steps in and fires its basic combo */ shotCombo?: { min: number; spread: number };
  /** combo knobs (BotProfile): chance to take a branch, hit-confirm a cancel, jump-cancel chase a launch; absent = never */
  branchChance?: number; cancelChance?: number; chaseChance?: number;
}

export interface WaveDef {
  /** [npc def id, base count] in spawn order; counts scale with players */ enemies?: [string, number][];
  /** [npc def id, count] of elites: the same enemy with `eliteHp` times the health, playing one difficulty row up. Counts scale like `enemies` */ elites?: [string, number][];
  /** the enemies all drop in at once around a player, after a shorter break */ ambush?: boolean;
  /** roster ids of a rival who fights in this wave: the first one no player has picked (else the first) */ rival?: string[];
  /** hold out this many seconds: enemies keep coming until then, and whoever is left runs off */ survive?: number;
  /** roster ids fought as Hollowed mini-bosses, or boss ids (data/bosses) fought as themselves, this wave */ bosses?: string[];
  /** the stage's signature moment joins in during this wave (moments.ts); one wave per stage */ moment?: MomentKind;
  /** items placed when the wave starts (dropped in from above) */ items?: { kind: ItemKind; x: number; z: number }[];
}
/** The first wave's boss is waiting in the stage: the intro lasts `ticks` and he starts the fight at `x`, `z` (not at a side). */
export interface Entrance { x: number; z: number; ticks: number }
export interface CampaignStageDef { id: string; stage: string; name: string; entrance?: Entrance; waves: WaveDef[] }
export interface CampaignDef {
  difficulty: Record<Difficulty, DifficultyDef>;
  npcs: Record<string, NpcAi>;
  /** Hollowed boss AI knobs */ boss: NpcAi;
  /** Hollowed HP multiplier over the roster fighter */ hollowHp: number;
  /** extra HP multiplier for each boss of a pair (or larger group) */ groupHp: number;
  /** elite HP multiplier over the ordinary enemy */ eliteHp: number;
  /** rival HP multiplier over the roster fighter */ rivalHp: number;
  stages: CampaignStageDef[];
}

/** One wave, resolved for the player count. */
export interface WaveRun {
  spawn: string[]; bosses: string[]; items: { kind: ItemKind; x: number; z: number }[];
  ambush?: boolean; /** rival def id */ rival?: string; /** ticks to hold out */ survive?: number; moment?: MomentKind;
}

export interface CampaignState {
  stage: number; stageId: string; name: string; difficulty: Difficulty; players: number;
  waves: WaveRun[]; wave: number;
  /** intro: before wave 1; fight: a wave is on; break: between waves; done: outcome set */
  phase: 'intro' | 'fight' | 'break' | 'done';
  timer: number; queue: string[]; spawnIn: number; dropIn: number; seq: number;
  /** shared lives left (a KO'd player respawns while this is above 0) */ lives: number;
  /** fighter ids of bot friends: player seats an AI plays, each on its own lives (stocks), outside the shared pool.
   *  Optional so snapshots from before bot friends load. */
  botSeats?: number[];
  bossIds: number[];
  /** from the difficulty; optional so snapshots from before it load (1) */ enemyDamage?: number;
  entrance?: Entrance;
  /** ticks left to hold out in a survive wave (0 = not in one, or done); optional so snapshots from before it load */ survive?: number;
  /** the signature moment of the wave being fought, or of the one just won; optional so snapshots from before it load */ moment?: MomentState | null;
  /** shared lives this stage gives when cleared; optional so snapshots from before it load (0) */ clearLives?: number;
  outcome: 'clear' | 'failed' | null;
  /** AI profile per NPC def id, resolved for the difficulty; bosses use `boss` */ profiles: Record<string, BotProfile>;
}

/** Enemies on the field at once (spec §6); the rest wait in the queue. */
export const MAX_ALIVE_ENEMIES = 12;
export const ENEMY_TEAM = 1;
export const PLAYER_TEAM = 0;
const INTRO_TICKS = 60;
const BREAK_TICKS = 75;
const SPAWN_GAP_TICKS = 15;
/** the breather before an ambush: short, so it comes as a surprise */
const AMBUSH_BREAK_TICKS = 25;
/** an ambush lands this far from the player it is for, dropping from this height */
const AMBUSH_DIST = 190, AMBUSH_DROP_Y = 240;
/** a random item drops this often during waves (15 s) */
const DROP_EVERY_TICKS = 450;
/** wave-clear reward pool: drinks only */
const REWARD_POOL: readonly ItemKind[] = ['potion', 'beer', 'milk'];

/** Prefixes of the defs a campaign makes out of others: they wear the original's drawings. */
const MADE = /^(?:hollow|elite|rival)-/;
export const isMadeDef = (id: string): boolean => MADE.test(id);
/** The id a campaign-made def was made from (`elite-npc-lancer` -> `npc-lancer`); any other id as it is. */
export const sourceId = (id: string): string => id.replace(MADE, '');
export const hollowId = (rosterId: string): string => `hollow-${rosterId}`;
const eliteId = (npcId: string): string => `elite-${npcId}`;
const rivalId = (rosterId: string): string => `rival-${rosterId}`;
/** The def a wave's `bosses` entry spawns: a boss (data/bosses) as itself, a roster fighter as its Hollowed copy. */
export const bossDefId = (reg: CharacterRegistry, id: string): string => (reg[id]?.boss ? id : hollowId(id));
export const coopEnemyCount = (base: number, players: number): number => Math.ceil(base * (1 + 0.5 * (players - 1)));
export const coopBossHp = (players: number): number => 1 + 0.6 * (players - 1);
export const campaignLives = (d: DifficultyDef, players: number): number => d.lives * (d.perPlayer ? players : 1);

/** Roster + NPCs + bosses + this run's Hollowed defs (boss and Hollowed HP scaled for difficulty and players; a boss's
 *  phase defs get the same HP as its base). Client and server build the same one. */
export function campaignRegistry(base: CharacterRegistry, def: CampaignDef, difficulty: Difficulty, players: number): CharacterRegistry {
  const reg: CharacterRegistry = { ...base };
  const d = def.difficulty[difficulty];
  /** A def made out of `id`'s: new id and name, HP times `hp`. */
  const make = (id: string, newId: string, title: string, hp: number): void => {
    const src = base[id];
    if (src && !reg[newId]) reg[newId] = { ...src, id: newId, name: `${title} ${src.name}`, stats: { ...src.stats, hp: Math.round(src.stats.hp * hp) } };
  };
  for (const st of def.stages) for (const wv of st.waves) {
    for (const [id] of wv.elites ?? []) make(id, eliteId(id), 'Elite', def.eliteHp);
    for (const id of wv.rival ?? []) make(id, rivalId(id), 'Rival', def.rivalHp * d.bossHp * coopBossHp(players));
  }
  for (const st of def.stages) for (const wv of st.waves) for (const id of wv.bosses ?? []) {
    const src = base[id];
    // a boss fought in a pair or more has less HP each, so a pair is a harder fight but not twice as long
    const group = (wv.bosses ?? []).length > 1 ? def.groupHp : 1;
    if (src?.boss) {
      const hp = Math.round(src.stats.hp * group * d.bossHp * coopBossHp(players));
      for (const k of [id, ...(src.phases ?? []).map((p) => p.def)]) {
        const pd = base[k];
        if (pd) reg[k] = { ...pd, stats: { ...pd.stats, hp } };
      }
      continue;
    }
    make(id, hollowId(id), 'Hollowed', def.hollowHp * group * d.bossHp * coopBossHp(players));
  }
  return reg;
}

/** Bosses play one difficulty row up (spec §6: on Normal they use the Hard row's reaction and guard). */
const HARDER: Record<Difficulty, Difficulty> = { easy: 'normal', normal: 'hard', hard: 'hard' };

function profileFor(ai: NpcAi, d: DifficultyDef, boss: boolean): BotProfile {
  const scale = ai.noSpecials ? 1 : d.specialScale;
  const p: BotProfile = {
    attackPeriod: ai.attackPeriod,
    specialMin: Math.round(ai.specialMin * scale), specialSpread: Math.max(1, Math.round(ai.specialSpread * scale)),
    guardChance: ai.tier <= 1 ? 0 : d.guardChance,
    guardTicks: 10,
    runGuardChance: ai.tier <= 1 ? 0 : d.runGuardChance,
    aimSpecials: true,
    reaction: d.reaction + (ai.slower ?? 0),
  };
  if (!boss) p.tokens = d.tokens;
  if (ai.keepAway !== undefined) p.keepAway = ai.keepAway;
  if (ai.usesReach) p.usesReach = true;
  // rarer on Easy, like specials; no faster on Hard, where the quicker reactions and extra tokens already bring more of them
  const rare = Math.max(1, d.specialScale);
  if (ai.shotCombo) p.shotCombo = { min: Math.round(ai.shotCombo.min * rare), spread: Math.round(ai.shotCombo.spread * rare) };
  if (ai.useItems) p.useItems = true;
  if (ai.noSpecials) p.noSpecials = true;
  if (ai.branchChance !== undefined) p.branchChance = ai.branchChance;
  if (ai.cancelChance !== undefined) p.cancelChance = ai.cancelChance;
  if (ai.chaseChance !== undefined) p.chaseChance = ai.chaseChance;
  return p;
}

export interface CampaignStart {
  def: CampaignDef; stage: number; difficulty: Difficulty;
  /** one character id per player (1 to 4); players are fighters 0..n-1 */ players: string[];
  /** the registry from campaignRegistry */ registry: CharacterRegistry;
  stageDef: StageDef; seed: number;
  /** shared lives carried in from the previous stage; omitted = the difficulty's starting lives */ lives?: number;
  /** how many of the last players are bot friends (default 0): they have their own lives and never spend the shared ones */
  bots?: number;
  /** each bot friend's lives carried in (as botLivesLeft gave them; -1 = out for the run); omitted = a solo player's lives */
  botLives?: number[];
}

/** Lives left per bot friend (respawns still to come), -1 for one that is out. Carry them into the next stage. */
export function botLivesLeft(w: World): number[] {
  return (w.campaign?.botSeats ?? []).map((id) => {
    const f = w.fighters[id]!;
    return isOut(f) ? -1 : Math.max(0, f.stocks - 1);
  });
}

/** True for a bot friend's seat (its own lives, not the shared pool). */
export const isBotSeat = (w: World, f: Fighter): boolean => (w.campaign?.botSeats ?? []).includes(f.id);

export function createCampaignWorld(o: CampaignStart): World {
  const st = o.def.stages[o.stage];
  if (!st) throw new Error(`no campaign stage ${o.stage}`);
  if (st.stage !== o.stageDef.id) throw new Error(`campaign stage ${st.id} wants stage ${st.stage}, got ${o.stageDef.id}`);
  const n = o.players.length;
  const bots = Math.max(0, Math.min(n - 1, o.bots ?? 0));
  const d = o.def.difficulty[o.difficulty];
  const w = createWorld(o.stageDef, o.seed, { mode: 'teams', stocks: 1, timeLimitTicks: 0, stageId: o.stageDef.id, items: false }, o.registry);
  for (let i = 0; i < n; i++) {
    const def = o.registry[o.players[i]!];
    if (!def) throw new Error(`unknown character ${o.players[i]}`);
    const f = addFighter(w, def, PLAYER_TEAM, i);
    if (i >= n - bots) {
      // a bot friend: a solo player's lives of its own (lives = respawns, so one more stock than lives)
      const lives = o.botLives?.[i - (n - bots)] ?? campaignLives(d, 1);
      if (lives >= 0) f.stocks = lives + 1;
      else { f.state = 'ko'; f.hp = 0; f.stocks = 0; f.respawnAt = -1; f.outAt = 0; } // out earlier in the run
    }
  }
  const profiles: Record<string, BotProfile> = {};
  for (const [id, ai] of Object.entries(o.def.npcs)) {
    profiles[id] = profileFor(ai, d, false);
    profiles[eliteId(id)] = { ...profileFor(ai, o.def.difficulty[HARDER[o.difficulty]], false), tokens: d.tokens };
  }
  profiles.boss = profileFor(o.def.boss, o.def.difficulty[HARDER[o.difficulty]], true);
  const group = (list: [string, number][] = []): string[] => list.flatMap(([id, count]) => Array<string>(coopEnemyCount(count, n)).fill(id));
  const waves: WaveRun[] = st.waves.map((wv) => ({
    spawn: [...group((wv.elites ?? []).map(([id, count]) => [eliteId(id), count])), ...group(wv.enemies)],
    bosses: (wv.bosses ?? []).map((id) => bossDefId(o.registry, id)),
    items: wv.items ?? [],
    ...(wv.ambush ? { ambush: true } : {}),
    ...(wv.rival ? { rival: rivalId(wv.rival.find((id) => !o.players.includes(id)) ?? wv.rival[0]!) } : {}),
    ...(wv.moment ? { moment: wv.moment } : {}),
    ...(wv.survive ? { survive: Math.round(wv.survive * TICK_HZ) } : {}),
  }));
  w.campaign = {
    stage: o.stage, stageId: st.id, name: st.name, difficulty: o.difficulty, players: n,
    waves, wave: -1, phase: 'intro', timer: st.entrance?.ticks ?? INTRO_TICKS, queue: [], spawnIn: 0, dropIn: DROP_EVERY_TICKS, seq: 0,
    lives: o.lives ?? campaignLives(d, n - bots), enemyDamage: d.enemyDamage, clearLives: o.stage + 1 < o.def.stages.length ? d.clearLives : 0, bossIds: [], outcome: null, profiles, moment: null,
    botSeats: Array.from({ length: bots }, (_, k) => n - bots + k),
    ...(st.entrance ? { entrance: { ...st.entrance } } : {}),
  };
  return w;
}

function spawnEnemy(w: World, defId: string, boss: boolean): number {
  const c = w.campaign!;
  const def = w.defs[defId];
  if (!def) throw new Error(`campaign: unknown character ${defId}`);
  const left = c.seq % 2 === 0;
  const x = left ? 30 : w.stage.width - 30;
  const z = Math.round(w.rng.next() * w.stage.depth);
  const profile = boss ? c.profiles.boss! : c.profiles[defId] ?? BOT_PROFILES.normal;
  const seed = (Math.imul(c.seq + 1, 0x9e3779b1) ^ (c.stage * 7919)) >>> 0;
  c.seq++;
  return spawnFighter(w, def, ENEMY_TEAM, x, z, 1, createAiState(seed, profile)).id;
}

/** As much of the wave as fits on the field lands around the players, in turn on either side of each. */
function dropAmbush(w: World): void {
  const c = w.campaign!;
  const targets = w.fighters.filter((f) => f.team === PLAYER_TEAM && f.ai === null && f.state !== 'ko');
  for (let i = 0; targets.length > 0 && c.queue.length > 0 && enemiesAlive(w) < MAX_ALIVE_ENEMIES; i++) {
    const at = targets[i % targets.length]!, side = Math.floor(i / targets.length) % 2 === 0 ? 1 : -1;
    const f = w.fighters[spawnEnemy(w, c.queue.shift()!, false)]!;
    f.x = Math.max(30, Math.min(w.stage.width - 30, at.x + side * (AMBUSH_DIST + Math.round(w.rng.next() * 60))));
    f.y = AMBUSH_DROP_Y + Math.round(w.rng.next() * 60);
    f.facing = f.x < at.x ? 1 : -1;
    // drops in as a respawning fighter does: an ordinary jump with no air attack left
    f.state = 'jump'; f.airAttackUsed = true; f.airJumpsLeft = 0;
  }
}

function startWave(w: World): void {
  const c = w.campaign!;
  c.wave++;
  const wave = c.waves[c.wave]!;
  c.phase = 'fight';
  c.queue = [...wave.spawn];
  c.spawnIn = 0;
  c.survive = wave.survive ?? 0;
  c.moment = wave.moment ? newMoment(wave.moment) : null;
  for (const it of wave.items) newItem(w, it.kind, it.x, it.z, 320);
  if (wave.ambush) dropAmbush(w);
  if (wave.rival) c.bossIds = [spawnEnemy(w, wave.rival, true)];
  if (wave.bosses.length > 0) {
    c.bossIds = wave.bosses.map((id) => spawnEnemy(w, id, true));
    if (c.entrance && c.wave === 0) {
      const f = w.fighters[c.bossIds[0]!]!;
      f.x = c.entrance.x; f.z = c.entrance.z;
      const near = w.fighters.filter((p) => p.team === PLAYER_TEAM && p.state !== 'ko').sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x) || a.id - b.id)[0];
      f.facing = near && near.x < f.x ? -1 : 1;
    }
    w.events.push({ type: 'boss', ids: [...c.bossIds] });
  }
  w.events.push({ type: 'wave', wave: c.wave + 1, of: c.waves.length });
}

const enemiesAlive = (w: World): number =>
  w.fighters.filter((f) => f.team !== PLAYER_TEAM && f.summonedBy === null && f.state !== 'ko').length;

/** Per tick, after updateArena: fail when every player is out, run the wave script, drop items, clear the stage. */
export function updateCampaign(w: World): void {
  const c = w.campaign!;
  if (c.outcome !== null) return;
  // bot friends cannot carry the stage on their own: it fails once every human player is out
  const players = w.fighters.filter((f) => f.team === PLAYER_TEAM && f.ai === null && f.summonedBy === null && !isBotSeat(w, f));
  if (players.length > 0 && players.every(isOut)) {
    c.outcome = 'failed'; c.phase = 'done'; w.over = true;
    w.result = campaignResult(w, false);
    w.events.push({ type: 'campaignFailed' });
    return;
  }
  if (c.moment) updateMoment(w, c.moment, c.phase === 'fight', w.fighters.filter((f) => f.team === PLAYER_TEAM && f.summonedBy === null && f.state !== 'ko'));
  if (c.phase === 'intro' || c.phase === 'break') {
    if (--c.timer <= 0) startWave(w);
    return;
  }
  if (c.phase !== 'fight') return;
  if (--c.dropIn <= 0) { c.dropIn = DROP_EVERY_TICKS; dropRandomItem(w, ITEM_KINDS.filter((k) => ITEM_SPECS[k].dropWeight > 0)); }
  if (c.spawnIn > 0) c.spawnIn--;
  const alive = enemiesAlive(w);
  if (c.survive) {
    if (--c.survive > 0) { if (c.queue.length === 0 && alive < c.waves[c.wave]!.spawn.length) c.queue = [...c.waves[c.wave]!.spawn]; }
    else { // held out: whoever is left runs off (updateArena takes them away next tick)
      c.queue = [];
      for (const f of w.fighters) if (f.team !== PLAYER_TEAM && f.state !== 'ko') f.expiresAt = w.tick;
      return;
    }
  }
  if (c.queue.length > 0 && alive < (c.survive ? c.waves[c.wave]!.spawn.length : MAX_ALIVE_ENEMIES) && c.spawnIn <= 0) {
    spawnEnemy(w, c.queue.shift()!, false);
    c.spawnIn = SPAWN_GAP_TICKS;
    return;
  }
  if (c.queue.length === 0 && alive === 0) {
    c.bossIds = [];
    if (c.wave + 1 >= c.waves.length) {
      c.outcome = 'clear'; c.phase = 'done'; w.over = true;
      c.lives += c.clearLives ?? 0;
      w.result = campaignResult(w, true);
      w.events.push({ type: 'stageClear' });
      return;
    }
    c.phase = 'break'; c.timer = c.waves[c.wave + 1]!.ambush ? AMBUSH_BREAK_TICKS : BREAK_TICKS;
    dropRandomItem(w, REWARD_POOL);
  }
}

/** The players' line of a finished stage (enemies left out): one shared place, team 0 wins on a clear. */
function campaignResult(w: World, clear: boolean): MatchResult {
  const ps = w.fighters.filter((f) => f.team === PLAYER_TEAM && f.ai === null && f.summonedBy === null);
  return {
    endTick: w.tick + 1, reason: 'last-team', winnerTeam: clear ? PLAYER_TEAM : null,
    standings: [{ team: PLAYER_TEAM, seats: ps.map((f) => f.id), place: 1, stocks: w.campaign!.lives, hpFrac: 0, outAt: clear ? -1 : w.tick }],
    fighters: ps.map((f) => ({ id: f.id, team: f.team, defId: f.def.id, kos: f.stats.kos, falls: f.stats.falls, damageDealt: f.stats.damageDealt, stocks: f.stocks })),
  };
}

/** Structural check for data/campaign/campaign.json against the known character ids. */
export function validateCampaign(v: unknown, characterIds: readonly string[], stageIds: readonly string[]): string[] {
  const errors: string[] = [];
  const o = v as Partial<CampaignDef> | null;
  if (!o || typeof o !== 'object') return ['campaign: expected object'];
  for (const d of DIFFICULTIES) {
    const r = o.difficulty?.[d];
    if (!r) { errors.push(`difficulty.${d}: missing`); continue; }
    for (const k of ['reaction', 'tokens', 'guardChance', 'runGuardChance', 'specialScale', 'bossHp', 'enemyDamage', 'lives', 'clearLives'] as const) {
      if (typeof r[k] !== 'number' || !Number.isFinite(r[k])) errors.push(`difficulty.${d}.${k}: expected number`);
    }
  }
  const npcIds = Object.keys(o.npcs ?? {});
  for (const id of npcIds) if (!characterIds.includes(id)) errors.push(`npcs.${id}: no such character`);
  if (!o.boss) errors.push('boss: missing');
  if (typeof o.hollowHp !== 'number') errors.push('hollowHp: expected number');
  for (const k of ['groupHp', 'eliteHp', 'rivalHp'] as const) if (typeof o[k] !== 'number') errors.push(`${k}: expected number`);
  if (!Array.isArray(o.stages) || o.stages.length === 0) errors.push('stages: expected a non-empty array');
  for (const [i, st] of (o.stages ?? []).entries()) {
    if (!stageIds.includes(st.stage)) errors.push(`stages[${i}].stage: unknown stage ${st.stage}`);
    if (st.entrance) {
      const { x, z, ticks } = st.entrance;
      if (![x, z, ticks].every((v) => Number.isFinite(v)) || ticks < 1) errors.push(`stages[${i}].entrance: expected x, z and ticks`);
      if (!st.waves?.[0]?.bosses?.length) errors.push(`stages[${i}].entrance: the first wave has no boss`);
    }
    if ((st.waves ?? []).filter((wv) => wv.moment).length > 1) errors.push(`stages[${i}].waves: more than one signature moment`);
    if (!Array.isArray(st.waves) || st.waves.length === 0) errors.push(`stages[${i}].waves: expected a non-empty array`);
    for (const [j, wv] of (st.waves ?? []).entries()) {
      for (const [id, n] of [...(wv.enemies ?? []), ...(wv.elites ?? [])]) {
        if (!npcIds.includes(id)) errors.push(`stages[${i}].waves[${j}]: enemy ${id} has no npcs entry`);
        if (!(n >= 1)) errors.push(`stages[${i}].waves[${j}]: bad count for ${id}`);
      }
      for (const id of wv.bosses ?? []) if (!characterIds.includes(id)) errors.push(`stages[${i}].waves[${j}]: unknown boss ${id}`);
      for (const it of wv.items ?? []) if (!(it.kind in ITEM_SPECS)) errors.push(`stages[${i}].waves[${j}]: unknown item ${it.kind}`);
      if (wv.rival && (wv.rival.length === 0 || wv.bosses?.length)) errors.push(`stages[${i}].waves[${j}].rival: expected roster ids, in a wave without bosses`);
      for (const id of wv.rival ?? []) if (!characterIds.includes(id) || npcIds.includes(id)) errors.push(`stages[${i}].waves[${j}]: unknown rival ${id}`);
      if (wv.moment !== undefined && !MOMENT_KINDS.includes(wv.moment)) errors.push(`stages[${i}].waves[${j}]: unknown moment ${wv.moment}`);
      if (wv.survive !== undefined && !(wv.survive >= 5 && wv.enemies?.length)) errors.push(`stages[${i}].waves[${j}].survive: expected at least 5 seconds and some enemies`);
      if ((wv.enemies ?? []).length === 0 && (wv.elites ?? []).length === 0 && !wv.rival && (wv.bosses ?? []).length === 0) errors.push(`stages[${i}].waves[${j}]: empty wave`);
    }
  }
  return errors;
}
