import { GRAVITY, Z_HIT_RANGE } from './constants';
import { Button } from './input';
import { ITEM_SPECS, heldItem, nearbyPickable } from './items';
import { hazardStep } from './moments';
import { DEFAULT_SPAWN } from './projectiles';
import { moveOf } from './moves';
import { createRng, type Rng } from './rng';
import type { CommandId, Hitbox, MoveDef } from './schema';
import { hasStatus } from './status';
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
  /** ranged, with keepAway: every `min` to `min + spread` ticks it steps in to where its whole basic combo of shots reaches, fires it, then backs off again */
  shotCombo?: { min: number; spread: number };
  /** fights at the length of its own weapon: swings from as far as its whole combo reaches, and uses melee specials from as far as they carry */
  usesReach?: boolean;
  /** goes for loose items: drinks when hurt or low on MP, weapons and throwables when nothing is held */
  useItems?: boolean;
  /** never uses specials (grunts) */
  noSpecials?: boolean;
  /** Combo knobs (absent = 0 = never; 'easy' and campaign NPCs leave them out). Each is rolled once per basic move played:
   *  chance to take a directional branch (MoveDef.branches) that suits the moment instead of the plain chain */
  branchChance?: number;
  /** chance to hit-confirm a basic with a cancel window (MoveDef.cancel) into its best affordable special */
  cancelChance?: number;
  /** chance to jump-cancel a launcher that connected (cancel.jump) and chase the airborne target with the jump attack */
  chaseChance?: number;
  /** chance, rolled once per wind-up, to jump a stage-wide strike (Hitbox.stageWide, Malcor's Collapse); absent = never, draws no rng */
  dodgeChance?: number;
}

/** What the bot means to do with the basic move it is playing, decided once on the first tick it sees that move. */
export interface ComboPlan {
  moveId: string; /** last frame index seen: a lower one means the move restarted */ frame: number;
  /** branch move id to steer the chain press into, or null for the plain chain */ branch: string | null;
  /** command to cancel into once the move connects, or null */ cancel: CommandId | null;
  /** jump-cancel this launcher once it connects and chase */ chase: boolean;
}

/** Serialisable in-sim AI state on a Fighter (a BotMind whose RNG is kept as its state number). */
export interface AiState extends Omit<BotMind, 'rng'> { rngState: number }

export function createAiState(seed: number, profile: BotProfile): AiState {
  const rng = createRng(seed);
  const mind = { rng, profile: { ...profile }, specialIn: 0, script: [], guardFor: 0, foeState: null, runGuard: null, targetId: null, plan: null, chase: null, dodge: null } as BotMind;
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
  ai.plan = mind.plan ?? null; ai.chase = mind.chase ?? null; ai.dodge = mind.dodge ?? null;
  if (mind.comboIn !== undefined) ai.comboIn = mind.comboIn;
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
  easy: { attackPeriod: 12, specialMin: 120, specialSpread: 120, guardChance: 0, guardTicks: 0, runGuardChance: 0, aimSpecials: false, useItems: true, dodgeChance: 0.35 },
  // normal keeps the Phase 2 attack and special timing, so netload numbers stay comparable
  normal: {
    attackPeriod: 6, specialMin: 60, specialSpread: 60, guardChance: 0, guardTicks: 10, runGuardChance: 0.35, aimSpecials: true, useItems: true,
    branchChance: 0.5, cancelChance: 0.5, chaseChance: 0.6, dodgeChance: 0.7,
  },
  hard: {
    attackPeriod: 4, specialMin: 40, specialSpread: 40, guardChance: 0.4, guardTicks: 10, runGuardChance: 0.8, aimSpecials: true, useItems: true,
    branchChance: 0.85, cancelChance: 0.9, chaseChance: 0.9, dodgeChance: 0.9,
  },
};

