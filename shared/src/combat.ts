import { moveOf } from './moves';
import { overlaps } from './math';
import {
  DEFEND_DAMAGE_MULT, DEFEND_KNOCKBACK_MULT, FALL_KNOCKDOWN, HITSTOP_DEFENDED, HITSTOP_KNOCKDOWN, FREEZE_SHATTER_BONUS, HITSTOP_NORMAL,
  JUGGLE_MAX, JUGGLE_MIN_VY, JUGGLE_VY_DECAY, LAUNCH_MIN_KBY, LAUNCH_VY_BOOST, LAUNCH_VY_CAP, PARRY_STUN_TICKS, PARRY_WINDOW, Z_HIT_RANGE,
} from './constants';
import { applyFrame, chargedHitbox, currentFrame, enterStun, isInvulnerable, setState, startMove } from './fighter';
import type { HitSpec, Hitbox, LandingShock, MoveFrame, StatusApply } from './schema';
import { breakHold } from './grab';
import { absorbWithShield, applyStatus, hasStatus } from './status';
import { BOOMERANG_MAX_AGE, FLAT_TICKS, ITEM_SPECS, THROW_WEAR, bounceBall, dropItem, heldItem, knockLoose, settleCrate, wearItem } from './items';
import type { Projectile } from './projectiles';
import { cloneView, isClone, removeClone, storeClone, type Helper } from './helpers';
import { onKo } from './arena';
import { PLAYER_TEAM } from './campaign';
import { HAZARDS, HAZARD_ID, hazardHits } from './moments';
import type { Fighter, Item, Sample, World } from './world';

const COUNTER_HITSTOP = 6;
/** Night Mark payoff: damage multiplier and silence ticks on the marker's next hit */
const MARK_DAMAGE_MULT = 1.5, MARK_SILENCE_TICKS = 60;
/** share of a hit's damage that super armor lets through */
export const ARMOR_DAMAGE_MULT = 0.75;
/** height of a landing shock's ground box (px above the floor) */
export const QUAKE_HEIGHT = 40;

/** A launcher: the hit throws mostly upward (at least twice as much lift as push, and a real lift). Cosmetic: the client aims its particles up. */
export const isLaunch = (kbx: number, kby: number): boolean => kby >= LAUNCH_MIN_LIFT && kby >= 2 * Math.abs(kbx);
const LAUNCH_MIN_LIFT = 8;

/** share of a hit's damage that lands once the target's juggle is at JUGGLE_MAX */
export const JUGGLE_CAPPED_DAMAGE = 0.5;
/** Base launch vy of a knockdown hit: kby over weight (at least 4); a launcher (lift >= LAUNCH_MIN_KBY, not a throw) gets the boost. */
export function launchBase(kbx: number, kby: number, weight: number, isThrow: boolean): number {
  const base = kby / weight;
  const boosted = !isThrow && kby >= LAUNCH_MIN_KBY && kby >= Math.abs(kbx) ? Math.max(base, Math.min(base * LAUNCH_VY_BOOST, LAUNCH_VY_CAP)) : base;
  return Math.max(boosted, 4);
}
/** A knockdown's launch vy after `juggle` earlier air hits: decayed by JUGGLE_VY_DECAY per hit, floored at JUGGLE_MIN_VY. */
export function juggleLaunch(vy: number, juggle: number): number {
  let v = vy;
  for (let i = 0; i < juggle; i++) v *= JUGGLE_VY_DECAY; // a loop, not a power function (see the snapshot.test.ts float rule)
  return Math.max(v, JUGGLE_MIN_VY);
}

/** Super armor: an armored frame of the current move, or the armor status. */
const isArmored = (t: Fighter): boolean => (t.state === 'move' && currentFrame(t)?.armor === true) || hasStatus(t, 'armor');

