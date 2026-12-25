import { GRAVITY, MP_MAX, Z_HIT_RANGE } from './constants';
import { moveOf } from './moves';
import type { HitSpec } from './schema';
import type { Fighter, Item, ItemKind, World } from './world';

/**
 * Common items (decision 2026-12-05, replaces D3's "no weapon pickups"): anyone can pick them up. They are deliberately
 * minor: a thrown item hits about as hard as a basic combo ender, drinks top up a fraction of the bars.
 *
 * - throw: Attack throws it, on the ground or in the air. Heavy ones (crate, barrel) are held overhead and cannot be run with;
 *   the light ones sit in one hand and slow nobody down.
 * - weapon: held in hand; Attack / run Attack / jump Attack use the generic weapon kit (moves.ts), Defend+Attack throws it.
 * - drink: drunk on pick-up (HP and/or MP). read: the scroll, read on pick-up (summons a short-lived helper hero).
 */
export type ItemUse = 'throw' | 'weapon' | 'drink' | 'read';
/** arc: lobbed under gravity. flat: flies level for FLAT_TICKS, then drops. return: boomerang loop. bounce: ball. */
export type ItemFlight = 'arc' | 'flat' | 'return' | 'bounce';

export interface ItemSpec {
  /** hit box edge (a square from the item's floor point up) */ size: number;
  use: ItemUse;
  /** held overhead in both hands: its holder walks and jumps but cannot run */ heavy?: boolean;
  flight: ItemFlight;
  throwVx: number; throwVy: number;
  /** hit dealt when thrown */ hit?: HitSpec;
  /** after hitting a fighter: settle where it is, vanish, keep flying (each target once), or bounce back */
  afterHit: 'settle' | 'gone' | 'pass' | 'bounce';
  /** wear it takes before breaking (absent = never breaks): 1 per melee hit, THROW_WEAR (weapons) or 1 per thrown hit */
  durability?: number;
  heal?: number; mana?: number;
  /** relative chance in random drops (0 = placed by stage data only) */ dropWeight: number;
}

const hit = (damage: number, kb: [number, number], fall: number, hitstun: number, extra: Partial<HitSpec> = {}): HitSpec =>
  ({ damage, knockback: kb, fall, hitstun, ...extra });

export const ITEM_SPECS: Readonly<Record<ItemKind, ItemSpec>> = {
  crate: { size: 24, use: 'throw', heavy: true, flight: 'arc', throwVx: 14, throwVy: 6, hit: hit(60, [8, 7], 100, 0), afterHit: 'settle', durability: 2, dropWeight: 2 },
  barrel: { size: 30, use: 'throw', heavy: true, flight: 'arc', throwVx: 11, throwVy: 5, hit: hit(75, [9, 8], 100, 0), afterHit: 'settle', durability: 2, dropWeight: 0 },
  rock: { size: 14, use: 'throw', flight: 'arc', throwVx: 16, throwVy: 5, hit: hit(40, [5, 4], 40, 12), afterHit: 'settle', dropWeight: 2 },
  ball: { size: 18, use: 'throw', flight: 'bounce', throwVx: 13, throwVy: 7, hit: hit(30, [6, 6], 60, 12), afterHit: 'bounce', dropWeight: 2 },
  shuriken: { size: 12, use: 'throw', flight: 'flat', throwVx: 18, throwVy: 0, hit: hit(28, [3, 1], 10, 10), afterHit: 'gone', dropWeight: 2 },
  net: {
    size: 22, use: 'throw', flight: 'arc', throwVx: 12, throwVy: 5,
    hit: hit(15, [1, 0], 0, 10, { status: { kind: 'snare', ticks: 50 } }), afterHit: 'gone', dropWeight: 1,
  },
  sword: { size: 30, use: 'weapon', flight: 'flat', throwVx: 16, throwVy: 0, hit: hit(50, [7, 4], 60, 14), afterHit: 'settle', durability: 12, dropWeight: 2 },
  spear: { size: 40, use: 'weapon', flight: 'flat', throwVx: 18, throwVy: 0, hit: hit(55, [8, 3], 60, 14), afterHit: 'settle', durability: 12, dropWeight: 2 },
  boomerang: { size: 20, use: 'weapon', flight: 'return', throwVx: 15, throwVy: 0, hit: hit(32, [4, 3], 30, 12), afterHit: 'pass', durability: 8, dropWeight: 2 },
  potion: { size: 16, use: 'drink', flight: 'arc', throwVx: 0, throwVy: 0, afterHit: 'settle', heal: 150, dropWeight: 2 },
  beer: { size: 18, use: 'drink', flight: 'arc', throwVx: 0, throwVy: 0, afterHit: 'settle', mana: 150, dropWeight: 2 },
  milk: { size: 18, use: 'drink', flight: 'arc', throwVx: 0, throwVy: 0, afterHit: 'settle', heal: 80, mana: 100, dropWeight: 1 },
  scroll: { size: 16, use: 'read', flight: 'arc', throwVx: 0, throwVy: 0, afterHit: 'settle', dropWeight: 1 },
};
export const ITEM_KINDS = Object.keys(ITEM_SPECS) as ItemKind[];

