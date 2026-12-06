import { MP_MAX, MP_REGEN_PER_TICK } from './constants';
import { Button, InputBuffer, type InputBufferState } from './input';
import { DEFAULT_SPAWN, nearestEnemy, type Projectile } from './projectiles';
import { queueChain, tryCancel, updateFighter } from './fighter';
import { HISTORY_LEN, type Fighter, type HistoryEntry, type World } from './world';

/** A clone's fighter state as stored (JSON-safe): the def is the owner's, the input buffer is kept as its plain state. */
export type CloneBody = Omit<Fighter, 'def' | 'input'> & { input: InputBufferState };

export type Helper =
  | { id: number; kind: 'turret'; ownerId: number; team: number; x: number; z: number; age: number; ttl: number; fireEvery: number; overclockLeft: number }
  | { id: number; kind: 'afterimage'; ownerId: number; team: number; age: number; ttl: number; tape: HistoryEntry[]; damageMult: number; hitTargets: { id: number; at: number }[] }
  /** A fighting copy of its owner: a full fighter body driven by the owner's input, `delay` ticks late and mirrored
   *  left/right (`queue` holds the frames not yet played). It hits and can be hit; it is not in world.fighters. */
  | { id: number; kind: 'clone'; ownerId: number; team: number; age: number; ttl: number; delay: number; damageMult: number; queue: number[]; body: CloneBody };

export const TURRET_OFFSET = 50;
/** A clone appears this far beyond the nearest enemy, on the side away from its owner (a pincer). */
export const CLONE_OFFSET = 70;

/** Clone bodies use negative ids, so they never collide with fighter ids in hit memories. */
export const cloneBodyId = (helperId: number): number => -(helperId + 1);
export const isClone = (f: { id: number }): boolean => f.id < 0;

/** A live Fighter object for a clone (owner's def, rebuilt input buffer). Write changes back with storeClone. */
export function cloneView(w: World, h: Extract<Helper, { kind: 'clone' }>): Fighter | null {
  const owner = w.fighters[h.ownerId];
  if (!owner) return null;
  const { input, ...rest } = h.body;
  return { ...rest, def: owner.def, input: InputBuffer.fromJSON(input) };
}

export function storeClone(h: Extract<Helper, { kind: 'clone' }>, v: Fighter): void {
  const { def: _def, input, ...rest } = v;
  h.body = { ...rest, input: input.toJSON() };
}

/** Remove a clone and say where it vanished. */
export function removeClone(w: World, h: Extract<Helper, { kind: 'clone' }>): void {
  w.helpers = w.helpers.filter((x) => x !== h);
  w.events.push({ type: 'cloneGone', id: h.id, owner: h.ownerId, x: h.body.x, z: h.body.z });
}

/** Swap Left and Right: the clone mirrors its owner, so both close in on a foe between them. */
const mirror = (frame: number): number =>
  (frame & ~(Button.Left | Button.Right)) | (frame & Button.Left ? Button.Right : 0) | (frame & Button.Right ? Button.Left : 0);

/** One clone per owner (a new cast replaces the old one), placed beyond the nearest enemy, or ahead of the owner. */
export function spawnClone(w: World, owner: Fighter): void {
  const def = owner.def.clone;
  if (!def) return;
  for (const old of w.helpers.filter((h) => h.kind === 'clone' && h.ownerId === owner.id)) removeClone(w, old as Extract<Helper, { kind: 'clone' }>);
  const foe = nearestEnemy(w, owner);
  const side = foe ? Math.sign(foe.x - owner.x) || owner.facing : owner.facing;
  const x = Math.min(Math.max((foe ? foe.x : owner.x) + side * CLONE_OFFSET, 0), w.stage.width);
  const z = foe ? foe.z : owner.z;
  const id = w.nextId++;
  const body: CloneBody = {
    id: cloneBodyId(id), team: owner.team,
    x, y: 0, z, vx: 0, vy: 0, vz: 0, facing: foe ? (side > 0 ? -1 : 1) : owner.facing,
    hp: def.hp, mp: owner.mp, fall: 0, stun: 0, state: 'idle', stateTick: 0,
    moveId: null, frameIndex: 0, frameTick: 0, chainQueued: false, moveSeq: 0, airAttackUsed: false,
    hitTargets: [], heldItemId: null, input: { frames: [], used: [] },
    statuses: [], hitstop: 0, activeTicks: 0, chargeTicks: 0, heldBy: null, grabbedId: null, shove: 0, history: [],
    stocks: 1, respawnAt: -1, respawnInvuln: 0, outAt: -1, stats: { kos: 0, falls: 0, damageDealt: 0, lastHitBy: null },
    sample: owner.sample, ai: null, summonedBy: null, expiresAt: -1, airJumpsLeft: owner.def.stats.airJumps ?? 0, landingShock: null,
    chainBranch: null, juggle: 0, phase: 0,
  };
  w.helpers.push({ id, kind: 'clone', ownerId: owner.id, team: owner.team, age: 0, ttl: def.ttl, delay: def.delay, damageMult: def.damageMult, queue: [], body });
}

/** Per tick: feed the owner's (delayed, mirrored) input to the clone's body and run the normal fighter update on it.
 *  A pure clone: it casts the owner's specials from its own MP pool (the owner's MP when cast, regenerating), plays back
 *  the owner's sample, and keeps its own history (Rewind). It cannot make clones and never picks up crates. Its projectiles
 *  are credited to the owner at its damageMult. Gone when its owner is KO'd or its time runs out. */