interface Hit {
  attackerId: number; target: Fighter;
  damage: number; /** signed x knockback before weight */ kbx: number; kby: number; fall: number; hitstun: number;
  defended: boolean;
  /** forced px shove and its direction (sign) */ push: number; pushDir: number;
  /** Fighter hits remember their victim so a move hits each target once; crate hits have no such memory. */
  source: Fighter | null;
  /** a linked projectile's owner, still in the basic that fired it: the hit is remembered in its hitTargets too (opens the cancel) */
  linked?: Fighter;
  status?: StatusApply; element: string;
  /** Night Mark: ticks of the mark this hit applies to an undefended target (amount = attacker id) */ mark?: number;
  /** extra damage against a burning, undefended target; consumes the burn */ ignite?: number;
  /** impact point: target centre at collection time */ x: number; y: number; z: number;
  sourceKind: 'fighter' | 'crate' | 'projectile' | 'afterimage' | 'quake' | 'hazard';
  /** a throw (release): ignores armor */ isThrow?: boolean;
  /** a throw's landing shock, armed on the target when the throw knocks it down */ shock?: LandingShock;
  /** move id, projectile key or 'crate', passed to the hit event */ sourceName: string;
  /** tie-breaker after attacker and target ids: projectile or helper id; -1 for other hits */ sourceId: number;
  /** what a mimic struck by this hit can copy: projectiles, and strikes from specials (moves with an MP cost) */
  copy?: Sample;
}

type Clone = Extract<Helper, { kind: 'clone' }>;

/** The frame's hitbox (charge-scaled when it has chargeScale); on a playback frame with a copied strike stored, the playback box carrying the copied hit. */
function activeHitbox(a: Fighter, frame: MoveFrame | null | undefined): Hitbox | undefined {
  if (!frame) return undefined;
  if (frame.hitbox) return chargedHitbox(a, frame.hitbox);
  if (frame.playback && a.sample?.kind === 'hit') return { ...frame.playback.box, ...a.sample.hit };
  return undefined;
}

/** The strike a mimic may copy from fighter `a`'s current hit: only moves that cost MP (specials). */
function strikeCopy(a: Fighter, hb: Hitbox): Sample | undefined {
  const move = a.moveId === null ? undefined : a.def.moves[a.moveId];
  if (isClone(a) || !(move?.mpCost ?? 0)) return undefined;
  const { damage, knockback, hitstun, fall, status, push, unblockable } = hb;
  return {
    kind: 'hit', element: a.def.theme.element, name: a.moveId ?? '',
    hit: { damage, knockback: [knockback[0], knockback[1]], hitstun, fall, ...(status ? { status: { ...status } } : {}), ...(push ? { push } : {}), ...(unblockable ? { unblockable } : {}) },
  };
}

const impact = (t: Fighter) => ({ x: t.x, y: t.y + t.def.stats.hurtbox.h / 2, z: t.z });

function hitboxHits(a: { x: number; y: number; z: number; facing: 1 | -1 }, hb: Hitbox, t: Fighter): boolean {
  const ax0 = a.facing === 1 ? a.x + hb.x : a.x - hb.x - hb.w;
  const hurt = t.def.stats.hurtbox;
  return (hb.stageWide || overlaps(ax0, ax0 + hb.w, t.x - hurt.w / 2, t.x + hurt.w / 2))
    && overlaps(a.y + hb.y, a.y + hb.y + hb.h, t.y, t.y + hurt.h)
    && Math.abs(a.z - t.z) <= (hb.zRange ?? Z_HIT_RANGE);
}

function crateHits(c: Item, t: Fighter): boolean {
  const size = ITEM_SPECS[c.kind].size;
  const hurt = t.def.stats.hurtbox;
  return overlaps(c.x - size / 2, c.x + size / 2, t.x - hurt.w / 2, t.x + hurt.w / 2)
    && overlaps(c.y, c.y + size, t.y, t.y + hurt.h)
    && Math.abs(c.z - t.z) <= Z_HIT_RANGE;
}

/**
 * Snapshot defend state at collection time so earlier hits this tick cannot change the outcome of later ones.
 * A defender blocks hits from the side it faces. Fighters have no body collision, so an attacker that steps or slides
 * into the defender can end up a few px past its centre while still facing it: while the two overlap (within half the
 * defender's hurtbox) and face each other, the hit is frontal and blockable. `attackerFacing` is given for fighter hits.
 */
const isDefending = (t: Fighter, attackerX: number, spec?: HitSpec, attackerFacing?: 1 | -1): boolean => {
  if (spec?.unblockable || t.state !== 'defend') return false;
  const dir = Math.sign(attackerX - t.x);
  if (dir === 0 || t.facing === dir) return true;
  return attackerFacing === -t.facing && Math.abs(attackerX - t.x) <= t.def.stats.hurtbox.w / 2;
};

/** Fighters and clone bodies strike every opposing fighter and clone body. A clone's hits are credited to its owner
 *  and scaled by its damageMult. */
