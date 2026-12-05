import { Z_HIT_RANGE } from './constants';
import { Button } from './input';
import { ITEM_SPECS, heldItem } from './items';
import { createRng, type Rng } from './rng';
import type { Fighter, Item, StateId, World } from './world';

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
  /** NPC knobs (absent = arena bot behaviour). Foes are seen this many ticks late (from their history). */
  reaction?: number;
  /** attack tokens: only this many AI fighters (nearest first) close in on one foe; the rest circle at TOKEN_RING px */
  tokens?: number;
  /** ranged: prefers to stand this far away in x and shoot (specials) from there */
  keepAway?: number;
  /** goes for loose items: drinks when hurt or low on MP, weapons and throwables when nothing is held */
  useItems?: boolean;
  /** never uses specials (grunts) */
  noSpecials?: boolean;
}

/** Serialisable in-sim AI state on a Fighter (a BotMind whose RNG is kept as its state number). */
export interface AiState extends Omit<BotMind, 'rng'> { rngState: number }

export function createAiState(seed: number, profile: BotProfile): AiState {
  const rng = createRng(seed);
  const mind = { rng, profile: { ...profile }, specialIn: 0, script: [], guardFor: 0, foeState: null, runGuard: null, targetId: null } as BotMind;
  mind.specialIn = nextSpecialIn(rng, profile);
  const { rng: _r, ...rest } = mind;
  return { ...rest, rngState: rng.state() };
}

/** One tick of in-sim AI for an AI-driven fighter: runs botInput on a mind rebuilt from (and written back to) f.ai. */
export function aiInput(w: World, f: Fighter): number {
  const ai = f.ai!;
  const rng = createRng(ai.rngState);
  const { rngState: _s, ...rest } = ai;
  const mind: BotMind = { ...rest, rng };
  const out = botInput(w, f.id, mind);
  ai.specialIn = mind.specialIn; ai.script = mind.script; ai.guardFor = mind.guardFor;
  ai.foeState = mind.foeState; ai.runGuard = mind.runGuard; ai.targetId = mind.targetId; ai.rngState = rng.state();
  return out;
}

/** px from its foe at which an AI without an attack token waits */
export const TOKEN_RING = 190;
/** half-width (px) of the band around TOKEN_RING a waiting AI is content to stand in */
const TOKEN_BAND = 50;
/** an AI walks to a loose item within this many x px, or any that is nearer than its foe */
const ITEM_SEEK_RANGE = 220;
/** ...unless its foe is within this many x px (then it fights, except for an item at its feet) */
const ITEM_IGNORE_FOE_X = 150;

export const BOT_PROFILES: Readonly<Record<BotDifficulty, Readonly<BotProfile>>> = {
  // every arena bot (and co-op bot seat, and scroll helper) picks up and uses items like the campaign NPCs do
  easy: { attackPeriod: 12, specialMin: 120, specialSpread: 120, guardChance: 0, guardTicks: 0, runGuardChance: 0, aimSpecials: false, useItems: true },
  // normal keeps the Phase 2 attack and special timing, so netload numbers stay comparable
  normal: { attackPeriod: 6, specialMin: 60, specialSpread: 60, guardChance: 0, guardTicks: 10, runGuardChance: 0.35, aimSpecials: true, useItems: true },
  hard: { attackPeriod: 4, specialMin: 40, specialSpread: 40, guardChance: 0.4, guardTicks: 10, runGuardChance: 0.8, aimSpecials: true, useItems: true },
};

/** Bot memory: its own RNG (seeded per seat, never world.rng), the special-move script in progress, guard state. */
export interface BotMind {
  rng: Rng; profile: BotProfile; specialIn: number; script: number[];
  guardFor: number; foeState: StateId | null;
  /** this run's guard roll: null until the running foe comes in range, reset when it stops running */ runGuard: boolean | null;
  /** the foe it went for last tick (stickyTarget); null at first. Optional so older snapshots and hand-made minds load. */
  targetId?: number | null;
}