function updateClone(w: World, h: Extract<Helper, { kind: 'clone' }>): void {
  const owner = w.fighters[h.ownerId];
  if (!owner || owner.state === 'ko' || h.age >= h.ttl || h.body.hp <= 0) { removeClone(w, h); return; }
  h.queue.push(mirror(owner.input.last()));
  const frame = h.queue.length > h.delay ? h.queue.shift()! : 0;
  const v = cloneView(w, h)!;
  v.sample = owner.sample; // one memory: whatever Echo holds, her clone plays back
  v.input.push(frame);
  const before = w.nextId;
  if (v.hitstop > 0) {
    if (!tryCancel(w, v)) queueChain(v, Button.Attack);
    v.hitstop--;
  } else {
    v.activeTicks++;
    updateFighter(w, v);
  }
  v.x = Math.min(Math.max(v.x, 0), w.stage.width);
  v.z = Math.min(Math.max(v.z, 0), w.stage.depth);
  v.mp = Math.min(MP_MAX, v.mp + MP_REGEN_PER_TICK);
  v.history.push({ x: v.x, y: v.y, z: v.z, facing: v.facing, state: v.state, moveId: v.moveId, frameIndex: v.frameIndex, activeTicks: v.activeTicks, hp: v.hp });
  if (v.history.length > HISTORY_LEN) v.history.shift();
  // projectiles it fired this tick belong to the owner (credit, defs and snapshots key on real fighter ids), scaled down
  for (const p of w.projectiles) {
    if (p.id < before || p.ownerId !== v.id) continue;
    p.ownerId = owner.id; p.creditId = owner.id;
    p.link = -1; // a clone's arrow never opens its owner's cancel window
    if (p.defFrom === v.id) p.defFrom = owner.id;
    p.damageMult *= h.damageMult;
  }
  storeClone(h, v);
}

type Turret = Extract<Helper, { kind: 'turret' }>;

/** The owner's live turrets, oldest first (helpers are kept in id order). */
const ownerTurrets = (w: World, ownerId: number): Turret[] =>
  w.helpers.filter((h): h is Turret => h.kind === 'turret' && h.ownerId === ownerId);

/** True when `owner` has a live turret (gate for Recall). */
export const hasTurret = (w: World, owner: Fighter): boolean => ownerTurrets(w, owner.id).length > 0;

/** Place a turret in front of the owner. At most `turret.maxActive` (default 1) per owner: one more removes the oldest. */
export function deployTurret(w: World, owner: Fighter): void {
  const def = owner.def.turret;
  if (!def) return;
  const mine = ownerTurrets(w, owner.id);
  const drop = new Set<Helper>(mine.slice(0, Math.max(0, mine.length - (def.maxActive ?? 1) + 1)));
  if (drop.size > 0) w.helpers = w.helpers.filter((h) => !drop.has(h));
  w.helpers.push({
    id: w.nextId++, kind: 'turret', ownerId: owner.id, team: owner.team,
    x: Math.min(Math.max(owner.x + TURRET_OFFSET * owner.facing, 0), w.stage.width), z: owner.z,
    age: 0, ttl: def.ttl, fireEvery: def.fireEvery, overclockLeft: 0,
  });
}

/** Refresh (not stack) the overclock timer of every one of the owner's turrets. */
export function overclockTurret(w: World, owner: Fighter): void {
  const def = owner.def.turret;
  if (!def) return;
  for (const t of ownerTurrets(w, owner.id)) t.overclockLeft = def.overclockTicks;
}

/** Remove every one of the owner's turrets and refund `refundMp` per turret (capped at MP_MAX). */
export function recallTurret(w: World, owner: Fighter, refundMp: number): void {
  const mine = new Set<Helper>(ownerTurrets(w, owner.id));
  if (mine.size === 0) return;
  w.helpers = w.helpers.filter((h) => !mine.has(h));
  owner.mp = Math.min(MP_MAX, owner.mp + refundMp * mine.size);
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
    id: w.nextId++, ownerId: owner.id, creditId: owner.id, defFrom: owner.id, team: owner.team, defKey: owner.def.turret!.projectile, def,
    x: t.x, y: def.spawn?.y ?? DEFAULT_SPAWN.y, z: t.z, vx: def.speed * dir, vy: def.vy ?? 0, vz: 0,
    age: 0, facing: dir, hitsLeft: def.stationary ? 0 : (def.pierce ?? 1), hitTargets: [], damageMult: 1,
    speed: def.speed, armed: true, delayLeft: 0, landed: false, link: -1,
  };
  w.projectiles.push(p);
}

/** Age helpers (ascending id): turrets shoot and expire; afterimages advance their tape; clones act (hits are collected in combat.ts). */
export function updateHelpers(w: World): void {
  for (const h of [...w.helpers]) {
    h.age++;
    if (h.kind === 'turret') {
      if (h.age >= h.ttl) { w.helpers = w.helpers.filter((x) => x !== h); continue; }
      const interval = h.overclockLeft > 0 ? Math.max(1, Math.floor(h.fireEvery / 2)) : h.fireEvery;
      if (h.overclockLeft > 0) h.overclockLeft--;
      if (h.age % interval === 0) fireTurret(w, h);
    } else if (h.kind === 'clone') {
      updateClone(w, h);
    } else {
      const cur = h.tape[h.age - 1], prev = h.tape[h.age - 2];
      // a new move instance (different move, or the frame index rewound) forgets who it hit
      if (cur && (!prev || prev.moveId !== cur.moveId || cur.frameIndex < prev.frameIndex)) h.hitTargets = [];
    }
  }
}