function collectFighterHits(w: World, hits: Hit[], clones: Map<Fighter, Clone>): void {
  const bodies = [...w.fighters, ...clones.keys()];
  for (const a of bodies) {
    const hb = a.state === 'move' ? activeHitbox(a, currentFrame(a)) : undefined;
    if (!hb) continue;
    const clone = clones.get(a);
    const copy = strikeCopy(a, hb);
    for (const t of bodies) {
      if (t === a || t.team === a.team || isInvulnerable(t)) continue;
      const prior = a.hitTargets.find((h) => h.id === t.id);
      if (prior && (hb.rehit === undefined || a.activeTicks - prior.at < hb.rehit)) continue;
      if (!hitboxHits(a, hb, t)) continue;
      hits.push({
        attackerId: clone ? clone.ownerId : a.id, target: t, damage: clone ? Math.round(hb.damage * clone.damageMult) : hb.damage,
        kbx: hb.knockback[0] * a.facing, kby: hb.knockback[1],
        fall: hb.fall, hitstun: hb.hitstun, defended: isDefending(t, a.x, hb, a.facing), push: hb.push ?? 0, pushDir: a.facing, source: a,
        ...(hb.status ? { status: hb.status } : {}), ...(hb.mark ? { mark: hb.mark } : {}), ...(hb.ignite ? { ignite: hb.ignite } : {}), element: a.def.theme.element, ...impact(t), sourceKind: 'fighter', sourceId: clone ? clone.id : -1, sourceName: a.moveId ?? '',
        ...(copy ? { copy } : {}),
      });
    }
  }
}

/** A throw: the grabber's `release` frame (on entry) hits the fighter it holds, never defended, and ends the hold. */
function collectReleaseHits(w: World, hits: Hit[]): void {
  for (const a of w.fighters) {
    if (a.state !== 'move' || a.grabbedId === null || a.frameTick !== 0) continue;
    const r = currentFrame(a)?.release;
    const t = w.fighters[a.grabbedId];
    if (!r || !t || t.heldBy !== a.id) continue;
    breakHold(w, t);
    hits.push({
      attackerId: a.id, target: t, damage: r.damage, kbx: r.knockback[0] * a.facing, kby: r.knockback[1],
      fall: r.fall, hitstun: r.hitstun, defended: false, push: r.push ?? 0, pushDir: a.facing, source: a,
      ...(r.status ? { status: r.status } : {}), element: a.def.theme.element, ...impact(t), sourceKind: 'fighter', sourceId: -1, sourceName: a.moveId ?? '',
      isThrow: true, ...(r.landingShock ? { shock: r.landingShock } : {}),
    });
  }
}

/**
 * Landing shocks: a thrown fighter that landed this tick sets off a one-tick ground hit centred on its landing spot. It hits
 * every other hittable body opposing the thrower (fighters and clone bodies) on the ground in the box, never the thrown
 * fighter, credited to the thrower and pushed away from the spot. The shock is spent either way.
 */
function collectQuakeHits(w: World, hits: Hit[], clones: Map<Fighter, Clone>): void {
  const bodies = [...w.fighters, ...clones.keys()];
  for (const f of w.fighters) {
    const s = f.landingShock;
    if (!s?.landed) continue;
    f.landingShock = null;
    const thrower = w.fighters[s.by];
    if (!thrower) continue;
    w.events.push({ type: 'quake', id: s.by, x: f.x, z: f.z });
    for (const t of bodies) {
      if (t === f || t.team === thrower.team || isInvulnerable(t)) continue;
      const hurt = t.def.stats.hurtbox;
      if (!overlaps(f.x - s.w / 2, f.x + s.w / 2, t.x - hurt.w / 2, t.x + hurt.w / 2) || !overlaps(0, QUAKE_HEIGHT, t.y, t.y + hurt.h)
        || Math.abs(t.z - f.z) > s.zRange) continue;
      const dir = Math.sign(t.x - f.x) || 1;
      hits.push({
        attackerId: s.by, target: t, damage: s.damage, kbx: s.knockback[0] * dir, kby: s.knockback[1], fall: s.fall, hitstun: s.hitstun,
        defended: isDefending(t, f.x), push: 0, pushDir: dir, source: null, element: thrower.def.theme.element, ...impact(t),
        sourceKind: 'quake', sourceId: f.id, sourceName: 'quake',
      });
    }
  }
}

/**
 * A thrown item hits the first (lowest id) opposing fighter it overlaps that it has not hit this throw. Afterwards, by
 * kind: settle (crates, rocks, thrown blades), vanish (shuriken, net), fly on (boomerang) or bounce back (ball).
 * Landing settles it too (a ball bounces a few times first).
 */