/** swing range: inside every fighter's basic reach (BASIC_HITBOXES ~55 px + the target's half width), so swings land */
const ATTACK_RANGE_X = 64;
const GUARD_RANGE_X = 110;
/** a foe running at the bot is guarded against from this far out */
const RUN_GUARD_RANGE_X = 160;

const nextSpecialIn = (rng: Rng, p: BotProfile) => p.specialMin + Math.floor(rng.next() * p.specialSpread);

export function createBotMind(rng: Rng, difficulty: BotDifficulty = 'normal'): BotMind {
  const profile = BOT_PROFILES[difficulty];
  return { rng, profile, specialIn: nextSpecialIn(rng, profile), script: [], guardFor: 0, foeState: null, runGuard: null, targetId: null };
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

/** A new nearest foe must be this many px nearer than the current one before a bot switches to it. */
const TARGET_STICK = 80;

/**
 * botTarget, but it keeps last tick's foe while that one is still fair game and not much farther than the nearest. Without
 * this, a fighter standing between two foes switched target (and turned round) every time one of them stepped.
 */
function stickyTarget(w: World, f: Fighter, mind: BotMind): Fighter | null {
  const best = botTarget(w, f);
  const prev = mind.targetId === null || mind.targetId === undefined ? null : w.fighters[mind.targetId];
  let foe = best;
  if (best && prev && prev !== best && prev.team !== f.team && prev.state !== 'ko' && (prev.respawnInvuln <= 0 || best.respawnInvuln > 0)) {
    const dist = (t: Fighter) => Math.sqrt((t.x - f.x) * (t.x - f.x) + (t.z - f.z) * (t.z - f.z));
    if (dist(prev) < dist(best) + TARGET_STICK) foe = prev;
  }
  mind.targetId = foe ? foe.id : null;
  return foe;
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
  const foe = stickyTarget(world, f, mind);
  if (!foe) return 0;
  const p = mind.profile;
  const seen = seenFoe(foe, p.reaction ?? 0);
  const dx = seen.x - f.x, dz = seen.z - f.z;
  const fwd = dx < 0 ? Button.Left : Button.Right;
  const facingMe = (seen.facing === 1) === (dx < 0);
  const inLane = Math.abs(dz) <= Z_HIT_RANGE;

  if (p.runGuardChance > 0) {
    const rushing = (seen.state === 'run' || seen.state === 'move' && seen.moveId === 'runAttack') && facingMe && inLane;
    if (!rushing) mind.runGuard = null;
    else if (Math.abs(dx) <= RUN_GUARD_RANGE_X) {
      if (mind.runGuard === null) mind.runGuard = mind.rng.next() < p.runGuardChance;
      if (mind.runGuard) mind.guardFor = Math.max(mind.guardFor, p.guardTicks);
    }
  }

  if (p.guardChance > 0) {
    const started = seen.state === 'move' && mind.foeState !== 'move';
    mind.foeState = seen.state;
    if (started && facingMe && Math.abs(dx) <= GUARD_RANGE_X && inLane && mind.rng.next() < p.guardChance) {
      mind.guardFor = p.guardTicks;
    }
  }
  if (mind.guardFor > 0) { mind.guardFor--; return Button.Defend; }

  const waiting = cannotBeHit(foe);
  // when due, a special fires as soon as one fits (the timer waits at 0 until then)
  if (!p.noSpecials && --mind.specialIn <= 0 && !waiting) {
    const cmd = pickSpecial(f, mind, Math.abs(dx), inLane);
    if (cmd !== null) {
      mind.specialIn = nextSpecialIn(mind.rng, p);
      mind.script = commandScript(cmd, fwd);
      if (p.keepAway !== undefined) mind.script.unshift(fwd); // ranged NPCs may stand facing away: turn first
      return mind.script.shift()!;
    }
  }

  const npc = npcMove(world, f, foe, seen, mind, fwd, inLane, waiting);
  if (npc !== null) return npc;

  let out = 0;
  const near = Math.abs(dx) <= ATTACK_RANGE_X;
  if (Math.abs(dz) > Z_HIT_RANGE - 4) out |= dz > 0 ? Button.Down : Button.Up;
  if (!near) return out | fwd;
  if ((f.facing === 1) !== (dx > 0)) return out | turnAround(world, f, dx, fwd); // in range but facing away: swings miss
  if (inLane && !waiting && world.tick % p.attackPeriod === 0) out |= Button.Attack;
  return out;
}

/** Closer than this (px in x) a turn-around step could carry the bot past its foe, so it backs off first. */
const TURN_ROOM_X = 24;

/**
 * In range of its foe but facing away (they crossed, or it was knocked past): without this it swung at the air forever.
 * Too close, it keeps walking the way it faces (it is facing away, so that is backing off) until there is room; then a
 * single tap turns it. Taps are only on idle/walk ticks and every other tick, so they never read as a double tap (run).
 */
function turnAround(w: World, f: Fighter, dx: number, fwd: number): number {
  if (Math.abs(dx) < TURN_ROOM_X) return f.facing === 1 ? Button.Right : Button.Left;
  if ((f.state !== 'idle' && f.state !== 'walk') || w.tick % 2 === 1) return 0;
  return fwd;
}

/** Where (and in what state) an AI with a reaction delay believes its foe is: the foe's history `delay` ticks back. */
function seenFoe(foe: Fighter, delay: number): { x: number; z: number; state: StateId; facing: 1 | -1; moveId: string | null } {
  if (delay <= 0) return foe;
  const h = foe.history[foe.history.length - 1 - delay];
  return h ?? foe;
}

/** Rank of f among same-team AI fighters chasing `foe` (nearest first, id on ties); 0 = closest. */
function tokenRank(w: World, f: Fighter, foe: Fighter): number {
  const d = (a: Fighter) => (a.x - foe.x) * (a.x - foe.x) + (a.z - foe.z) * (a.z - foe.z);
  const mine = d(f);
  let rank = 0;
  for (const o of w.fighters) {
    if (o === f || !o.ai || o.team !== f.team || o.state === 'ko' || o.summonedBy !== null) continue;
    const theirs = o.ai.targetId ?? botTarget(w, o)?.id;
    if (theirs !== foe.id) continue;
    const od = d(o);
    if (od < mine || (od === mine && o.id < f.id)) rank++;
  }
  return rank;
}

/** Nearest loose item worth walking to, or null. */
function wantedItem(w: World, f: Fighter): Item | null {
  let best: Item | null = null, bd = Infinity;
  const hurt = f.hp < f.def.stats.hp * 0.6, dry = f.mp < 100;
  for (const c of w.items) {
    if (c.gone || c.heldBy !== null || c.thrownBy !== null || c.y !== 0) continue;
    const s = ITEM_SPECS[c.kind];
    if (s.use === 'drink' && !((s.heal && hurt) || (s.mana && dry))) continue;
    if (s.use === 'read' && f.summonedBy !== null) continue;
    const d = Math.abs(c.x - f.x) + Math.abs(c.z - f.z) * 2;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

/**
 * NPC behaviour on top of the arena bot (only for profiles with NPC knobs). Returns null to fall through to the plain bot
 * walk-and-attack. Order: use or fetch items, keep away (ranged), wait for an attack token.
 */
function npcMove(
  w: World, f: Fighter, foe: Fighter, seen: { x: number; z: number }, mind: BotMind, fwd: number, inLane: boolean, waiting: boolean,
): number | null {
  const p = mind.profile;
  const dx = seen.x - f.x, dz = seen.z - f.z;
  const zDir = Math.abs(dz) > Z_HIT_RANGE - 4 ? (dz > 0 ? Button.Down : Button.Up) : 0;
  const held = heldItem(w, f);
  if (p.useItems) {
    if (held && ITEM_SPECS[held.kind].use === 'throw') {
      const facing = (f.facing === 1) === (dx > 0);
      if (inLane && Math.abs(dx) <= 360 && !waiting) return facing ? Button.Attack : fwd; // turn, then throw
      // a downed foe close by: stand (walking at it from on top of it flips left and right as their x cross)
      if (waiting && Math.abs(dx) < 120) return zDir;
      return fwd | zDir;
    }
    if (held && ITEM_SPECS[held.kind].use === 'weapon' && inLane && Math.abs(dx) > 200 && Math.abs(dx) < 380 && !waiting
      && mind.rng.next() < 0.02) {
      mind.script = [0, Button.Attack];
      return Button.Defend;
    }
    if (!held) {
      const c = wantedItem(w, f);
      // never turn its back on a foe that is right there for an item that is not underfoot
      const reach = c ? Math.abs(c.x - f.x) : Infinity;
      const pressed = Math.abs(dx) < ITEM_IGNORE_FOE_X && reach > 24;
      if (c && !pressed && (reach < ITEM_SEEK_RANGE || reach < Math.abs(dx))) {
        const ix = c.x - f.x, iz = c.z - f.z;
        if (Math.abs(ix) < 24 && Math.abs(iz) < Z_HIT_RANGE - 2) return w.tick % 2 === 0 ? Button.Attack : 0;
        let out: number = ix < 0 ? Button.Left : Button.Right;
        if (Math.abs(ix) < 12) out = 0;
        if (Math.abs(iz) >= Z_HIT_RANGE - 2) out |= iz > 0 ? Button.Down : Button.Up;
        return out;
      }
    }
  }
  if (p.keepAway !== undefined) {
    const adx = Math.abs(dx);
    if (adx < p.keepAway - 60) {
      const back = dx < 0 ? Button.Right : Button.Left;
      if (atWall(w, f, back, (f.facing === 1) === (dx > 0))) return null; // cornered: stand and fight like a melee bot
      return back | zDir;
    }
    if (adx > p.keepAway + 80) return fwd | zDir;
    // in band: stop a retreat run (Defend, so no double tap starts another run) and line up in depth. It turns to face the
    // foe only as part of a shot (the main loop's special script starts with a forward press).
    if (f.state === 'run') return Button.Defend;
    return zDir;
  }
  if (p.tokens !== undefined && tokenRank(w, f, foe) >= p.tokens) return tokenWait(w, f, dx, fwd, zDir);
  return null;
}

/**
 * Too close to the wall behind it to back off further. Facing the foe it stops 120 px out, backing off it goes to 60:
 * without that gap, turning to face the foe (one step forward) would take it back out of the wall zone and it would
 * turn away again.
 */
function atWall(w: World, f: Fighter, back: number, facingFoe: boolean): boolean {
  const margin = facingFoe ? 120 : 60;
  return back === Button.Left ? f.x < margin : f.x > w.stage.width - margin;
}

/**
 * An AI without an attack token holds a band around TOKEN_RING px from its foe rather than an exact spot: a fixed spot
 * made it step past, turn, step back and turn again every tick (and the alternating taps read as double taps, so it
 * ran back and forth). It backs off when inside the band, closes in when outside, and inside it only turns to face the
 * foe once and stands. Running is stopped with Defend (a held direction never double taps).
 */
function tokenWait(w: World, f: Fighter, dx: number, fwd: number, zDir: number): number {
  const adx = Math.abs(dx);
  if (f.state === 'run') return Button.Defend;
  const facingFoe = (f.facing === 1) === (dx > 0);
  // facing away means it is already backing off: it keeps going to the middle of the band before it turns (hysteresis)
  if (adx < TOKEN_RING - (facingFoe ? TOKEN_BAND : 0)) {
    const back = dx < 0 ? Button.Right : Button.Left;
    if (!atWall(w, f, back, facingFoe)) return back | zDir;
  } else if (adx > TOKEN_RING + TOKEN_BAND) return fwd | zDir;
  // a single tap turns it (walking one step toward the foe); the next tick it stands, so no double tap can follow
  const canTurn = f.state === 'idle' || f.state === 'walk';
  return (facingFoe || !canTurn || w.tick % 2 === 1 ? 0 : fwd) | zDir;
}
