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
  /** picks specials that fit the spacing (melee ones only up close, all only when lined up) instead of at random */
  aimSpecials: boolean;
  /** chance, rolled once per run, to hold Defend while a foe runs at the bot (beats run-attack spam; 0 = never, draws no rng) */
  runGuardChance: number;
}

export const BOT_PROFILES: Readonly<Record<BotDifficulty, Readonly<BotProfile>>> = {
  easy: { attackPeriod: 12, specialMin: 120, specialSpread: 120, guardChance: 0, guardTicks: 0, runGuardChance: 0, aimSpecials: false },
  // normal keeps the Phase 2 attack and special timing, so netload numbers stay comparable
  normal: { attackPeriod: 6, specialMin: 60, specialSpread: 60, guardChance: 0, guardTicks: 10, runGuardChance: 0.35, aimSpecials: true },
  hard: { attackPeriod: 4, specialMin: 40, specialSpread: 40, guardChance: 0.4, guardTicks: 10, runGuardChance: 0.8, aimSpecials: true },
};

/** Bot memory: its own RNG (seeded per seat, never world.rng), the special-move script in progress, guard state. */
export interface BotMind {
  rng: Rng; profile: BotProfile; specialIn: number; script: number[];
  guardFor: number; foeState: StateId | null;
  /** this run's guard roll: null until the running foe comes in range, reset when it stops running */ runGuard: boolean | null;
}

const ATTACK_RANGE_X = 80;
const GUARD_RANGE_X = 110;
/** a foe running at the bot is guarded against from this far out */
const RUN_GUARD_RANGE_X = 160;

const nextSpecialIn = (rng: Rng, p: BotProfile) => p.specialMin + Math.floor(rng.next() * p.specialSpread);

export function createBotMind(rng: Rng, difficulty: BotDifficulty = 'normal'): BotMind {
  const profile = BOT_PROFILES[difficulty];
  return { rng, profile, specialIn: nextSpecialIn(rng, profile), script: [], guardFor: 0, foeState: null, runGuard: null };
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

/** Foe is down, getting up or respawn-protected: hitting it is wasted, so the bot waits instead of swinging. */
const cannotBeHit = (t: Fighter): boolean => t.state === 'lying' || t.state === 'getUp' || t.respawnInvuln > 0;

const DIR_BIT: Record<string, number> = { v: Button.Down, '^': Button.Up };

/** Input script for a command like "D>A": Defend, then Defend+direction, then Defend+direction+Attack/Jump. */
function commandScript(cmd: string, fwd: number): number[] {
  const dir = cmd[1] === '>' ? fwd : DIR_BIT[cmd[1]!] ?? fwd;
  const end = cmd[2] === 'J' ? Button.Jump : Button.Attack;
  return [Button.Defend, Button.Defend | dir, Button.Defend | dir | end, 0];
}

/** Melee specials carry their own hitbox; the rest (projectiles, buffs, traps) work from range. */
const MELEE_RANGE_X = 110;

/**
 * A random special the bot can afford (MP), from every command its character has. Aiming bots only consider specials
 * that fit: none unless lined up in depth, melee ones only within MELEE_RANGE_X. Null (no rng drawn) when none fits.
 */
function pickSpecial(f: Fighter, mind: BotMind, absDx: number, inLane: boolean): string | null {
  const aim = mind.profile.aimSpecials;
  if (aim && !inLane) return null;
  const cmds = (Object.keys(f.def.commands) as (keyof typeof f.def.commands)[]).sort().filter((c) => {
    const move = f.def.moves[f.def.commands[c]!];
    if (!move || f.mp < (move.mpCost ?? 0)) return false;
    return !aim || absDx <= MELEE_RANGE_X || !move.frames.some((fr) => fr.hitbox);
  });
  return cmds.length === 0 ? null : cmds[Math.floor(mind.rng.next() * cmds.length)]!;
}

/**
 * The bot's input for the next tick. Reads `world` without mutating it; all state lives in `mind`.
 * Walks toward its target, presses Attack in range, now and then runs one of its character's special commands, and
 * guards: (normal, hard) sometimes against a foe running at it, (hard) sometimes when a close foe starts a move.
 * It never swings at a foe that cannot be hit (down, getting up, respawn-protected); it waits beside it instead.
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
  const facingMe = (foe.facing === 1) === (dx < 0);
  const inLane = Math.abs(dz) <= Z_HIT_RANGE;

  if (p.runGuardChance > 0) {
    const rushing = (foe.state === 'run' || foe.state === 'move' && foe.moveId === 'runAttack') && facingMe && inLane;
    if (!rushing) mind.runGuard = null;
    else if (Math.abs(dx) <= RUN_GUARD_RANGE_X) {
      if (mind.runGuard === null) mind.runGuard = mind.rng.next() < p.runGuardChance;
      if (mind.runGuard) mind.guardFor = Math.max(mind.guardFor, p.guardTicks);
    }
  }

  if (p.guardChance > 0) {
    const started = foe.state === 'move' && mind.foeState !== 'move';
    mind.foeState = foe.state;
    if (started && facingMe && Math.abs(dx) <= GUARD_RANGE_X && inLane && mind.rng.next() < p.guardChance) {
      mind.guardFor = p.guardTicks;
    }
  }
  if (mind.guardFor > 0) { mind.guardFor--; return Button.Defend; }

  const waiting = cannotBeHit(foe);
  // when due, a special fires as soon as one fits (the timer waits at 0 until then)
  if (--mind.specialIn <= 0 && !waiting) {
    const cmd = pickSpecial(f, mind, Math.abs(dx), inLane);
    if (cmd !== null) {
      mind.specialIn = nextSpecialIn(mind.rng, p);
      mind.script = commandScript(cmd, fwd);
      return mind.script.shift()!;
    }
  }

  let out = 0;
  const near = Math.abs(dx) <= ATTACK_RANGE_X;
  if (!near) out |= fwd;
  if (Math.abs(dz) > Z_HIT_RANGE - 4) out |= dz > 0 ? Button.Down : Button.Up;
  if (near && inLane && !waiting && world.tick % p.attackPeriod === 0) out |= Button.Attack;
  return out;
}