function collectCrateHits(w: World, hits: Hit[]): void {
  for (const c of w.items) {
    if (c.thrownBy === null || c.gone) continue;
    const spec = ITEM_SPECS[c.kind];
    const thrower = w.fighters[c.thrownBy];
    const t = w.fighters.find((f) => f.team !== thrower?.team && !isInvulnerable(f) && !c.hit.includes(f.id) && crateHits(c, f));
    if (t && spec.hit) {
      const h = spec.hit;
      const dir = Math.sign(c.vx) || Math.sign(t.x - c.x) || 1;
      hits.push({
        attackerId: c.thrownBy, target: t, damage: h.damage, kbx: h.knockback[0] * dir,
        kby: h.knockback[1], fall: h.fall, hitstun: h.hitstun, defended: isDefending(t, c.x, h), push: 0, pushDir: 0, source: null,
        ...(h.status ? { status: h.status } : {}), element: c.kind, ...impact(t), sourceKind: 'crate', sourceId: -1, sourceName: c.kind,
      });
      c.hit.push(t.id);
      if (wearItem(w, c, spec.use === 'weapon' ? THROW_WEAR : 1)) continue;
      if (spec.afterHit === 'gone') { c.gone = true; c.thrownBy = null; continue; }
      if (spec.afterHit === 'bounce') { c.vx = -c.vx * 0.4; c.vy = 5; continue; }
      if (spec.afterHit === 'settle') { settleCrate(c); continue; }
    }
    if (c.y <= 0 && c.vy <= 0) {
      if (spec.flight === 'bounce' && bounceBall(c)) continue;
      if (spec.flight === 'return' && c.age <= BOOMERANG_MAX_AGE) continue; // a boomerang flies level until it gives up
      if (spec.flight === 'flat' && c.age <= FLAT_TICKS) continue;
      settleCrate(c);
    }
  }
}

/** Any active fighter hitbox that touches a loose ball kicks it away (the kicker's team is then safe from it). */
function kickBalls(w: World): void {
  for (const c of w.items) {
    if (c.kind !== 'ball' || c.gone || c.heldBy !== null) continue;
    for (const a of w.fighters) {
      const hb = a.state === 'move' ? currentFrame(a)?.hitbox : undefined;
      if (!hb || (c.thrownBy === a.id && c.age < 8)) continue;
      const x0 = a.facing === 1 ? a.x + hb.x : a.x - hb.x - hb.w;
      const size = ITEM_SPECS.ball.size;
      if (!overlaps(x0, x0 + hb.w, c.x - size / 2, c.x + size / 2) || !overlaps(a.y + hb.y, a.y + hb.y + hb.h, c.y, c.y + size)
        || Math.abs(a.z - c.z) > Z_HIT_RANGE) continue;
      c.thrownBy = a.id; c.age = 0; c.hit = [];
      c.vx = 13 * a.facing; c.vy = 7; c.vz = 0;
      w.events.push({ type: 'item', id: a.id, kind: 'ball', action: 'kick' });
      break;
    }
  }
}

function projectileHits(p: Projectile, t: Fighter): boolean {
  const hurt = t.def.stats.hurtbox;
  return overlaps(p.x - p.def.w / 2, p.x + p.def.w / 2, t.x - hurt.w / 2, t.x + hurt.w / 2)
    && overlaps(p.y, p.y + p.def.h, t.y, t.y + hurt.h)
    && Math.abs(p.z - t.z) <= (p.def.zRange ?? Z_HIT_RANGE);
}

/**
 * Projectiles hit opposing fighters in ascending projectile id order, each against its nearest candidates first (R5). Non-stationary ones spend one
 * `hitsLeft` per distinct target and are removed at 0; stationary ones (ruling R1) are never consumed. Any projectile with
 * `rehit` re-hits a target once `rehit` ticks have passed since its last hit; a re-hit never spends `hitsLeft`.
 */