/** Bot memory: its own RNG (seeded per seat, never world.rng), the special-move script in progress, guard state. */
export interface BotMind {
  rng: Rng; profile: BotProfile; specialIn: number; script: number[];
  guardFor: number; foeState: StateId | null;
  /** this run's guard roll: null until the running foe comes in range, reset when it stops running */ runGuard: boolean | null;
  /** the foe it went for last tick (stickyTarget); null at first. Optional so older snapshots and hand-made minds load. */
  targetId?: number | null;
  /** the combo plan for the basic move in progress (see ComboPlan); optional like targetId */ plan?: ComboPlan | null;
  /** id of the airborne foe a jump-cancel chase is after, else null */ chase?: number | null;
  /** this stage-wide wind-up's roll: ticks before the strike to jump at, 0 = it misses the cue; null = none coming */ dodge?: number | null;
  /** ticks until a ranged NPC's next combo (BotProfile.shotCombo), below 0 while it steps in for one; only those NPCs have it */ comboIn?: number;
}

/** swing range: inside every fighter's basic reach (BASIC_HITBOXES ~55 px + the target's half width), so swings land */
const ATTACK_RANGE_X = 64;
/** How far a move's strikes reach in front of its user, the slide while they are active included; 0 when it has none. */
function moveReach(m: MoveDef | undefined): number {
  return Math.max(0, ...(m?.frames ?? []).map((fr) => (fr.hitbox ? fr.hitbox.x + fr.hitbox.w + (fr.vx ?? 0) * fr.ticks : 0)));
}
/** Where a bot stops and swings: ATTACK_RANGE_X, or for one that uses its reach the shortest strike of its basic combo (so no hit of it falls short). */
function swingRange(f: Fighter, p: BotProfile): number {
  if (!p.usesReach || f.heldItemId !== null) return ATTACK_RANGE_X;
  return Math.max(ATTACK_RANGE_X, Math.min(...['attack1', 'attack2', 'attack3'].map((id) => moveReach(f.def.moves[id]) || Infinity)));
}
/** From how far out a shooter's whole basic combo lands: its shortest-lived shot, from where shots leave (the foe's width is the margin). */
function shotReach(f: Fighter): number {
  return Math.min(...['attack1', 'attack2', 'attack3'].flatMap((id) => (f.def.moves[id]?.frames ?? []).flatMap((fr) => {
    const s = fr.spawn && f.def.projectiles?.[fr.spawn.projectile];
    return s ? [DEFAULT_SPAWN.x + s.speed * s.ttl] : [];
  })));
}
const GUARD_RANGE_X = 110;
/** a foe running at the bot is guarded against from this far out */
const RUN_GUARD_RANGE_X = 160;

const nextSpecialIn = (rng: Rng, p: BotProfile) => p.specialMin + Math.floor(rng.next() * p.specialSpread);

