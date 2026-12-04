import { Z_HIT_RANGE } from './constants';
import { Button } from './input';
import type { Rng } from './rng';
import type { Fighter, StateId, World } from './world';

/**
 * Seat bots: an input generator outside the sim. The server (or a local scene) asks botInput for a seat's next frame and
 * feeds it in like a player's. Phase 5's in-sim AI can replace it behind the same call.
 */
export type BotDifficulty = 'easy' | 'normal' | 'hard';
export const BOT_DIFFICULTIES: readonly BotDifficulty[] = ['easy', 'normal', 'hard'];

export interface BotProfile {
  /** presses Attack on ticks divisible by this when in range */ attackPeriod: number;
  /** ticks between special-move attempts: specialMin + [0, specialSpread) */ specialMin: number; specialSpread: number;
  /** chance to hold Defend for guardTicks when a nearby foe starts a move facing the bot (0 = never; draws no rng) */ guardChance: number;
  guardTicks: number;
}

export const BOT_PROFILES: Readonly<Record<BotDifficulty, Readonly<BotProfile>>> = {
  easy: { attackPeriod: 12, specialMin: 120, specialSpread: 120, guardChance: 0, guardTicks: 0 },
  // normal is the Phase 2 bot, unchanged, so netload numbers stay comparable
  normal: { attackPeriod: 6, specialMin: 60, specialSpread: 60, guardChance: 0, guardTicks: 0 },
  hard: { attackPeriod: 4, specialMin: 40, specialSpread: 40, guardChance: 0.4, guardTicks: 10 },
};

/** Bot memory: its own RNG (seeded per seat, never world.rng), the special-move script in progress, guard state. */
export interface BotMind {
  rng: Rng; profile: BotProfile; specialIn: number; script: number[];
  guardFor: number; foeState: StateId | null;
}

const ATTACK_RANGE_X = 80;
const GUARD_RANGE_X = 110;

const nextSpecialIn = (rng: Rng, p: BotProfile) => p.specialMin + Math.floor(rng.next() * p.specialSpread);

export function createBotMind(rng: Rng, difficulty: BotDifficulty = 'normal'): BotMind {
  const profile = BOT_PROFILES[difficulty];
  return { rng, profile, specialIn: nextSpecialIn(rng, profile), script: [], guardFor: 0, foeState: null };
}

/** Nearest opponent that can be hit: KO'd ones are skipped; respawn-invulnerable ones only if nobody else is left. */
export function botTarget(w: World, f: Fighter): Fighter | null {
  let best: Fighter | null = null, bd = Infinity, fallback: Fighter | null = null, fd = Infinity;
  for (const t of w.fighters) {
    if (t.team === f.team || t.state === 'ko') continue;
    const dx = t.x - f.x, dz = t.z - f.z, d = dx * dx + dz * dz;
    if (t.respawnInvuln > 0) { if (d < fd) { fd = d; fallback = t; } }
    else if (d < bd) { bd = d; best = t; }
  }
  return best ?? fallback;
}

/**
 * The bot's input for the next tick. Reads `world` without mutating it; all state lives in `mind`.
 * Walks toward its target, presses Attack in range, now and then runs a Defend, direction, Attack command, and (hard)
 * sometimes guards when a close foe starts a move.
 */
export function botInput(world: World, seat: number, mind: BotMind): number {
  const f = world.fighters[seat];
  if (!f || f.hp <= 0 || f.state === 'ko' || world.over) return 0;
  const queued = mind.script.shift();
  if (queued !== undefined) return queued;
  const foe = botTarget(world, f);
  if (!foe) return 0;
  const p = mind.profile;
  const dx = foe.x - f.x, dz = foe.z - f.z;
  const fwd = dx < 0 ? Button.Left : Button.Right;

  if (p.guardChance > 0) {
    const started = foe.state === 'move' && mind.foeState !== 'move';
    mind.foeState = foe.state;
    const facingMe = (foe.facing === 1) === (dx < 0);
    if (started && facingMe && Math.abs(dx) <= GUARD_RANGE_X && Math.abs(dz) <= Z_HIT_RANGE && mind.rng.next() < p.guardChance) {
      mind.guardFor = p.guardTicks;
    }
    if (mind.guardFor > 0) { mind.guardFor--; return Button.Defend; }
  }

  if (--mind.specialIn <= 0) {
    mind.specialIn = nextSpecialIn(mind.rng, p);
    mind.script = [Button.Defend | fwd, Button.Defend | fwd | Button.Attack, 0];
    return Button.Defend;
  }

  let out = 0;
  const near = Math.abs(dx) <= ATTACK_RANGE_X;
  if (!near) out |= fwd;
  if (Math.abs(dz) > Z_HIT_RANGE - 4) out |= dz > 0 ? Button.Down : Button.Up;
  if (near && Math.abs(dz) <= Z_HIT_RANGE && world.tick % p.attackPeriod === 0) out |= Button.Attack;
  return out;
}