function collectProjectileHits(w: World, hits: Hit[], clones: Map<Fighter, Clone>): void {
  const bodies = [...w.fighters, ...clones.keys()];
  for (const p of w.projectiles) {
    const spec = p.def.hit;
    if (!p.armed || !spec || p.def.blocksProjectiles && spec.damage <= 0) continue;
    // R5: nearest first along the travel direction (stationary / vx 0: |dx| then |dz|); fighter id only breaks exact ties.
    const forward = !p.def.stationary && p.vx !== 0 ? Math.sign(p.vx) : 0;
    const key = (t: Fighter): [number, number] =>
      forward !== 0 ? [(t.x - p.x) * forward, 0] : [Math.abs(t.x - p.x), Math.abs(t.z - p.z)];
    // a bow-shot basic: the owner still playing the very move instance that fired this shot (not a later move, not a reflect)
    const owner = p.link >= 0 ? w.fighters[p.ownerId] : undefined;
    const linked = owner && owner.moveId !== null && owner.moveSeq === p.link && owner.team === p.team ? owner : undefined;
    const candidates = bodies.filter((t) => t.team !== p.team && !isInvulnerable(t) && projectileHits(p, t))
      .sort((a, b) => key(a)[0] - key(b)[0] || key(a)[1] - key(b)[1] || a.id - b.id);
    for (const t of candidates) {
      if (!p.def.stationary && p.hitsLeft <= 0) break;
      const prior = p.hitTargets.find((h) => h.id === t.id);
      if (prior && (p.def.rehit === undefined || p.age - prior.at < p.def.rehit)) continue;
      if (prior) prior.at = p.age; else p.hitTargets.push({ id: t.id, at: p.age });
      if (!p.def.stationary && !prior) p.hitsLeft--;
      const dir = p.def.stationary ? Math.sign(t.x - p.x) || 1 : Math.sign(p.vx) || p.facing;
      // a travelling shot is blocked from the side it flies in from, even once it has passed the target's centre (it can
      // overlap a lying or getting-up body and land on the first vulnerable tick)
      const fromX = !p.def.stationary && p.vx !== 0 ? t.x - Math.sign(p.vx) : p.x;
      hits.push({
        attackerId: p.creditId, target: t, damage: Math.round(spec.damage * p.damageMult), kbx: spec.knockback[0] * dir,
        kby: spec.knockback[1], fall: spec.fall, hitstun: spec.hitstun, defended: isDefending(t, fromX, spec), push: spec.push ?? 0, pushDir: dir, source: null,
        ...(linked ? { linked } : {}),
        ...(spec.status ? { status: spec.status } : {}), ...(spec.mark ? { mark: spec.mark } : {}), ...(spec.ignite ? { ignite: spec.ignite } : {}), element: p.def.element, ...impact(t),
        sourceKind: 'projectile', sourceId: p.id, sourceName: p.defKey,
        copy: { kind: 'projectile', from: p.defFrom, key: p.defKey },
      });
    }
  }
  w.projectiles = w.projectiles.filter((p) => p.def.stationary || p.hitsLeft > 0);
}

/**
 * Afterimages replay their tape entry for this tick; an entry in a move frame with a hitbox hits opposing fighters at
 * damageMult (ruling R2: computed from the def), attributed to the owner, with no attacker hit-stop. Finished ones are removed.
 */
function collectAfterimageHits(w: World, hits: Hit[]): void {
  for (const im of w.helpers) {
    if (im.kind !== 'afterimage') continue;
    const e = im.tape[im.age - 1];
    const owner = w.fighters[im.ownerId];
    const hb = e && owner && e.state === 'move' && e.moveId !== null ? moveOf(owner, e.moveId)?.frames[e.frameIndex]?.hitbox : undefined;
    if (!e || !owner || !hb) continue;
    for (const t of w.fighters) {
      if (t.team === im.team || isInvulnerable(t)) continue;
      const prior = im.hitTargets.find((h) => h.id === t.id);
      if (prior && (hb.rehit === undefined || e.activeTicks - prior.at < hb.rehit)) continue;
      if (!hitboxHits(e, hb, t)) continue;
      if (prior) prior.at = e.activeTicks; else im.hitTargets.push({ id: t.id, at: e.activeTicks });
      hits.push({
        attackerId: im.ownerId, target: t, damage: Math.round(hb.damage * im.damageMult), kbx: hb.knockback[0] * e.facing,
        kby: hb.knockback[1], fall: hb.fall, hitstun: hb.hitstun, defended: isDefending(t, e.x, hb, e.facing), push: hb.push ?? 0, pushDir: e.facing, source: null,
        ...(hb.status ? { status: hb.status } : {}), ...(hb.mark ? { mark: hb.mark } : {}), element: owner.def.theme.element, ...impact(t),
        sourceKind: 'afterimage', sourceId: im.id, sourceName: e.moveId ?? '',
      });
    }
  }
  w.helpers = w.helpers.filter((h) => h.kind !== 'afterimage' || h.age < h.tape.length);
}

