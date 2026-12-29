import { BOT_PROFILES, createAiState, type BotProfile } from './bot';
import { isMadeDef } from './campaign';
import { spawnFighter, type Fighter, type World } from './world';

/** A scroll's helper hero stays this long (15 s). */
export const SUMMON_TICKS = 450;
/** ...with this fraction of its character's HP, so it helps but never carries a fight. */
export const SUMMON_HP_FRACTION = 0.4;

/** The helper fights like a normal-difficulty bot that never wanders off for items. */
export const SUMMON_PROFILE: Readonly<BotProfile> = { ...BOT_PROFILES.normal };

/** Characters a scroll can summon: every roster fighter in the world's registry (NPCs and campaign-made copies excluded), by id. */
export function summonPool(w: World): string[] {
  return Object.keys(w.defs).filter((id) => !id.startsWith('npc-') && !isMadeDef(id) && !w.defs[id]!.boss).sort();
}

/** Read a scroll: a random roster hero (world RNG) appears beside the reader on its team, for SUMMON_TICKS. */
export function summonHero(w: World, reader: Fighter): Fighter | null {
  const pool = summonPool(w);
  if (pool.length === 0) return null;
  const id = pool[Math.min(pool.length - 1, Math.floor(w.rng.next() * pool.length))]!;
  const def = w.defs[id]!;
  const x = Math.min(Math.max(reader.x - reader.facing * 60, 20), w.stage.width - 20);
  const seed = (w.tick * 2654435761 + reader.id * 97 + 13) >>> 0;
  const f = spawnFighter(w, def, reader.team, x, reader.z, 1, createAiState(seed, SUMMON_PROFILE));
  f.hp = Math.round(def.stats.hp * SUMMON_HP_FRACTION);
  f.facing = reader.facing;
  f.summonedBy = reader.id;
  f.expiresAt = w.tick + SUMMON_TICKS;
  f.y = 120; f.state = 'jump'; f.airAttackUsed = true; // drops in
  w.events.push({ type: 'summon', id: f.id, by: reader.id });
  return f;
}