export function createBotMind(rng: Rng, difficulty: BotDifficulty = 'normal'): BotMind {
  const profile = BOT_PROFILES[difficulty];
  return { rng, profile, specialIn: nextSpecialIn(rng, profile), script: [], guardFor: 0, foeState: null, runGuard: null, targetId: null, plan: null, chase: null, dodge: null };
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
 * that fit: none unless lined up in depth, melee ones only within MELEE_RANGE_X (or `carry`: their own reach). Null (no rng drawn) when none fits.
 */
function pickSpecial(f: Fighter, mind: BotMind, absDx: number, inLane: boolean, carry: boolean): string | null {
  const aim = mind.profile.aimSpecials;
  if (aim && !inLane) return null;
  // a bot that hit-confirms keeps the MP for its payoff cancel in hand
  const reserve = (mind.profile.cancelChance ?? 0) > 0 ? payoffCost(f) : 0;
  const cmds = (Object.keys(f.def.commands) as (keyof typeof f.def.commands)[]).sort().filter((c) => {
    const move = f.def.moves[f.def.commands[c]!];
    if (!move || f.mp - (move.mpCost ?? 0) < reserve) return false;
    return !aim || absDx <= (carry ? Math.max(MELEE_RANGE_X, moveReach(move)) : MELEE_RANGE_X) || !move.frames.some((fr) => fr.hitbox);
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
  // a player's bot gets out from under a stage hazard; campaign enemies never look up, so they can be lured into one
  const clear = f.ai === null && f.y === 0 ? hazardStep(world, f) : null;
  if (clear !== null) { mind.script = []; return clear > 0 ? Button.Down : Button.Up; }
  const dodge = dodgeInput(world, f, mind);
  if (dodge !== null) return dodge;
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

  const combo = comboInput(world, f, foe, mind);
  if (combo !== null) return combo;

  const waiting = cannotBeHit(foe);
  // when due, a special fires as soon as one fits (the timer waits at 0 until then). Never from inside a move with branches
  // or a cancel window: there the command's presses would cancel it or steer its chain into a branch by accident (cancels
  // are planned in comboInput). Moves without either (every campaign NPC move) are unaffected.
  if (!p.noSpecials && --mind.specialIn <= 0 && !waiting && !inComboMove(f)) {
    // one waiting for its turn (no attack token) does not lunge in from the ring
    const carry = p.usesReach === true && (p.tokens === undefined || tokenRank(world, f, foe) < p.tokens);
    const cmd = pickSpecial(f, mind, Math.abs(dx), inLane, carry);
    if (cmd !== null) {
      mind.specialIn = nextSpecialIn(mind.rng, p);
      mind.script = commandScript(cmd, fwd);
      if (p.keepAway !== undefined) mind.script.unshift(fwd); // ranged NPCs may stand facing away: turn first
      return mind.script.shift()!;
    }
  }

  const npc = npcMove(world, f, foe, seen, mind, fwd, inLane, waiting);
  if (npc !== null) return chainPress(f, npc);

  let out = 0;
  const near = Math.abs(dx) <= swingRange(f, p);
  if (Math.abs(dz) > Z_HIT_RANGE - 4) out |= dz > 0 ? Button.Down : Button.Up;
  if (!near) return out | fwd;
  if ((f.facing === 1) !== (dx > 0)) return out | turnAround(world, f, dx, fwd); // in range but facing away: swings miss
  if (inLane && !waiting && world.tick % p.attackPeriod === 0) out |= Button.Attack;
  return chainPress(f, out);
}

/** Ticks until an enemy's stage-wide strike lands, or null when none is winding up. */
function shockIn(w: World, f: Fighter): number | null {
  let soonest: number | null = null;
  for (const t of w.fighters) {
    if (t.team === f.team || t.state !== 'move' || t.moveId === null) continue;
    const frames = moveOf(t, t.moveId)?.frames;
    if (!frames?.[t.frameIndex + 1]?.hitbox?.stageWide) continue;
    const left = frames[t.frameIndex]!.ticks - t.frameTick;
    if (soonest === null || left < soonest) soonest = left;
  }
  return soonest;
}

/** A bot jumps a stage-wide strike this many ticks before it lands: LEAD_MIN + [0, LEAD_SPREAD). A standing jump clears it from about 2 to 14. */
const LEAD_MIN = 5, LEAD_SPREAD = 6;
/** ...and stops starting anything new this many ticks before that, so it is free to jump. */
const LEAD_READY = 6;

/** Jumping a stage-wide strike: decided once per wind-up, then it gets ready and jumps on its cue. Null = carry on as usual. */
function dodgeInput(w: World, f: Fighter, mind: BotMind): number | null {
  const chance = mind.profile.dodgeChance ?? 0;
  if (chance <= 0) return null;
  const left = shockIn(w, f);
  if (left === null) { mind.dodge = null; return null; }
  if (mind.dodge === null || mind.dodge === undefined) mind.dodge = mind.rng.next() < chance ? LEAD_MIN + Math.floor(mind.rng.next() * LEAD_SPREAD) : 0;
  if (mind.dodge === 0 || f.y > 0 || left > mind.dodge + LEAD_READY) return null;
  mind.script = [];
  if (left > mind.dodge) return 0;
  return f.input.last() & Button.Jump ? 0 : Button.Jump; // presses are edges
}

/** Closer than this (px in x) a turn-around step could carry the bot past its foe, so it backs off first. */
const TURN_ROOM_X = 24;
/** Within this many px of a stage wall a bot facing it cannot back off any further. */
const WALL_PIN_PX = 12;

/**
 * In range of its foe but facing away (they crossed, or it was knocked past): without this it swung at the air forever.
 * Too close, it keeps walking the way it faces (it is facing away, so that is backing off) until there is room; then a
 * single tap turns it. Taps are only on idle/walk ticks and every other tick, so they never read as a double tap (run).
 */
function turnAround(w: World, f: Fighter, dx: number, fwd: number): number {
  // backing off needs room behind it: pinned against the stage wall (a wall stops the walk) it would push into the wall
  // forever, so it turns on the spot instead
  const pinned = f.facing === 1 ? f.x >= w.stage.width - WALL_PIN_PX : f.x <= WALL_PIN_PX;
  if (Math.abs(dx) < TURN_ROOM_X && !pinned) return f.facing === 1 ? Button.Right : Button.Left;
  if ((f.state !== 'idle' && f.state !== 'walk') || w.tick % 2 === 1) return 0;
  return fwd;
}

/** A training dummy that blocks: turns to its nearest foe (a block only covers the front), then holds Defend. */
export function blockingDummyInput(w: World, seat: number): number {
  const f = w.fighters[seat];
  const foe = f && f.state !== 'ko' ? botTarget(w, f) : null;
  if (!f || !foe || foe.x === f.x || (f.facing === 1) === (foe.x > f.x)) return Button.Defend;
  // facing away: let go of the block, then one tap turns it
  return (f.state === 'idle' || f.state === 'walk') && w.tick % 2 === 0 ? (foe.x < f.x ? Button.Left : Button.Right) : 0;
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
      if (inLane && Math.abs(dx) <= 360 && !waiting) {
        // turn, then throw. Pulsed: only a fresh press throws, and one held since the pick-up never would
        return !facing ? turnAround(w, f, dx, fwd) : w.tick % 2 === 0 ? Button.Attack : 0;
      }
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
    const shots = p.shotCombo ? shotCombo(w, f, foe, mind, dx, fwd, zDir, inLane, waiting) : null;
    if (shots !== null) return shots;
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

/** Closer than this a shooter would rather back off than start its combo. */
const SHOT_MIN_X = 90;
/** No special for this many ticks from the start of a shot combo, so the two never run together. */
const SHOT_REST = 60;
/** Ticks a shooter gives itself to step in and line up, and the wait before it tries again when it could not. */
const SHOT_COMMIT = 60;
const SHOT_RETRY = 20;

/** A shooter's combo (BotProfile.shotCombo): when due and it holds an attack token, step in, line up, face the foe and fire all three. Null = not now. */
function shotCombo(w: World, f: Fighter, foe: Fighter, mind: BotMind, dx: number, fwd: number, zDir: number, inLane: boolean, waiting: boolean): number | null {
  const every = mind.profile.shotCombo!;
  if (f.state === 'move' && (f.moveId === 'attack1' || f.moveId === 'attack2')) return w.tick % 2 === 0 ? Button.Attack : 0; // chain on
  mind.comboIn = (mind.comboIn ?? every.min) - 1;
  if (mind.comboIn > 0) return null;
  const adx = Math.abs(dx), tokens = mind.profile.tokens;
  // Attack would swing or pick up the item instead; a foe that is down or too close is no target
  const no = waiting || adx < SHOT_MIN_X || f.heldItemId !== null || nearbyPickable(w, f) !== null;
  // the token is asked for once: from then on (below 0) it sees the step in through, or it would dither as the nearest changes
  const taken = mind.comboIn < 0;
  if (no || mind.comboIn < -SHOT_COMMIT || (!taken && tokens !== undefined && tokenRank(w, f, foe) >= tokens)) {
    mind.comboIn = SHOT_RETRY;
    return null;
  }
  if (f.state === 'run') return Button.Defend;
  if (adx > shotReach(f)) return fwd | zDir;
  if (!inLane) return zDir;
  if (f.state !== 'idle' && f.state !== 'walk') return 0;
  mind.comboIn = every.min + Math.floor(mind.rng.next() * every.spread);
  mind.specialIn = Math.max(mind.specialIn, SHOT_REST);
  mind.script = (f.facing === 1) === (dx > 0) ? [Button.Attack] : [fwd, 0, Button.Attack]; // turn first if it was backing off
  return 0; // a fresh press: whatever was held is let go first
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

// ---------------------------------------------------------------------------------------------------------------------
// Combos: directional branches, hit-confirm cancels and the launcher's jump-cancel chase. Everything is read from the
// character's own move data (branches, cancel, hitboxes, MP costs), never from fighter names, and gated by the profile's
// branchChance / cancelChance / chaseChance (absent = never, and then no rng is drawn).

const DIRS = Button.Up | Button.Down | Button.Left | Button.Right;
/** The move the fighter is playing, when it has directional branches or a cancel window (a basic of the combo layer). */
const comboMove = (f: Fighter): MoveDef | undefined => {
  const m = f.state === 'move' && f.moveId !== null ? moveOf(f, f.moveId) : undefined;
  return m && (m.branches || m.cancel) ? m : undefined;
};
const inComboMove = (f: Fighter): boolean => comboMove(f) !== undefined;
/** a hit that pushes this far (px) is an escape tool (it sends the foe away), saved for when the bot is behind on life */
const ESCAPE_PUSH = 160;
/** a low hitbox (at the feet) with a full knockdown (fall >= KNOCKDOWN_FALL) is a trip */
const KNOCKDOWN_FALL = 60;
/** ticks a bot remembers its foe guarding */
const GUARD_MEMORY = 20;

const airborne = (t: Fighter): boolean => t.y > 0 || t.state === 'fall';
/** the foe is guarding, or guarded within the last GUARD_MEMORY ticks (a blocked hit puts it in hurt for a moment) */
const guarding = (t: Fighter): boolean => t.state === 'defend' || t.history.slice(-GUARD_MEMORY).some((h) => h.state === 'defend');
const lifeFrac = (t: Fighter): number => t.hp / t.def.stats.hp;
const facingBit = (f: Fighter): number => (f.facing === 1 ? Button.Right : Button.Left);
const toward = (f: Fighter, t: Fighter): number => (t.x < f.x ? Button.Left : Button.Right);

/** The first frame of a move that carries a hitbox, with the ticks before it, or null. */
function firstHit(m: MoveDef): { hb: Hitbox; startup: number; ticks: number } | null {
  let startup = 0;
  for (const fr of m.frames) {
    if (fr.hitbox) return { hb: fr.hitbox, startup, ticks: fr.ticks };
    startup += fr.ticks;
  }
  return null;
}

/** The hit a special lands: its first hitbox, else the first projectile it spawns that has a hit. */
function specialHit(f: Fighter, m: MoveDef): { push?: number } | null {
  const h = firstHit(m);
  if (h) return h.hb;
  for (const fr of m.frames) {
    const p = fr.spawn ? f.def.projectiles?.[fr.spawn.projectile] : undefined;
    if (p?.hit) return p.hit;
  }
  return null;
}

/** A special worth cancelling into: it strikes, shoots something that hits, grabs or plays back a copy, and needs no more
 *  than a target (not a turret). Buffs, walls and teleports do nothing to the foe on their own. */
function cashable(f: Fighter, sp: MoveDef): boolean {
  const req = sp.frames[0]?.requires;
  if (req !== undefined && req !== 'target') return false;
  return specialHit(f, sp) !== null || sp.frames.some((fr) => fr.playback || fr.grab);
}

/** MP of the dearest special any of the character's cancel windows can cash in (0 without one): the bot's MP reserve. */
function payoffCost(f: Fighter): number {
  let best = 0;
  for (const m of Object.values(f.def.moves)) {
    if (!m.cancel) continue;
    for (const id of m.cancel.into ?? Object.values(f.def.commands)) {
      const sp = f.def.moves[id];
      if (sp && cashable(f, sp)) best = Math.max(best, sp.mpCost ?? 0);
    }
  }
  return best;
}

/**
 * The command to hit-confirm `move` into: among the specials its cancel window allows, the most expensive one the bot can
 * afford now (the payoff), skipping ones that do nothing to the foe (buffs, walls, teleports), a playback with nothing
 * stored, ones that need something other than a target, and escape tools unless the bot is behind on life. Null if none.
 */
function cancelCommand(f: Fighter, foe: Fighter, move: MoveDef): CommandId | null {
  const c = move.cancel;
  if (!c) return null;
  let best: CommandId | null = null, bestCost = -1;
  for (const cmd of (Object.keys(f.def.commands) as CommandId[]).sort()) {
    const id = f.def.commands[cmd]!;
    const sp = f.def.moves[id];
    if (!sp || (c.into && !c.into.includes(id))) continue;
    const cost = sp.mpCost ?? 0;
    if (f.mp < cost || cost <= bestCost) continue;
    if (!cashable(f, sp) || (sp.frames.some((fr) => fr.playback) && f.sample === null)) continue;
    if ((specialHit(f, sp)?.push ?? 0) >= ESCAPE_PUSH && lifeFrac(f) >= lifeFrac(foe)) continue;
    best = cmd; bestCost = cost;
  }
  return best;
}

/** Can this bot chase a launch: chase knob on, a jump attack of its own, empty hands (a weapon swaps the jump attack). */
const canChase = (f: Fighter, p: BotProfile): boolean => (p.chaseChance ?? 0) > 0 && !!moveOf(f, 'jumpAttack') && f.heldItemId === null;

/**
 * How much the bot likes a branch right now (0 = not at all), by the branch move's own data: a launcher with a jump cancel
 * when the foe is close, on the ground, not guarding and the bot can chase; a trip (low box, full knockdown) against a
 * guard; a hit that consumes a status (ignite) when the foe carries it; a status setter when the foe lacks it; the forward
 * branch (the pusher) when the bot is behind on life and wants space.
 */
function branchWeight(f: Fighter, foe: Fighter, p: BotProfile, dir: string, m: MoveDef): number {
  if (m.cancel?.jump) {
    const ok = canChase(f, p) && !airborne(foe) && !guarding(foe) && Math.abs(foe.x - f.x) <= ATTACK_RANGE_X;
    return ok ? 4 : 0;
  }
  const hb = firstHit(m)?.hb;
  let wt = 1;
  if (hb && hb.y <= 0 && hb.fall >= KNOCKDOWN_FALL && guarding(foe)) wt += 3;
  if (hb?.ignite) wt += hasStatus(foe, 'burn') ? 4 : 0;
  if (hb?.status) wt += hasStatus(foe, hb.status.kind) ? -1 : 2;
  if (dir === 'forward' && lifeFrac(f) < lifeFrac(foe)) wt += 2;
  return Math.max(0, wt);
}

/** Decide, once per basic move, the branch, the cancel and the chase. Draws rng only for knobs that are on. */
function makePlan(f: Fighter, foe: Fighter, mind: BotMind, moveId: string, move: MoveDef): ComboPlan {
  const p = mind.profile;
  const plan: ComboPlan = { moveId, frame: f.frameIndex, branch: null, cancel: null, chase: false };
  if (move.cancel && (p.cancelChance ?? 0) > 0) {
    const cmd = cancelCommand(f, foe, move);
    if (cmd !== null && mind.rng.next() < p.cancelChance!) {
      // the next link of the string cancels into something pricier: hold the confirm for it
      const next = move.chain ? moveOf(f, move.chain) : undefined;
      const later = next?.cancel ? cancelCommand(f, foe, next) : null;
      const cost = (c: CommandId) => f.def.moves[f.def.commands[c]!]?.mpCost ?? 0;
      if (later === null || cost(later) <= cost(cmd)) plan.cancel = cmd;
    }
  }
  if (move.cancel?.jump && canChase(f, p) && mind.rng.next() < p.chaseChance!) plan.chase = true;
  if (move.branches && (p.branchChance ?? 0) > 0 && mind.rng.next() < p.branchChance!) {
    const opts: { to: string | null; wt: number }[] = move.branches.map((b) => {
      const m = moveOf(f, b.to);
      return { to: b.to, wt: m ? branchWeight(f, foe, p, b.dir, m) : 0 };
    });
    if (move.chain) opts.push({ to: null, wt: 1 });
    const total = opts.reduce((a, o) => a + o.wt, 0);
    if (total > 0) {
      let r = mind.rng.next() * total;
      for (const o of opts) { r -= o.wt; if (r < 0) { plan.branch = o.to; break; } }
    }
  }
  return plan;
}

/** The held direction that picks branch `to` of the current move (the chain press holds it with Attack). */
function branchDir(f: Fighter, move: MoveDef, to: string): number {
  const b = move.branches?.find((x) => x.to === to);
  return !b ? 0 : b.dir === 'up' ? Button.Up : b.dir === 'down' ? Button.Down : facingBit(f);
}

/**
 * Combo input for this tick, or null to fall through to the normal bot. Runs the air chase after a jump cancel, and during
 * a basic move with branches or a cancel window: the jump cancel (launcher connected, foe in the air), the cancel command
 * (connected, window open) and the branch press (Attack with the branch's direction, once).
 */
function comboInput(w: World, f: Fighter, foe: Fighter, mind: BotMind): number | null {
  if (mind.chase !== null && mind.chase !== undefined) {
    const out = chaseInput(w, f, mind);
    if (out !== null) return out;
  }
  const move = comboMove(f);
  if (!move) { mind.plan = null; return null; }
  let plan = mind.plan;
  if (!plan || plan.moveId !== f.moveId || f.frameIndex < plan.frame) plan = mind.plan = makePlan(f, foe, mind, f.moveId!, move);
  plan.frame = f.frameIndex;
  const last = f.input.last();
  const c = move.cancel;
  if (c && f.hitTargets.length > 0 && f.frameIndex >= c.from) {
    if (plan.chase && f.y <= 0 && airborne(foe) && f.hitTargets.some((h) => h.id === foe.id)) {
      if (last & Button.Jump) return 0; // presses are edges: release first
      mind.chase = foe.id;
      return Button.Jump | toward(f, foe);
    }
    if (plan.cancel !== null) {
      const cmd = plan.cancel;
      plan.cancel = null;
      const dir = cmd[1] === '>' ? facingBit(f) : DIR_BIT[cmd[1]!]!;
      const end = cmd[2] === 'J' ? Button.Jump : Button.Attack;
      const script = [Button.Defend | dir, Button.Defend | dir | end, 0];
      if (last & (Button.Defend | dir | end)) script.unshift(0);
      mind.script = script;
      return mind.script.shift()!;
    }
  }
  if (plan.branch !== null) {
    if (f.chainQueued && f.chainBranch === plan.branch) return 0; // queued: no further press may overwrite it
    if (last & Button.Attack) return 0;
    return Button.Attack | branchDir(f, move, plan.branch);
  }
  return null;
}

/** A plain chain press during a move with branches holds no direction, so a bot that did not pick a branch never takes one. */
function chainPress(f: Fighter, out: number): number {
  if (!(out & Button.Attack) || !comboMove(f)?.branches) return out;
  return out & ~DIRS;
}

/**
 * After a jump cancel: in the air, press Attack on the tick the jump attack's strike would meet the airborne foe (both
 * bodies projected along their arcs), air-jump toward a foe still above it when falling (fighters with air jumps), else
 * wait. Ends (null) once the bot or the foe is back on the ground.
 */
function chaseInput(w: World, f: Fighter, mind: BotMind): number | null {
  const t = w.fighters[mind.chase!];
  const inAir = f.state === 'jump' || (f.state === 'move' && f.y > 0);
  if (!t || !inAir || !airborne(t) || t.state === 'ko') { mind.chase = null; return null; }
  if (f.state !== 'jump' || f.airAttackUsed) return 0;
  const last = f.input.last();
  if (strikeMeets(f, t)) return last & Button.Attack ? 0 : Button.Attack;
  if (f.airJumpsLeft > 0 && f.vy < 0 && t.y > f.y && !(last & Button.Jump)) return Button.Jump | toward(f, t);
  return 0;
}

/** Would a jump attack pressed now hit `t`? Projects both bodies along their air arcs over the strike's active ticks. */
function strikeMeets(f: Fighter, t: Fighter): boolean {
  if (Math.abs(t.z - f.z) > Z_HIT_RANGE) return false;
  if ((f.facing === 1) !== (t.x > f.x)) return false;
  const m = moveOf(f, 'jumpAttack');
  const s = m ? firstHit(m) : null;
  if (!s) return Math.abs(t.x - f.x) <= ATTACK_RANGE_X * 2; // a shot from the air: fire when facing it, in lane, close
  const { hb } = s;
  const hurt = t.def.stats.hurtbox;
  const arcY = (y: number, vy: number, n: number) => y + vy * n - (GRAVITY * n * (n - 1)) / 2;
  for (let n = s.startup + 1; n <= s.startup + s.ticks; n++) {
    const fy = arcY(f.y, f.vy, n), ty = Math.max(0, arcY(t.y, t.vy, n));
    if (fy <= 0) return false; // lands before the strike comes out
    const fx = f.x + f.vx * n, tx = t.x + t.vx * n;
    const ax0 = f.facing === 1 ? fx + hb.x : fx - hb.x - hb.w;
    if (ax0 < tx + hurt.w / 2 && tx - hurt.w / 2 < ax0 + hb.w && fy + hb.y < ty + hurt.h && ty < fy + hb.y + hb.h) return true;
  }
  return false;
}