/** A signature moment's hazards (moments.ts) strike everyone in them once, friend and foe, with nobody credited. */
function collectHazardHits(w: World, hits: Hit[]): void {
  for (const s of w.campaign?.moment?.shots ?? []) {
    const { hit, element } = HAZARDS[s.kind];
    for (const t of w.fighters) {
      if (isInvulnerable(t) || !hazardHits(s, t)) continue;
      s.hit.push(t.id);
      const dir = Math.sign(s.vx) || Math.sign(t.x - s.x) || 1;
      hits.push({
        attackerId: HAZARD_ID, target: t, damage: hit.damage, kbx: hit.knockback[0] * dir, kby: hit.knockback[1], fall: hit.fall, hitstun: hit.hitstun,
        defended: isDefending(t, s.x, hit), push: 0, pushDir: dir, source: null, element, ...impact(t), sourceKind: 'hazard', sourceId: s.id, sourceName: s.kind,
      });
    }
  }
}

/** Detect every hit first (fighter hitboxes and thrown crates alike), then apply them in (attacker id, target id) order. */
export function resolveHits(w: World): void {
  const hits: Hit[] = [];
  // clone bodies take part as live fighter objects for this phase, then are written back (or removed when destroyed)
  const clones = new Map<Fighter, Clone>();
  for (const h of w.helpers) {
    if (h.kind !== 'clone') continue;
    const v = cloneView(w, h);
    if (v) clones.set(v, h);
  }
  collectReleaseHits(w, hits);
  collectQuakeHits(w, hits, clones);
  collectFighterHits(w, hits, clones);
  kickBalls(w);
  collectCrateHits(w, hits);
  collectProjectileHits(w, hits, clones);
  collectAfterimageHits(w, hits);
  collectHazardHits(w, hits);
  hits.sort((p, q) => p.attackerId - q.attackerId || p.target.id - q.target.id || p.sourceId - q.sourceId);

  for (const h of hits) {
    const { attackerId, target: t, damage: rawDamage, kbx: rawKbx, kby, fall, hitstun, defended, source } = h;
    if (t.state === 'ko') continue; // already KO'd by an earlier hit this tick
    // remembered before any outcome, like a melee hit: a blocked, parried, caught or countered hit still counts as connected
    for (const m of [source, h.linked]) {
      if (!m) continue;
      const prior = m.hitTargets.find((x) => x.id === t.id);
      if (prior) prior.at = m.activeTicks; else m.hitTargets.push({ id: t.id, at: m.activeTicks });
    }
    const clone = isClone(t);
    // whoever keeps the sample: the fighter, or a clone's owner (one memory shared with its clone)
    const keeper = clone ? w.fighters[clones.get(t)!.ownerId] : t;
    // Sample: a copyable hit landing in a sample window, or on a fighter carrying the ward, is caught (nullified: no damage,
    // knockback or hitstun) and stored instead. The ward is spent on the catch; later hits of the same special land as normal.
    const warded = hasStatus(t, 'ward');
    if (keeper && h.copy && (warded || (t.state === 'move' && currentFrame(t)?.sample))) {
      if (warded) t.statuses = t.statuses.filter((s) => s.kind !== 'ward');
      if (h.sourceKind === 'fighter' && source) source.hitstop = Math.max(source.hitstop, COUNTER_HITSTOP);
      keeper.sample = h.copy; t.sample = h.copy;
      w.events.push({ type: 'sample', id: keeper.id, name: sampleName(h.copy), caught: true });
      continue;
    }
    // Counter: an undefended hit on a counter frame is nullified and answered with the counter move.
    const counter = t.moveId === null ? undefined : moveOf(t, t.moveId)?.frames[t.frameIndex]?.counter;
    if (counter && !defended && t.def.moves[counter.move]) {
      if (h.sourceKind === 'fighter' && source) source.hitstop = Math.max(source.hitstop, COUNTER_HITSTOP);
      dropItem(w, t);
      startMove(t, counter.move);
      applyFrame(w, t);
      w.events.push({ type: 'counter', id: t.id });
      continue;
    }
    // Perfect Guard: a blocked hit landing within PARRY_WINDOW ticks of entering defend is parried (stateTick counts the
    // defend ticks: 0 on the entry tick). No damage, no push; the striking body is stunned, a travelling projectile breaks.
    if (defended && t.def.parry && t.state === 'defend' && t.stateTick <= PARRY_WINDOW) {
      parry(w, h);
      continue;
    }
    breakHold(w, t); // any other hit knocks a held fighter loose
    // Night Mark payoff: an undefended hit from the marker on a fighter carrying their mark deals x1.5, silences, and clears it.
    // A hit that itself applies a mark just refreshes it.
    let baseDamage = rawDamage;
    const marked = !defended && !clone && !h.mark ? t.statuses.find((x) => x.kind === 'mark' && x.amount === attackerId) : undefined;
    if (marked) {
      baseDamage = Math.round(rawDamage * MARK_DAMAGE_MULT);
      t.statuses = t.statuses.filter((x) => x !== marked);
      w.events.push({ type: 'markPop', id: t.id, x: h.x, y: h.y, z: h.z });
    }
    const kbx = rawKbx / t.def.stats.weight;
    // Shatter: an undefended hit on a frozen fighter (not another freeze) breaks the ice for bonus damage and a knockdown.
    const shatter = !defended && !clone && h.status?.kind !== 'freeze' && hasStatus(t, 'freeze');
    if (shatter) t.statuses = t.statuses.filter((s) => s.kind !== 'freeze');
    // Ignite: a burning, undefended target takes extra damage and loses its burn (clones carry no statuses)
    const ignited = !!h.ignite && !defended && !clone && hasStatus(t, 'burn');
    if (ignited) t.statuses = t.statuses.filter((x) => x.kind !== 'burn');
    // Super armor: reduced damage and hit-stop only; no hurt, knockback, fall, push or status, and the move goes on.
    const armored = !defended && !h.isThrow && isArmored(t);
    // Juggle (H3): an undefended, unarmored hit on an airborne body counts toward its juggle; past the cap it deals half
    // damage and no longer lifts
    const airHit = !defended && !armored && (t.y > 0 || t.state === 'fall');
    const capped = airHit && t.juggle >= (t.def.stats.juggleMax ?? JUGGLE_MAX);
    const full = baseDamage + (shatter ? FREEZE_SHATTER_BONUS : 0) + (ignited ? h.ignite! : 0);
    const attacker = w.fighters[attackerId];
    // campaign difficulty: enemies and hazards hit the players' side softer on the lower levels
    const eased = w.campaign && t.team === PLAYER_TEAM && (h.sourceKind === 'hazard' || attacker && attacker.team !== PLAYER_TEAM) ? w.campaign.enemyDamage ?? 1 : 1;
    const damage = absorbWithShield(t, Math.round(eased * (defended ? Math.round(baseDamage * DEFEND_DAMAGE_MULT)
      : armored ? Math.round(full * ARMOR_DAMAGE_MULT) : capped ? Math.round(full * JUGGLE_CAPPED_DAMAGE) : full)));
    if (damage > 0 && attacker && attacker.team !== t.team && !clone) {
      t.stats.lastHitBy = attackerId;
      attacker.stats.damageDealt += Math.min(damage, Math.max(0, t.hp));
    }
    t.hp -= damage;
    if (w.rules.practice && !clone && t.summonedBy === null) t.hp = Math.max(1, t.hp);
    // a melee swing with a held weapon wears it (blocked hits too)
    if (h.sourceKind === 'fighter' && attacker?.moveId?.startsWith('item:')) {
      const wpn = heldItem(w, attacker);
      if (wpn && ITEM_SPECS[wpn.kind].use === 'weapon') wearItem(w, wpn, 1);
    }
    const knockdown = !defended && !armored && (shatter || t.fall + fall >= FALL_KNOCKDOWN || t.y > 0);
    w.events.push({
      type: 'hit', attacker: attackerId, target: t.id, damage, defended,
      x: h.x, y: h.y, z: h.z, element: h.element, knockdown, source: h.sourceName,
      ...(isLaunch(rawKbx, kby) && !defended ? { launch: true } : {}),
    });
    if (shatter) w.events.push({ type: 'shatter', id: t.id, x: h.x, y: h.y, z: h.z });
    if (ignited) w.events.push({ type: 'ignite', id: t.id, x: h.x, y: h.y, z: h.z });
    if (armored) w.events.push({ type: 'armor', id: t.id });
    const stop = defended ? HITSTOP_DEFENDED : knockdown ? HITSTOP_KNOCKDOWN : HITSTOP_NORMAL;
    t.hitstop = Math.max(t.hitstop, stop);
    if (h.sourceKind === 'fighter' && source) source.hitstop = Math.max(source.hitstop, stop);

    if (h.push > 0 && !armored) t.shove = Math.sign(h.pushDir || 1) * h.push * (defended ? DEFEND_KNOCKBACK_MULT : 1);
    if (armored) {
      // the hit is absorbed: state, velocity, fall and the current move are untouched
    } else if (defended) {
      t.x += kbx * DEFEND_KNOCKBACK_MULT; // instant shove; defenders have no hitstun or slide
    } else {
      // only a knockdown knocks the held item loose; a flinch keeps it in hand
      t.fall += fall;
      t.moveId = null; t.chainQueued = false; t.chainBranch = null;
      t.vx = kbx;
      t.vz = 0;
      if (knockdown) {
        knockLoose(w, t, kbx === 0 ? -t.facing : kbx);
        t.fall = 0;
        if (!capped) t.vy = juggleLaunch(launchBase(rawKbx, kby, t.def.stats.weight, !!h.isThrow), t.juggle);
        setState(t, 'fall');
        if (h.shock && !clone) t.landingShock = { ...h.shock, knockback: [h.shock.knockback[0], h.shock.knockback[1]], by: attackerId, landed: false };
      } else {
        t.stun = hitstun;
        setState(t, 'hurt');
      }
      t.stateTick = 0;
      if (airHit) t.juggle++;
      if (marked) { // the pop's silence lands with the hit
        applyStatus(t, { kind: 'silence', ticks: MARK_SILENCE_TICKS });
        w.events.push({ type: 'status', id: t.id, kind: 'silence' });
      }
      if (h.mark && !clone) {
        applyStatus(t, { kind: 'mark', ticks: h.mark, amount: attackerId });
        w.events.push({ type: 'status', id: t.id, kind: 'mark' });
      }
      // statuses tick on world.fighters only: a clone shrugs them off; freeze never stacks with a knockdown
      if (h.status && !clone && !(knockdown && h.status.kind === 'freeze')) {
        applyStatus(t, h.status);
        w.events.push({ type: 'status', id: t.id, kind: h.status.kind });
        if (h.status.kind === 'freeze') { t.vx = 0; t.stun = 1; } // held in place, thaws straight back to idle
        if (h.status.kind === 'stun' || h.status.kind === 'freeze') enterStun(w, t);
      }
    }

    if (keeper && t.def.mimic && h.copy && t.hp > 0) {
      keeper.sample = h.copy; t.sample = h.copy;
      w.events.push({ type: 'sample', id: keeper.id, name: sampleName(h.copy), caught: false });
    }
    if (clone) {
      if (t.hp <= 0) t.state = 'ko'; // destroyed: removed after this loop, no stock or KO credit
      continue;
    }

    if (t.hp <= 0) {
      dropItem(w, t);
      t.state = 'ko'; t.stateTick = 0; t.moveId = null; t.shove = 0; t.landingShock = null; t.juggle = 0;
      t.vx = 0; t.vy = 0; t.vz = 0; t.y = 0;
      w.events.push({ type: 'ko', id: t.id });
      onKo(w, t);
    }
  }
  for (const [v, h] of clones) {
    if (v.hp <= 0) removeClone(w, h);
    else storeClone(h, v);
  }
}

