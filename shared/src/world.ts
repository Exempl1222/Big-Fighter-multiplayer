import type { HazardKind, MomentKind } from './moments';
import { MP_MAX, MP_REGEN_PER_TICK, SHOVE_SPEED, Z_HIT_RANGE } from './constants';
import { InputBuffer, type InputFrame } from './input';
import { createRng, type Rng } from './rng';
import type { CharacterDef, HitSpec, LandingShock, StageDef, StatusKind } from './schema';
import { clampToStage } from './math';
import { resolveHits } from './combat';
import { queueChain, tryCancel, updateFighter } from './fighter';
import { resolveGrabs } from './grab';
import { updateHelpers, type Helper } from './helpers';
import { dropRandomItem, updateItems } from './items';
import { aiInput, type AiState } from './bot';
import { updateCampaign, type CampaignState } from './campaign';
import type { CharacterRegistry } from './snapshot';
import { updateProjectiles, type Projectile } from './projectiles';
import { tickStatuses, type Status } from './status';
import { CLASSIC_RULES, PRACTICE_REFILL_TICKS, type ArenaRules } from './rules';
import { isOut, updateArena, type MatchResult } from './arena';
import { updatePhases } from './bosses';

export type StateId =
  | 'idle' | 'walk' | 'run' | 'jump' | 'move' | 'defend' | 'hurt' | 'fall' | 'lying' | 'getUp' | 'ko'
  /** caught by a grab: pinned in front of `heldBy`, no input */ | 'held';

export interface Fighter {
  id: number; def: CharacterDef; team: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; facing: 1 | -1;
  hp: number; mp: number; fall: number; /** remaining hitstun ticks while in 'hurt' */ stun: number; state: StateId; stateTick: number;
  moveId: string | null; frameIndex: number; frameTick: number; chainQueued: boolean;
  /** moves started so far (startMove counts up): names the move instance a linked projectile belongs to (Projectile.link) */ moveSeq: number;
  /** true once this jump's single air attack has been used; reset on each new jump */ airAttackUsed: boolean;
  hitTargets: { id: number; at: number }[]; heldItemId: number | null; input: InputBuffer;
  statuses: Status[];
  /** ticks left frozen by hit-stop (the fighter skips its update) */ hitstop: number;
  /** ticks this fighter has actually updated (not frozen by hit-stop); rehit gating counts these */ activeTicks: number;
  chargeTicks: number;
  /** id of the fighter holding this one, or null */ heldBy: number | null;
  /** id of the fighter this one holds, or null */ grabbedId: number | null;
  /** signed px of push still to travel (SHOVE_SPEED per active tick) */ shove: number;
  /** last 90 end-of-step snapshots, newest last; empty once the fighter is out for good */ history: HistoryEntry[];
  /** lives left, including the current one; a KO spends one */ stocks: number;
  /** world.tick at which a KO'd fighter with stocks left respawns; -1 = none pending */ respawnAt: number;
  /** ticks of post-respawn invulnerability left */ respawnInvuln: number;
  /** world.tick at which this fighter went out for good (last stock lost); -1 while still in */ outAt: number;
  stats: FighterStats;
  /** in-sim AI (NPCs, campaign enemies, summons); null = driven by a player's (or an outside bot's) inputs */ ai: AiState | null;
  /** id of the fighter whose scroll summoned this helper hero, else null (summons never count in standings) */ summonedBy: number | null;
  /** world.tick at which a summon leaves; -1 = never */ expiresAt: number;
  /** mimic's stored copy (see CharacterDef.mimic / MoveFrame.sample, played back by MoveFrame.playback), else null */
  sample: Sample | null;
  /** air jumps left this airtime (CharacterDef stats.airJumps, refilled on landing) */ airJumpsLeft: number;
  /** a throw's landing shock riding on the thrown fighter: fires (once) where it next lands; cleared on landing, KO, respawn */
  landingShock: PendingShock | null;
  /** directional branch (move id) picked by the Attack press that queued the chain, else null; reset with chainQueued */
  chainBranch: string | null;
  /** hits taken while airborne since the last landing (juggle cap); 0 on landing (lying), KO and respawn */ juggle: number;
  /** boss phases entered so far (CharacterDef.phases); 0 = the base def, reset on respawn */ phase: number;
}

/** A landing shock waiting on its thrown fighter; `by` is the thrower (credited), `landed` is set on the landing tick. */
export type PendingShock = LandingShock & { by: number; landed: boolean };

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

