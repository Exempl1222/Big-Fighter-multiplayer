import { MP_MAX, MP_REGEN_PER_TICK, SHOVE_SPEED, Z_HIT_RANGE } from './constants';
import { InputBuffer, type InputFrame } from './input';
import { createRng, type Rng } from './rng';
import type { CharacterDef, HitSpec, StageDef, StatusKind } from './schema';
import { resolveHits } from './combat';
import { queueButton, updateFighter } from './fighter';
import { resolveGrabs } from './grab';
import { updateHelpers, type Helper } from './helpers';
import { updateItems } from './items';
import { updateProjectiles, type Projectile } from './projectiles';
import { tickStatuses, type Status } from './status';
import { CLASSIC_RULES, type ArenaRules } from './rules';
import { updateArena, type MatchResult } from './arena';

export type StateId =
  | 'idle' | 'walk' | 'run' | 'jump' | 'move' | 'defend' | 'hurt' | 'fall' | 'lying' | 'getUp' | 'ko'
  /** caught by a grab: pinned in front of `heldBy`, no input */ | 'held';

export interface Fighter {
  id: number; def: CharacterDef; team: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; facing: 1 | -1;
  hp: number; mp: number; fall: number; /** remaining hitstun ticks while in 'hurt' */ stun: number; state: StateId; stateTick: number;
  moveId: string | null; frameIndex: number; frameTick: number; chainQueued: boolean;
  /** true once this jump's single air attack has been used; reset on each new jump */ airAttackUsed: boolean;
  hitTargets: { id: number; at: number }[]; heldItemId: number | null; input: InputBuffer;
  statuses: Status[];
  /** ticks left frozen by hit-stop (the fighter skips its update) */ hitstop: number;
  /** ticks this fighter has actually updated (not frozen by hit-stop); rehit gating counts these */ activeTicks: number;
  chargeTicks: number;
  /** id of the fighter holding this one, or null */ heldBy: number | null;
  /** id of the fighter this one holds, or null */ grabbedId: number | null;
  /** signed px of push still to travel (SHOVE_SPEED per active tick) */ shove: number;
  /** last 90 end-of-step snapshots, newest last */ history: HistoryEntry[];
  /** lives left, including the current one; a KO spends one */ stocks: number;
  /** world.tick at which a KO'd fighter with stocks left respawns; -1 = none pending */ respawnAt: number;
  /** ticks of post-respawn invulnerability left */ respawnInvuln: number;
  /** world.tick at which this fighter went out for good (last stock lost); -1 while still in */ outAt: number;
  stats: FighterStats;
  /** mimic's stored copy (see CharacterDef.mimic / MoveFrame.sample, played back by MoveFrame.playback), else null */
  sample: Sample | null;
}

/** A copied attack: a projectile (its def lives on fighter `from`'s character) or a special's strike. */
export type Sample =
  | { kind: 'projectile'; from: number; key: string }
  | { kind: 'hit'; hit: HitSpec; element: string; name: string };

export interface FighterStats {
  /** opponents this fighter KO'd (credited to the last opposing attacker that damaged them) */ kos: number;
  /** stocks lost */ falls: number;
  /** HP actually removed from opponents (overkill excluded) */ damageDealt: number;
  /** fighter id of the last opponent that damaged this fighter since its last respawn, else null */ lastHitBy: number | null;
}

export interface HistoryEntry {
  x: number; y: number; z: number; facing: 1 | -1; state: StateId; moveId: string | null; frameIndex: number;
  /** the fighter's activeTicks at this snapshot (afterimages gate rehits on it) */ activeTicks: number;
  /** hp at this snapshot (rewind heals back toward it) */ hp: number;
}
export const HISTORY_LEN = 90;

export interface Item {
  id: number; kind: 'crate'; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  heldBy: number | null; thrownBy: number | null;
}

export type SimEvent =
  | { type: 'hit'; attacker: number; target: number; damage: number; defended: boolean;
      x: number; y: number; z: number; element: string; knockdown: boolean;
      /** what landed it: the move id (fighter or afterimage hits), the projectile key, or 'crate' (cosmetic use only) */
      source?: string }
  | { type: 'status'; id: number; kind: StatusKind }
  /** a frozen fighter's ice broke under a hit, at its centre */
  | { type: 'shatter'; id: number; x: number; y: number; z: number }
  | { type: 'teleport'; id: number; fromX: number; fromZ: number }
  | { type: 'counter'; id: number }
  | { type: 'grab'; attacker: number; target: number }
  | { type: 'reflect'; id: number; team: number }
  /** fighter `id` copied an attack (`name`: projectile key or move id); `caught` = taken out of the air in a sample window */
  | { type: 'sample'; id: number; name: string; caught: boolean }
  /** a clone (helper `id`, owned by fighter `owner`) was destroyed or ran out, at x/z */
  | { type: 'cloneGone'; id: number; owner: number; x: number; z: number }
  | { type: 'ko'; id: number } | { type: 'timeUp' } | { type: 'draw' } | { type: 'win'; team: number };

