import { moveOf } from './moves';
import { GRAVITY, Z_HIT_RANGE } from './constants';
import { dist } from './math';
import type { ProjectileDef, SpawnSpec } from './schema';
import type { Fighter, World } from './world';
import { isInvulnerable } from './fighter';
import { cloneView, storeClone } from './helpers';

export interface Projectile {
  id: number; ownerId: number;
  /** fighter credited with its hits: the owner, or whoever reflected it last */ creditId: number;
  /** fighter whose character holds `def` under `defKey`: the owner, or whoever a mimic copied it from */ defFrom: number;
  team: number; defKey: string; def: ProjectileDef;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number;
  /** owner's facing at spawn: knockback direction fallback when vx is 0 */ facing: 1 | -1;
  /** pierce budget; stationary areas are never consumed and keep 0 (JSON-safe, unlike Infinity) */ hitsLeft: number; hitTargets: { id: number; at: number }[]; damageMult: number;
  /** current top speed (charge-scaled); homing clamps |(vx,vz)| to this */ speed: number;
  /** false while a delayed projectile is an inert marker (no movement, no hits); the client draws it as a ring */ armed: boolean;
  /** ticks of marker time left before a delayed projectile arms */ delayLeft: number;
  /** true once a falling projectile reached the ground; it still hits that tick and is removed next update */ landed: boolean;
  /** the owner's moveSeq when a basic move with a cancel window fired it, else -1: while that same move instance is still
   *  playing, a hit (blocked or not) is also recorded in the owner's hitTargets, so the bow shot opens the cancel */
  link: number;
}

export const DEFAULT_SPAWN = { x: 30, y: 40 };
export const OOB_X_MARGIN = 100;
export const OOB_Y_MIN = -50;

/** Spread `i` of `count` evenly over -spread..+spread (count 1 gives 0). */
const spread = (i: number, count: number, s: number): number => (count <= 1 ? 0 : -s + (2 * s * i) / (count - 1));

/** Create `spec.count` projectiles at the owner's feet plus the def's forward-relative spawn offset. The def is looked up on
 *  `from`'s character (the owner, unless a mimic plays back a copied projectile). */
export function spawnProjectiles(w: World, owner: Fighter, spec: SpawnSpec, from: Fighter = owner, link = -1): void {
  const def = from.def.projectiles?.[spec.projectile];
  if (!def) return;
  const count = spec.count ?? 1;
  const off = def.spawn ?? DEFAULT_SPAWN;
  const delayed = def.target === 'nearestEnemy';
  const victim = delayed ? nearestEnemy(w, owner) : null;
  if (delayed && !victim) return; // nothing to target: no marker
  const max = def.chargeScale ? chargeMax(owner) : 0;
  const t = max > 0 ? Math.min(1, owner.chargeTicks / max) : 0;
  const speed = def.chargeScale ? lerp(def.chargeScale.speed, t) : def.speed;
  const dmg = def.chargeScale && def.hit && def.hit.damage > 0 ? lerp(def.chargeScale.damage, t) / def.hit.damage : 1;
  for (let i = 0; i < count; i++) {
    if (def.maxActive) { // spawning one more drops the owner's oldest of this key (lowest id, projectiles are in id order)
      const mine = w.projectiles.filter((q) => q.ownerId === owner.id && q.defKey === spec.projectile);
      for (let k = 0; k <= mine.length - def.maxActive; k++) w.projectiles.splice(w.projectiles.indexOf(mine[k]!), 1);
    }
    const p: Projectile = {
      id: w.nextId++, ownerId: owner.id, creditId: owner.id, defFrom: from.id, team: owner.team, defKey: spec.projectile, def,
      x: owner.x + (off.x + i * (spec.xStep ?? 0)) * owner.facing, y: owner.y + off.y, z: owner.z + spread(i, count, spec.zSpread ?? 0),
      vx: speed * owner.facing, vy: def.vy ?? 0, vz: spread(i, count, spec.vzSpread ?? 0),
      age: 0, facing: owner.facing, hitsLeft: def.stationary ? 0 : (def.pierce ?? 1), hitTargets: [], damageMult: dmg,
      speed, armed: true, delayLeft: 0, landed: false, link,
    };
    const stagger = i * (spec.delayStep ?? 0);
    if (!victim && stagger > 0) { p.armed = false; p.delayLeft = stagger; } // ripple: inert marker until its turn
    if (victim) { // delayed: inert marker on the victim's spot (fixed at cast) until `delay` ticks pass
      p.x = victim.x; p.z = victim.z; p.y = 0; p.vx = 0; p.vy = 0; p.vz = 0;
      p.armed = (def.delay ?? 0) <= 0; p.delayLeft = def.delay ?? 0;
      if (p.armed) arm(p);
    }
    w.projectiles.push(p);
  }
  owner.chargeTicks = 0; // a charge is spent by the next spawn
}

/** Marker arms: a sky strike becomes a falling projectile (no gravity: constant vy from def); a ripple starts as spawned. */
function arm(p: Projectile): void {
  p.armed = true; p.delayLeft = 0;
  if (p.def.target) { p.y = p.def.fallFrom ?? 0; p.vy = p.def.vy ?? 0; } // a sky strike drops in; a ripple arms where it stands
}

