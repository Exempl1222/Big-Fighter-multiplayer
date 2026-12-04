import { MP_MAX } from './constants';
import { DEFAULT_SPAWN, nearestEnemy, type Projectile } from './projectiles';
import type { Fighter, HistoryEntry, World } from './world';

export type Helper =
  | { id: number; kind: 'turret'; ownerId: number; team: number; x: number; z: number; age: number; ttl: number; fireEvery: number; overclockLeft: number }
  | { id: number; kind: 'afterimage'; ownerId: number; team: number; age: number; ttl: number; tape: HistoryEntry[]; damageMult: number; hitTargets: { id: number; at: number }[] };

export const TURRET_OFFSET = 50;

const ownerTurret = (w: World, ownerId: number): Helper | undefined =>
  w.helpers.find((h) => h.kind === 'turret' && h.ownerId === ownerId);

/** True when `owner` has a live turret (gate for Overclock / Recall). */
export const hasTurret = (w: World, owner: Fighter): boolean => ownerTurret(w, owner.id) !== undefined;

/** Place a turret in front of the owner; one per owner, a new deploy replaces the old. */
export function deployTurret(w: World, owner: Fighter): void {
  const def = owner.def.turret;
  if (!def) return;
  w.helpers = w.helpers.filter((h) => !(h.kind === 'turret' && h.ownerId === owner.id));
  w.helpers.push({
    id: w.nextId++, kind: 'turret', ownerId: owner.id, team: owner.team,
    x: Math.min(Math.max(owner.x + TURRET_OFFSET * owner.facing, 0), w.stage.width), z: owner.z,
    age: 0, ttl: def.ttl, fireEvery: def.fireEvery, overclockLeft: 0,
  });
}

/** Refresh (not stack) the overclock timer of the owner's turret. */
export function overclockTurret(w: World, owner: Fighter): void {
  const t = ownerTurret(w, owner.id);
  if (t && t.kind === 'turret' && owner.def.turret) t.overclockLeft = owner.def.turret.overclockTicks;
}

/** Remove the owner's turret and refund MP (capped at MP_MAX). */
export function recallTurret(w: World, owner: Fighter, refundMp: number): void {
  const t = ownerTurret(w, owner.id);
  if (!t) return;
  w.helpers = w.helpers.filter((h) => h !== t);
  owner.mp = Math.min(MP_MAX, owner.mp + refundMp);
}

/** Snapshot the owner's recent history as a tape to replay. */
export function spawnAfterimage(w: World, owner: Fighter): void {
  const def = owner.def.afterimage;
  if (!def) return;
  const n = Math.min(def.ticks, owner.history.length);
  const tape = n > 0 ? owner.history.slice(-n).map((e) => ({ ...e })) : [];
  w.helpers.push({
    id: w.nextId++, kind: 'afterimage', ownerId: owner.id, team: owner.team,
    age: 0, ttl: n, tape, damageMult: def.damageMult, hitTargets: [],
  });
}

function fireTurret(w: World, t: Extract<Helper, { kind: 'turret' }>): void {
  const owner = w.fighters[t.ownerId];
  const def = owner?.def.turret && owner.def.projectiles?.[owner.def.turret.projectile];
  if (!owner || !def) return;
  const enemy = nearestEnemy(w, t);
  if (!enemy) return;
  const dir: 1 | -1 = Math.sign(enemy.x - t.x) < 0 ? -1 : 1;
  const p: Projectile = {
    id: w.nextId++, ownerId: owner.id, creditId: owner.id, team: owner.team, defKey: owner.def.turret!.projectile, def,
    x: t.x, y: def.spawn?.y ?? DEFAULT_SPAWN.y, z: t.z, vx: def.speed * dir, vy: def.vy ?? 0, vz: 0,
    age: 0, facing: dir, hitsLeft: def.stationary ? 0 : (def.pierce ?? 1), hitTargets: [], damageMult: 1,
    speed: def.speed, armed: true, delayLeft: 0, landed: false,
  };
  w.projectiles.push(p);
}

/** Age helpers (ascending id): turrets shoot and expire; afterimages advance their tape (hits are collected in combat.ts). */
export function updateHelpers(w: World): void {
  for (const h of [...w.helpers]) {
    h.age++;
    if (h.kind === 'turret') {
      if (h.age >= h.ttl) { w.helpers = w.helpers.filter((x) => x !== h); continue; }
      const interval = h.overclockLeft > 0 ? Math.max(1, Math.floor(h.fireEvery / 2)) : h.fireEvery;
      if (h.overclockLeft > 0) h.overclockLeft--;
      if (h.age % interval === 0) fireTurret(w, h);
    } else {
      const cur = h.tape[h.age - 1], prev = h.tape[h.age - 2];
      // a new move instance (different move, or the frame index rewound) forgets who it hit
      if (cur && (!prev || prev.moveId !== cur.moveId || cur.frameIndex < prev.frameIndex)) h.hitTargets = [];
    }
  }
}