/** Append this tick's snapshot to the body's history (fighters and clones), keeping the last HISTORY_LEN. */
export function recordHistory(f: Fighter): void {
  f.history.push({ x: f.x, y: f.y, z: f.z, facing: f.facing, state: f.state, moveId: f.moveId, frameIndex: f.frameIndex, activeTicks: f.activeTicks, hp: f.hp });
  if (f.history.length > HISTORY_LEN) f.history.shift();
}

export type ItemKind =
  | 'crate' | 'barrel' | 'rock' | 'ball' | 'shuriken' | 'net'
  | 'sword' | 'spear' | 'boomerang'
  | 'potion' | 'beer' | 'milk' | 'scroll';

export interface Item {
  id: number; kind: ItemKind; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  heldBy: number | null; thrownBy: number | null;
  /** used up (drunk, read, a spent shuriken or net): never drawn, picked up or hit again */ gone: boolean;
  /** ticks since this throw began (0 while resting or held) */ age: number;
  /** fighter ids this throw already hit (boomerangs and balls keep flying) */ hit: number[];
  /** durability used so far (see ItemSpec.durability); the item breaks when it reaches the spec's durability */ wear: number;
}

export type SimEvent =
  | { type: 'hit'; attacker: number; target: number; damage: number; defended: boolean;
      x: number; y: number; z: number; element: string; knockdown: boolean;
      /** what landed it: the move id (fighter or afterimage hits), the projectile key, or 'crate' (cosmetic use only) */
      source?: string;
      /** the hit throws the target mostly upward (a launcher): the client aims its particles up */ launch?: boolean }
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
  /** fighter `id` parried a hit (Perfect Guard) at the impact point x/y/z */
  | { type: 'parry'; id: number; x: number; y: number; z: number }
  /** Night Mark paid off on fighter `id` at x/y/z */
  | { type: 'markPop'; id: number; x: number; y: number; z: number }
  /** a burning target was ignited by a hit (Pyra's Kindle): its burn was consumed for extra damage, at x/y/z */
  | { type: 'ignite'; id: number; x: number; y: number; z: number }
  /** fighter `id` released an EMP (range px) at x/z */
  | { type: 'emp'; id: number; x: number; z: number; range: number }
  | { type: 'ko'; id: number } | { type: 'timeUp' } | { type: 'draw' } | { type: 'win'; team: number }
  | { type: 'item'; id: number; kind: ItemKind; action: 'pick' | 'drink' | 'read' | 'throw' | 'kick' }
  | { type: 'itemBreak'; item: number; kind: ItemKind; x: number; y: number; z: number }
  | { type: 'summon'; id: number; by: number } | { type: 'vanish'; id: number }
  | { type: 'wave'; wave: number; of: number } | { type: 'boss'; ids: number[] }
  /** a signature moment starts a burst (moments.ts) */
  | { type: 'moment'; kind: MomentKind }
  /** hazard `id` of a moment strikes at x/z */
  | { type: 'hazard'; kind: HazardKind; id: number; x: number; z: number }
  | { type: 'stageClear' } | { type: 'campaignFailed' }
  /** fighter `id` jumped again in mid-air (at its feet) */
  | { type: 'airJump'; id: number; x: number; y: number; z: number }
  /** fighter `id` took a hit on super armor (armored frame or armor status) and kept going */
  | { type: 'armor'; id: number }
  /** a thrown fighter landed with a landing shock: ground quake at x/z, thrown by fighter `id` */
  | { type: 'quake'; id: number; x: number; z: number }
  /** boss `id` entered phase `phase` (1 = its first phase def) */
  | { type: 'phase'; id: number; phase: number };

export interface World {
  tick: number; stage: StageDef;
  /** Invariant: fighters[i].id === i and items[i].id === i. Never splice; Phase 2 must keep this or switch to id lookup. */
  fighters: Fighter[]; items: Item[];
  /** Removable; ids come from the monotonic `nextId` and loops run in ascending id order. */
  projectiles: Projectile[]; helpers: Helper[]; nextId: number;
  rng: Rng; events: SimEvent[]; over: boolean;
  rules: ArenaRules;
  /** set once, on the tick the match ends; never changes afterwards */ result: MatchResult | null;
  /** campaign director state (null in versus); part of every snapshot */ campaign: CampaignState | null;
  /** every character a fighter may be spawned as mid-match (scroll summons, campaign waves). Not snapshotted: like the
   *  stage it is supplied again on restore. Empty = nothing can be spawned. */ defs: CharacterRegistry;
}