/** Steer (vx, vz) toward the nearest enemy by at most def.homing per tick, then clamp to speed. */
function steer(w: World, p: Projectile): void {
  const tgt = nearestEnemy(w, p);
  if (!tgt) return;
  const dx = tgt.x - p.x, dz = tgt.z - p.z, d = dist(dx, dz);
  if (d === 0) return;
  let ax = (dx / d) * p.speed - p.vx, az = (dz / d) * p.speed - p.vz;
  const m = dist(ax, az), lim = p.def.homing ?? 0;
  if (m > lim) { ax = (ax / m) * lim; az = (az / m) * lim; }
  p.vx += ax; p.vz += az;
  const v = dist(p.vx, p.vz);
  if (v > p.speed) { p.vx = (p.vx / v) * p.speed; p.vz = (p.vz / v) * p.speed; }
}

/** Nearest living enemy of `f` by x/z distance (lowest id on ties), or null. */
export function nearestEnemy(w: World, f: { x: number; z: number; team: number }): Fighter | null {
  let best: Fighter | null = null, bd = Infinity;
  for (const t of w.fighters) {
    if (t.team === f.team || t.state === 'ko') continue;
    const d = dist(t.x - f.x, t.z - f.z);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

const lerp = (r: [number, number], t: number): number => r[0] + (r[1] - r[0]) * t;

/** maxTicks of the first charge frame in the owner's current move, or 0. */
function chargeMax(owner: Fighter): number {
  const frames = owner.moveId === null ? undefined : moveOf(owner, owner.moveId)?.frames;
  return frames?.find((fr) => fr.charge)?.charge?.maxTicks ?? 0;
}

const overlaps = (aMin: number, aMax: number, bMin: number, bMax: number): boolean => aMin < bMax && bMin < aMax;

/** Box of w x h centred on x, from y up, within the larger of the two zRanges (default Z_HIT_RANGE) in depth. */
export function projectilesOverlap(a: Projectile, b: Projectile): boolean {
  return overlaps(a.x - a.def.w / 2, a.x + a.def.w / 2, b.x - b.def.w / 2, b.x + b.def.w / 2)
    && overlaps(a.y, a.y + a.def.h, b.y, b.y + b.def.h)
    && Math.abs(a.z - b.z) <= Math.max(a.def.zRange ?? Z_HIT_RANGE, b.def.zRange ?? Z_HIT_RANGE);
}

/** Can a pull move this body? Not KO'd, lying, getting up, held or otherwise invulnerable. */
const pullable = (t: Fighter): boolean => t.state !== 'held' && !isInvulnerable(t);

/** Draw `t` up to `pull` px toward (x, z) on each axis, never past it. */
function drag(t: Fighter, x: number, z: number, pull: number): void {
  const dx = x - t.x, dz = z - t.z;
  t.x += Math.sign(dx) * Math.min(pull, Math.abs(dx));
  t.z += Math.sign(dz) * Math.min(pull, Math.abs(dz));
}

/** A pulling projectile (Tornado) draws enemy fighters and clone bodies within pullRange (x/z distance) toward itself. */
function pullToward(w: World, p: Projectile): void {
  const pull = p.def.pull ?? 0, range = p.def.pullRange ?? 0;
  const near = (t: { x: number; z: number; team: number }) => t.team !== p.team && dist(t.x - p.x, t.z - p.z) <= range;
  for (const t of w.fighters) if (near(t) && pullable(t)) drag(t, p.x, p.z, pull);
  for (const h of w.helpers) {
    if (h.kind !== 'clone' || !near(h.body)) continue;
    const v = cloneView(w, h);
    if (!v || !pullable(v)) continue;
    drag(v, p.x, p.z, pull);
    v.x = Math.min(Math.max(v.x, 0), w.stage.width);
    v.z = Math.min(Math.max(v.z, 0), w.stage.depth);
    storeClone(h, v);
  }
}

/** Move, apply gravity, age; drop expired, landed or out-of-bounds projectiles; walls delete enemy projectiles. */
export function updateProjectiles(w: World): void {
  w.projectiles = w.projectiles.filter((p) => !p.landed); // landed last tick, after its hits
  for (const p of w.projectiles) { // ascending id: ids are monotonic and the array is only ever appended to or filtered
    p.age++;
    if (!p.armed) {
      if (--p.delayLeft <= 0) arm(p);
      continue;
    }
    if (p.def.homing) steer(w, p);
    p.x += p.vx; p.z += p.vz; p.y += p.vy;
    if (p.def.gravity) p.vy -= GRAVITY;
    if ((p.def.target || p.def.gravity) && p.y <= 0) { p.y = 0; p.landed = true; }
  }
  for (const p of w.projectiles) if (p.armed && p.def.pull) pullToward(w, p);
  // Reflectors (ascending id) turn armed, moving enemy projectiles around: new team, credit, direction and lifetime.
  for (const r of w.projectiles) {
    if (!r.armed || !r.def.reflects) continue;
    for (const q of w.projectiles) {
      if (q === r || !q.armed || q.team === r.team || q.def.stationary || q.def.reflects || q.def.target) continue;
      if (!projectilesOverlap(r, q)) continue;
      q.vx = -q.vx; q.vz = -q.vz; q.facing = q.facing === 1 ? -1 : 1;
      q.team = r.team; q.creditId = r.creditId; q.hitTargets = []; q.age = 0; q.link = -1;
      w.events.push({ type: 'reflect', id: q.id, team: q.team });
    }
  }
  const walls = w.projectiles.filter((p) => p.armed && p.def.blocksProjectiles);
  w.projectiles = w.projectiles.filter((p) => {
    if (p.age >= p.def.ttl) return false;
    if (p.x < -OOB_X_MARGIN || p.x > w.stage.width + OOB_X_MARGIN || p.y < OOB_Y_MIN) return false;
    if (p.armed && !p.def.blocksProjectiles && walls.some((wl) => wl.team !== p.team && projectilesOverlap(wl, p))) return false;
    return true;
  });
}
