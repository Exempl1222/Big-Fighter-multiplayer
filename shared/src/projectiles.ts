import { GRAVITY, Z_HIT_RANGE } from './constants';
import type { ProjectileDef, SpawnSpec } from './schema';
import type { Fighter, World } from './world';

export interface Projectile {
  id: number; ownerId: number; team: number; defKey: string; def: ProjectileDef;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number;
  /** owner's facing at spawn: knockback direction fallback when vx is 0 */ facing: 1 | -1;
  hitsLeft: number; hitTargets: { id: number; at: number }[]; damageMult: number;
}

export const DEFAULT_SPAWN = { x: 30, y: 40 };
export const OOB_X_MARGIN = 100;
export const OOB_Y_MIN = -50;

/** Spread `i` of `count` evenly over -spread..+spread (count 1 gives 0). */
const spread = (i: number, count: number, s: number): number => (count <= 1 ? 0 : -s + (2 * s * i) / (count - 1));

/** Create `spec.count` projectiles at the owner's feet plus the def's forward-relative spawn offset. */
export function spawnProjectiles(w: World, owner: Fighter, spec: SpawnSpec): void {
  const def = owner.def.projectiles?.[spec.projectile];
  if (!def) return;
  const count = spec.count ?? 1;
  const off = def.spawn ?? DEFAULT_SPAWN;
  for (let i = 0; i < count; i++) {
    w.projectiles.push({
      id: w.nextId++, ownerId: owner.id, team: owner.team, defKey: spec.projectile, def,
      x: owner.x + off.x * owner.facing, y: owner.y + off.y, z: owner.z + spread(i, count, spec.zSpread ?? 0),
      vx: def.speed * owner.facing, vy: def.vy ?? 0, vz: spread(i, count, spec.vzSpread ?? 0),
      age: 0, facing: owner.facing, hitsLeft: def.stationary ? Infinity : (def.pierce ?? 1), hitTargets: [], damageMult: 1,
    });
  }
}

const overlaps = (aMin: number, aMax: number, bMin: number, bMax: number): boolean => aMin < bMax && bMin < aMax;

/** Box of w x h centred on x, from y up, within Z_HIT_RANGE in depth. */
export function projectilesOverlap(a: Projectile, b: Projectile): boolean {
  return overlaps(a.x - a.def.w / 2, a.x + a.def.w / 2, b.x - b.def.w / 2, b.x + b.def.w / 2)
    && overlaps(a.y, a.y + a.def.h, b.y, b.y + b.def.h)
    && Math.abs(a.z - b.z) <= Z_HIT_RANGE;
}

/** Move, apply gravity, age; drop expired, landed or out-of-bounds projectiles; walls delete enemy projectiles. */
export function updateProjectiles(w: World): void {
  for (const p of w.projectiles) { // ascending id: ids are monotonic and the array is only ever appended to or filtered
    p.x += p.vx; p.z += p.vz; p.y += p.vy;
    if (p.def.gravity) p.vy -= GRAVITY;
    p.age++;
  }
  const walls = w.projectiles.filter((p) => p.def.blocksProjectiles);
  w.projectiles = w.projectiles.filter((p) => {
    if (p.age >= p.def.ttl) return false;
    if (p.x < -OOB_X_MARGIN || p.x > w.stage.width + OOB_X_MARGIN || p.y < OOB_Y_MIN) return false;
    if (p.def.gravity && p.y <= 0) return false;
    if (!p.def.blocksProjectiles && walls.some((wl) => wl.team !== p.team && projectilesOverlap(wl, p))) return false;
    return true;
  });
}