export interface World {
  tick: number; stage: StageDef;
  /** Invariant: fighters[i].id === i and items[i].id === i. Never splice; Phase 2 must keep this or switch to id lookup. */
  fighters: Fighter[]; items: Item[];
  /** Removable; ids come from the monotonic `nextId` and loops run in ascending id order. */
  projectiles: Projectile[]; helpers: Helper[]; nextId: number;
  rng: Rng; events: SimEvent[]; over: boolean;
  rules: ArenaRules;
  /** set once, on the tick the match ends; never changes afterwards */ result: MatchResult | null;
}

export function createWorld(stage: StageDef, seed: number, rules: Readonly<ArenaRules> = CLASSIC_RULES): World {
  const items: Item[] = stage.crates.map((c, i) => ({
    id: i, kind: 'crate', x: c.x, y: 0, z: c.z, vx: 0, vy: 0, vz: 0, heldBy: null, thrownBy: null,
  }));
  return { tick: 0, stage, fighters: [], items, projectiles: [], helpers: [], nextId: 0, rng: createRng(seed), events: [], over: false, rules: { ...rules }, result: null };
}

export function addFighter(w: World, def: CharacterDef, team: number, spawnIndex: number): Fighter {
  const spawn = w.stage.spawns[spawnIndex];
  if (!spawn) throw new Error(`no spawn ${spawnIndex}`);
  const f: Fighter = {
    id: w.fighters.length, def, team,
    x: spawn.x, y: 0, z: spawn.z, vx: 0, vy: 0, vz: 0,
    facing: spawn.x < w.stage.width / 2 ? 1 : -1,
    hp: def.stats.hp, mp: MP_MAX, fall: 0, stun: 0, state: 'idle', stateTick: 0,
    moveId: null, frameIndex: 0, frameTick: 0, chainQueued: false, airAttackUsed: false,
    hitTargets: [], heldItemId: null, input: new InputBuffer(),
    statuses: [], hitstop: 0, activeTicks: 0, chargeTicks: 0, heldBy: null, grabbedId: null, shove: 0, history: [],
    stocks: w.rules.stocks, respawnAt: -1, respawnInvuln: 0, outAt: -1, stats: { kos: 0, falls: 0, damageDealt: 0, lastHitBy: null },
    sample: null,
  };
  w.fighters.push(f);
  return f;
}

/**
 * Advance one tick. Phase order (binding): clear events, push inputs, per fighter in id order
 * (hitstop > 0: decrement and skip; else stun gate + updateFighter, then push), resolveGrabs (+ pin holds), updateHelpers,
 * updateProjectiles, updateItems, resolveHits, tickStatuses, updateArena (respawns, match end), clamp (+ MP regen), record history, tick++.
 */
export function step(w: World, inputs: Record<number, InputFrame>): void {
  w.events = [];

  for (const f of w.fighters) f.input.push(inputs[f.id] ?? 0);

  for (const f of w.fighters) {
    if (f.hitstop > 0) {
      // updateFighter is skipped but pressed() is edge-only: latch the press so a chain (or repeat) is not lost to hit-stop
      if (f.state === 'move' && f.input.pressed(queueButton(f))) f.chainQueued = true;
      f.hitstop--;
      continue;
    }
    f.activeTicks++;
    updateFighter(w, f);
    if (f.shove !== 0 && f.state !== 'ko' && f.state !== 'held') {
      const s = Math.sign(f.shove) * Math.min(Math.abs(f.shove), SHOVE_SPEED);
      f.x += s; f.shove -= s;
    }
  }

  resolveGrabs(w, Z_HIT_RANGE);

  updateHelpers(w);
  updateProjectiles(w);
  updateItems(w);
  resolveHits(w);
  tickStatuses(w);
  updateArena(w);

  for (const f of w.fighters) {
    f.x = Math.min(Math.max(f.x, 0), w.stage.width);
    f.z = Math.min(Math.max(f.z, 0), w.stage.depth);
    f.mp = Math.min(MP_MAX, f.mp + MP_REGEN_PER_TICK);
    f.history.push({ x: f.x, y: f.y, z: f.z, facing: f.facing, state: f.state, moveId: f.moveId, frameIndex: f.frameIndex, activeTicks: f.activeTicks, hp: f.hp });
    if (f.history.length > HISTORY_LEN) f.history.shift();
  }
  w.tick++;
}
