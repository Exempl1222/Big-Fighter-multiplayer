import { GRAVITY, Z_HIT_RANGE } from './constants';
import type { Fighter, Item, World } from './world';

export const CRATE_SIZE = 24;
export const CRATE_PICK_RANGE_X = 30;
export const CRATE_THROW_VX = 14;
export const CRATE_THROW_VY = 6;
export const CRATE_DAMAGE = 60;
export const CRATE_KNOCKBACK: readonly [number, number] = [8, 7];
export const CRATE_FALL = 100;

/** Nearest crate (lowest id on ties) that is on the ground, free and within reach of f. */
export function nearbyPickable(w: World, f: Fighter): Item | null {
  let best: Item | null = null;
  for (const c of w.items) {
    if (c.heldBy !== null || c.thrownBy !== null || c.y !== 0) continue;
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

/** A crate that hit something or landed: stops thrown flight (any remaining height is fallen under gravity) and becomes pickable once on the ground. */
export function settleCrate(c: Item): void {
  c.vx = 0; c.vy = 0; c.vz = 0;
  c.thrownBy = null;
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

/** Held crates follow their holder (and are thrown on the last frame of `throw`); free crates fly under gravity. */
export function updateItems(w: World): void {
  for (const c of w.items) {
    if (c.heldBy !== null) {
      const f = w.fighters[c.heldBy]!;
      c.x = f.x; c.z = f.z; c.y = f.y + f.def.stats.hurtbox.h;
      const move = f.moveId === null ? undefined : f.def.moves[f.moveId];
      if (f.state === 'move' && f.moveId === 'throw' && move && f.frameIndex === move.frames.length - 1 && f.frameTick === 0) {
        f.heldItemId = null;
        c.heldBy = null;
        c.vx = CRATE_THROW_VX * f.facing;
        c.vy = CRATE_THROW_VY;
        c.thrownBy = f.id;
      }
      continue;
    }
    if (c.thrownBy === null && c.y === 0) continue; // resting
    c.x += c.vx; c.z += c.vz; c.y += c.vy; c.vy -= GRAVITY;
    c.x = Math.min(Math.max(c.x, 0), w.stage.width);
    c.z = Math.min(Math.max(c.z, 0), w.stage.depth);
    if (c.y <= 0) { // a thrown crate is settled by resolveHits after its landing-hit check
      c.y = 0;
      if (c.thrownBy === null) c.vy = 0;
    }
  }
}