/** Kept for the crate's original constants (tests and older code read these). */
export const CRATE_SIZE = ITEM_SPECS.crate.size;
export const CRATE_PICK_RANGE_X = 30;
export const CRATE_THROW_VX = ITEM_SPECS.crate.throwVx;
export const CRATE_THROW_VY = ITEM_SPECS.crate.throwVy;
export const CRATE_DAMAGE = ITEM_SPECS.crate.hit!.damage;
export const CRATE_KNOCKBACK: readonly [number, number] = ITEM_SPECS.crate.hit!.knockback;
export const CRATE_FALL = ITEM_SPECS.crate.hit!.fall;

/** ticks a flat throw flies level before gravity takes it */
export const FLAT_TICKS = 24;
/** boomerang: ticks to the far point of its loop (it is back at the thrower after twice this) */
export const BOOMERANG_HALF = 22;
/** boomerang: after this many ticks in the air it gives up and drops */
export const BOOMERANG_MAX_AGE = 70;
/** px within which a returning boomerang is caught by its free-handed thrower */
export const CATCH_RANGE = 34;
/** height (as a fraction of the holder's hurtbox) a hand-held item is carried at */
const HAND_HEIGHT = 0.55;
/** item drops: at most this many loose items on the floor before drops pause */
export const MAX_LOOSE_ITEMS = 4;
/** item drops fall in from this height */
export const DROP_Y = 320;

export const isWeapon = (c: Item | undefined | null): boolean => !!c && ITEM_SPECS[c.kind].use === 'weapon';
export const isHeavy = (c: Item | undefined | null): boolean => !!c && ITEM_SPECS[c.kind].heavy === true;
export const heldItem = (w: World, f: Fighter): Item | null => (f.heldItemId === null ? null : w.items[f.heldItemId] ?? null);

export function newItem(w: World, kind: ItemKind, x: number, z: number, y = 0): Item {
  const c: Item = { id: w.items.length, kind, x, y, z, vx: 0, vy: 0, vz: 0, heldBy: null, thrownBy: null, gone: false, age: 0, hit: [], wear: 0 };
  w.items.push(c);
  return c;
}

/** Nearest item (lowest id on ties) that is on the ground, free and within reach of f. */
export function nearbyPickable(w: World, f: Fighter): Item | null {
  let best: Item | null = null;
  for (const c of w.items) {
    if (c.gone || c.heldBy !== null || c.thrownBy !== null || c.y !== 0) continue;
    const dx = Math.abs(c.x - f.x);
    if (dx >= CRATE_PICK_RANGE_X || Math.abs(c.z - f.z) >= Z_HIT_RANGE) continue;
    if (best === null || dx < Math.abs(best.x - f.x)) best = c;
  }
  return best;
}

export function pickUp(f: Fighter, c: Item): void {
  c.heldBy = f.id;
  f.heldItemId = c.id;
}

/** Wear a thrown weapon takes per fighter it hits (a melee hit with it costs 1). */
export const THROW_WEAR = 3;