export function createWorld(stage: StageDef, seed: number, rules: Readonly<ArenaRules> = CLASSIC_RULES, defs: CharacterRegistry = {}): World {
  const items: Item[] = stage.crates.map((c, i) => ({
    id: i, kind: 'crate', x: c.x, y: 0, z: c.z, vx: 0, vy: 0, vz: 0, heldBy: null, thrownBy: null, gone: false, age: 0, hit: [], wear: 0,
  }));
  return {
    tick: 0, stage, fighters: [], items, projectiles: [], helpers: [], nextId: 0, rng: createRng(seed), events: [], over: false,
    rules: { ...rules }, result: null, campaign: null, defs,
  };
}

/** Ticks between random item drops when the `items` rule is on (12 s). */
export const ITEM_DROP_EVERY = 360;

export function addFighter(w: World, def: CharacterDef, team: number, spawnIndex: number): Fighter {
  const spawn = w.stage.spawns[spawnIndex];
  if (!spawn) throw new Error(`no spawn ${spawnIndex}`);
  return spawnFighter(w, def, team, spawn.x, spawn.z, w.rules.stocks);
}

/** Add a fighter anywhere (campaign waves, summons). It faces the stage centre. */
export function spawnFighter(w: World, def: CharacterDef, team: number, x: number, z: number, stocks: number, ai: AiState | null = null): Fighter {
  const f: Fighter = {
    id: w.fighters.length, def, team,
    x, y: 0, z, vx: 0, vy: 0, vz: 0,
    facing: x < w.stage.width / 2 ? 1 : -1,
    hp: def.stats.hp, mp: MP_MAX, fall: 0, stun: 0, state: 'idle', stateTick: 0,
    moveId: null, frameIndex: 0, frameTick: 0, chainQueued: false, moveSeq: 0, airAttackUsed: false,
    hitTargets: [], heldItemId: null, input: new InputBuffer(),
    statuses: [], hitstop: 0, activeTicks: 0, chargeTicks: 0, heldBy: null, grabbedId: null, shove: 0, history: [],
    stocks, respawnAt: -1, respawnInvuln: 0, outAt: -1, stats: { kos: 0, falls: 0, damageDealt: 0, lastHitBy: null },
    ai, summonedBy: null, expiresAt: -1, sample: null, airJumpsLeft: def.stats.airJumps ?? 0, landingShock: null,
    chainBranch: null, juggle: 0, phase: 0,
  };
  w.fighters.push(f);
  return f;
}

/**
 * Advance one tick. Phase order (binding): clear events, push inputs, per fighter in id order
 * (hitstop > 0: decrement and skip; else stun gate + updateFighter, then push), resolveGrabs (+ pin holds), updateHelpers,
 * updateProjectiles, updateItems, resolveHits, tickStatuses, updateArena (respawns, summons leaving, match end), updatePhases,
 * updateCampaign (or item drops), clamp (+ MP regen), record history, tick++.
 */
export function step(w: World, inputs: Record<number, InputFrame>): void {
  w.events = [];

  // in-sim AI reads the world as it stood at the end of the last tick, before anyone moves
  const ai: Record<number, InputFrame> = {};
  for (const f of w.fighters) if (f.ai) ai[f.id] = aiInput(w, f);
  for (const f of w.fighters) f.input.push(f.ai ? ai[f.id]! : inputs[f.id] ?? 0);

  for (const f of w.fighters) {
    if (f.hitstop > 0) {
      // updateFighter is skipped but pressed() is edge-only: latch the press so a chain (or repeat), its branch or a
      // cancel is not lost to hit-stop (a cancel starts the special now; the fighter stays frozen for the rest of the stop)
      if (!tryCancel(w, f)) queueChain(f);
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
  updatePhases(w);
  if (w.campaign) updateCampaign(w);
  else if (w.rules.items && !w.over && w.tick > 0 && w.tick % ITEM_DROP_EVERY === 0) dropRandomItem(w);

  for (const f of w.fighters) {
    clampToStage(w.stage, f);
    f.mp = w.rules.practice ? MP_MAX : Math.min(MP_MAX, f.mp + (f.def.stats.mpRegen ?? MP_REGEN_PER_TICK));
    if (w.rules.practice && f.summonedBy === null && f.hp < f.def.stats.hp && f.history.length >= PRACTICE_REFILL_TICKS
      && f.history.slice(-PRACTICE_REFILL_TICKS).every((h) => h.hp === f.hp)) f.hp = f.def.stats.hp;
    // nobody reads the past of a fighter that is out for good, and dead campaign enemies stay in `fighters`: their
    // histories were 90% of a late stage's snapshot
    if (isOut(f)) f.history = [];
    else recordHistory(f);
  }
  w.tick++;
}