/** Resolve a parried hit: stun the fighter or clone that struck, destroy a travelling projectile, report the parry. */
function parry(w: World, h: Hit): void {
  const a = h.source;
  if (h.sourceKind === 'fighter' && a && a.state !== 'ko') {
    if (isClone(a)) { // statuses do not tick on clones: hold it in hurt for the stun instead
      if (a.y > 0 || a.vy > 0) { a.moveId = null; a.chainQueued = false; a.chainBranch = null; a.chargeTicks = 0; setState(a, 'fall'); a.vx = 0; a.vz = 0; }
      else {
        a.moveId = null; a.chainQueued = false; a.chainBranch = null; a.chargeTicks = 0; a.vx = 0; a.vz = 0;
        setState(a, 'hurt'); a.stateTick = 0; a.stun = PARRY_STUN_TICKS;
      }
    } else {
      applyStatus(a, { kind: 'stun', ticks: PARRY_STUN_TICKS });
      w.events.push({ type: 'status', id: a.id, kind: 'stun' });
      enterStun(w, a);
    }
  }
  if (h.sourceKind === 'projectile') {
    w.projectiles = w.projectiles.filter((p) => p.id !== h.sourceId || p.def.stationary === true); // areas only miss this hit
  }
  w.events.push({ type: 'parry', id: h.target.id, x: h.x, y: h.y, z: h.z });
}

const sampleName = (s: Sample): string => (s.kind === 'projectile' ? s.key : s.name);