/** Adds `n` wear to c; at its durability it breaks: gone (out of any hand) with an itemBreak event. True if it broke. */
export function wearItem(w: World, c: Item, n: number): boolean {
  const dur = ITEM_SPECS[c.kind].durability;
  if (dur === undefined || c.gone) return false;
  c.wear += n;
  if (c.wear < dur) return false;
  if (c.heldBy !== null) { const f = w.fighters[c.heldBy]; if (f && f.heldItemId === c.id) f.heldItemId = null; }
  c.gone = true; c.heldBy = null; c.thrownBy = null; c.vx = 0; c.vy = 0; c.vz = 0;
  w.events.push({ type: 'itemBreak', item: c.id, kind: c.kind, x: c.x, y: c.y, z: c.z });
  return true;
}

/** Wear left as a fraction of durability (1 = new; items that never break are always 1). */
export function itemHealth(c: Item): number {
  const dur = ITEM_SPECS[c.kind].durability;
  return dur === undefined ? 1 : Math.max(0, 1 - c.wear / dur);
}

/** Drink: HP and MP top-ups (never above max); the bottle is used up. */
export function drink(f: Fighter, c: Item): void {
  const s = ITEM_SPECS[c.kind];
  if (s.heal) f.hp = Math.min(f.def.stats.hp, f.hp + s.heal);
  if (s.mana) f.mp = Math.min(MP_MAX, f.mp + s.mana);
  c.gone = true;
}

/** A thrown item that hit something or landed: stops its flight (any remaining height is fallen under gravity) and becomes pickable once on the ground. */
export function settleCrate(c: Item): void {
  c.vx = 0; c.vy = 0; c.vz = 0;
  c.thrownBy = null;
  c.age = 0; c.hit = [];
}

/** Release whatever f holds at its feet. */
export function dropItem(w: World, f: Fighter): void {
  if (f.heldItemId === null) return;
  const c = w.items[f.heldItemId];
  f.heldItemId = null;
  if (!c) return;
  c.heldBy = null;
  c.x = f.x; c.z = f.z; c.y = 0;
  settleCrate(c);
}

/** Speed a held item pops out of the hand at when its holder is knocked down (px/tick). */
export const KNOCK_LOOSE_VX = 3;
export const KNOCK_LOOSE_VY = 6;

/** Knocked down: whatever f holds flies out of its hand, away from the hit (`dir` = knockback direction), and lands
 *  loose. It hurts nobody (it is not thrown). */
export function knockLoose(w: World, f: Fighter, dir: number): void {
  if (f.heldItemId === null) return;
  const c = w.items[f.heldItemId];
  f.heldItemId = null;
  if (!c) return;
  c.heldBy = null;
  settleCrate(c);
  c.x = f.x; c.z = f.z;
  c.y = Math.max(1, f.y + f.def.stats.hurtbox.h * HAND_HEIGHT);
  c.vx = (dir < 0 ? -1 : 1) * KNOCK_LOOSE_VX;
  c.vy = KNOCK_LOOSE_VY;
}

/** Throw moves: `throw` (overhead lob, every character) and the generic `item:toss` / `item:runToss` (weapons, flat). */
const THROW_MOVES: ReadonlySet<string> = new Set(['throw', 'item:toss', 'item:runToss']);

function release(w: World, f: Fighter, c: Item): void {
  const s = ITEM_SPECS[c.kind];
  f.heldItemId = null;
  c.heldBy = null;
  c.vx = s.throwVx * f.facing;
  c.vy = s.throwVy;
  c.vz = 0;
  c.thrownBy = f.id;
  c.age = 0; c.hit = [];
  if (s.flight !== 'arc' && s.flight !== 'bounce') c.y = f.y + f.def.stats.hurtbox.h * HAND_HEIGHT;
  w.events.push({ type: 'item', id: f.id, kind: c.kind, action: 'throw' });
}

