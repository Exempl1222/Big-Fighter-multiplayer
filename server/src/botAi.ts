import { Button, Z_HIT_RANGE, nearestEnemy, type Rng, type World } from '@bf/shared';

/** Bot memory: its own RNG (seeded from the match seed, never world.rng) plus the special-move script in progress. */
export interface BotMind { rng: Rng; specialIn: number; script: number[] }

const SPECIAL_MIN_TICKS = 60, SPECIAL_SPREAD_TICKS = 60; // ~2..4 s at 30 Hz, mean ~3 s
const ATTACK_RANGE_X = 80;
const ATTACK_PERIOD = 6;

const nextSpecialIn = (rng: Rng) => SPECIAL_MIN_TICKS + Math.floor(rng.next() * SPECIAL_SPREAD_TICKS);

export function createBotMind(rng: Rng): BotMind {
  return { rng, specialIn: nextSpecialIn(rng), script: [] };
}

/**
 * The bot's input for the next tick. Reads `world` without mutating it; all state lives in `mind`.
 * Walks toward the nearest enemy, presses Attack in range, and about every 3 s runs a Defend, direction, Attack command.
 */
export function botInput(world: World, seat: number, mind: BotMind): number {
  const f = world.fighters[seat];
  if (!f || f.hp <= 0 || world.over) return 0;
  const queued = mind.script.shift();
  if (queued !== undefined) return queued;
  const foe = nearestEnemy(world, f);
  if (!foe) return 0;
  const dx = foe.x - f.x, dz = foe.z - f.z;
  const fwd = dx < 0 ? Button.Left : Button.Right;

  if (--mind.specialIn <= 0) {
    mind.specialIn = nextSpecialIn(mind.rng);
    mind.script = [Button.Defend | fwd, Button.Defend | fwd | Button.Attack, 0];
    return Button.Defend;
  }

  let out = 0;
  const near = Math.abs(dx) <= ATTACK_RANGE_X;
  if (!near) out |= fwd;
  if (Math.abs(dz) > Z_HIT_RANGE - 4) out |= dz > 0 ? Button.Down : Button.Up;
  if (near && Math.abs(dz) <= Z_HIT_RANGE && world.tick % ATTACK_PERIOD === 0) out |= Button.Attack;
  return out;
}