/** Held items follow their holder (and are thrown on the last frame of a throw move); free items fly by their flight kind. */
export function updateItems(w: World): void {
  for (const c of w.items) {
    if (c.gone) continue;
    const s = ITEM_SPECS[c.kind];
    if (c.heldBy !== null) {
      const f = w.fighters[c.heldBy]!;
      c.x = f.x; c.z = f.z;
      c.y = f.y + f.def.stats.hurtbox.h * (s.use === 'weapon' ? HAND_HEIGHT : 1);
      const move = f.moveId === null ? undefined : moveOf(f, f.moveId);
      if (f.state === 'move' && f.moveId !== null && THROW_MOVES.has(f.moveId) && move
        && f.frameIndex === move.frames.length - 1 && f.frameTick === 0) release(w, f, c);
      continue;
    }
    if (c.thrownBy === null && c.y === 0) continue; // resting
    c.age++;
    if (c.thrownBy !== null && s.flight === 'return' && c.age <= BOOMERANG_MAX_AGE) {
      const owner = w.fighters[c.thrownBy];
      // speed falls linearly to 0 at the far point (age BOOMERANG_HALF), then grows again as it homes back on the thrower
      const speed = s.throwVx * Math.abs(1 - c.age / BOOMERANG_HALF);
      if (c.age <= BOOMERANG_HALF) c.vx = (Math.sign(c.vx) || 1) * speed;
      if (owner && c.age > BOOMERANG_HALF) {
        c.vx = Math.sign(owner.x - c.x) * speed;
        const dz = owner.z - c.z;
        c.vz = Math.sign(dz) * Math.min(Math.abs(dz), 3);
        const free = owner.heldItemId === null && (owner.state === 'idle' || owner.state === 'walk' || owner.state === 'run' || owner.state === 'defend');
        if (free && Math.abs(owner.x - c.x) <= CATCH_RANGE && Math.abs(dz) <= Z_HIT_RANGE) {
          settleCrate(c);
          pickUp(owner, c);
          continue;
        }
      }
      c.x += c.vx; c.z += c.vz;
      clampItem(w, c);
      continue;
    }
    const level = c.thrownBy !== null && (s.flight === 'flat' || s.flight === 'return') && c.age <= FLAT_TICKS;
    c.x += c.vx; c.z += c.vz;
    if (!level) { c.y += c.vy; c.vy -= GRAVITY; }
    clampItem(w, c);
    if (c.y <= 0) { // a thrown item is settled (or bounced) by resolveHits after its landing-hit check
      c.y = 0;
      if (c.thrownBy === null) { c.vx = 0; c.vy = 0; c.vz = 0; } // a dropped or knocked-loose item stops where it lands
    }
  }
}

function clampItem(w: World, c: Item): void {
  c.x = Math.min(Math.max(c.x, 0), w.stage.width);
  c.z = Math.min(Math.max(c.z, 0), w.stage.depth);
}

/** Ball landing: bounce while it still falls fast, else roll to a stop. Returns true if it bounced. */
export function bounceBall(c: Item): boolean {
  if (c.vy < -3) {
    c.vy = -c.vy * 0.55;
    c.vx *= 0.7;
    c.y = 0;
    return true;
  }
  return false;
}

/** Weighted random item kind for a drop (uses the world RNG). */
export function randomDropKind(w: World, pool: readonly ItemKind[] = ITEM_KINDS): ItemKind | null {
  const kinds = pool.filter((k) => ITEM_SPECS[k].dropWeight > 0);
  const total = kinds.reduce((a, k) => a + ITEM_SPECS[k].dropWeight, 0);
  if (total <= 0) return null;
  let r = w.rng.next() * total;
  for (const k of kinds) {
    r -= ITEM_SPECS[k].dropWeight;
    if (r < 0) return k;
  }
  return kinds[kinds.length - 1]!;
}

export const looseItems = (w: World): number => w.items.filter((c) => !c.gone && c.heldBy === null).length;

/** Drop one random item from the sky at a random spot (world RNG). Null when the floor is already busy. */
export function dropRandomItem(w: World, pool?: readonly ItemKind[]): Item | null {
  if (looseItems(w) >= MAX_LOOSE_ITEMS) return null;
  const kind = randomDropKind(w, pool);
  if (kind === null) return null;
  const margin = 120;
  const x = Math.round(margin + w.rng.next() * (w.stage.width - 2 * margin));
  const z = Math.round(w.rng.next() * w.stage.depth);
  return newItem(w, kind, x, z, DROP_Y);
}
