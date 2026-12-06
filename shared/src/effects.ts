import type { StatusApply } from './schema';
import { dist } from './math';
import { nearestEnemy, spawnProjectiles } from './projectiles';
import { cloneBodyId, deployTurret, overclockTurret, recallTurret, removeClone, spawnAfterimage, spawnClone } from './helpers';
import { applyStatus } from './status';
import type { Fighter, World } from './world';
import { chargedHitbox, currentFrame, enterStun, isInvulnerable } from './fighter';
import { moveOf } from './moves';
import { summonAllies } from './bosses';

const BEHIND_TARGET_DIST = 40;
const EMP_STUN_TICKS = 20;

/** The enemy farthest from `f` (x/z distance; ties go to the lower id), or null. */
function farthestEnemy(w: World, f: Fighter): Fighter | null {
  let best: Fighter | null = null, bd = -1;
  for (const t of w.fighters) {
    if (t.team === f.team || t.state === 'ko') continue;
    const d = dist(t.x - f.x, t.z - f.z);
    if (d > bd) { bd = d; best = t; }
  }
  return best;
}

function giveStatus(w: World, target: Fighter, s: StatusApply): void {
  applyStatus(target, s);
  w.events.push({ type: 'status', id: target.id, kind: s.kind });
}

/** Nearest living teammate (not `f`) within `range` on the x/z plane; lowest id on ties. */
function nearestAlly(w: World, f: Fighter, range: number): Fighter | null {
  let best: Fighter | null = null, bestD = Infinity;
  for (const o of w.fighters) {
    if (o === f || o.team !== f.team || o.state === 'ko') continue;
    const d = dist(o.x - f.x, o.z - f.z);
    if (d <= range && d < bestD) { best = o; bestD = d; }
  }
  return best;
}

/** Where a body the fighter hit (fighter or clone, by hit-memory id) stands now, or null when it is gone. */
function bodyX(w: World, id: number): number | null {
  if (id >= 0) return w.fighters[id]?.x ?? null;
  const c = w.helpers.find((h) => h.kind === 'clone' && cloneBodyId(h.id) === id);
  return c && c.kind === 'clone' ? c.body.x : null;
}

/** Iaido: forward by the width of the move's charge-scaled cut, then on past anyone the cut hit (BEHIND_TARGET_DIST beyond). */
function cutThrough(w: World, f: Fighter): void {
  const hb = f.moveId === null ? undefined : moveOf(f, f.moveId)?.frames.find((fr) => fr.hitbox?.chargeScale)?.hitbox;
  if (!hb) return;
  f.x += f.facing * chargedHitbox(f, hb).w;
  for (const { id } of f.hitTargets) {
    const x = bodyX(w, id);
    if (x !== null && (x - f.x) * f.facing > -BEHIND_TARGET_DIST) f.x = x + f.facing * BEHIND_TARGET_DIST;
  }
}

/**
 * Machine-vs-machine burst: every enemy projectile (armed or not) and enemy helper (turret, afterimage, clone) within
 * `range` (x/z distance) is removed, and enemy fighters there are stunned. No silence. One `emp` event.
 */
function empBurst(w: World, f: Fighter, range: number): void {
  w.projectiles = w.projectiles.filter((p) => p.team === f.team || dist(p.x - f.x, p.z - f.z) > range);
  for (const h of [...w.helpers]) {
    if (h.team === f.team) continue;
    if (h.kind === 'clone') {
      if (dist(h.body.x - f.x, h.body.z - f.z) <= range) removeClone(w, h);
    } else if (h.kind === 'turret') {
      if (dist(h.x - f.x, h.z - f.z) <= range) w.helpers = w.helpers.filter((x) => x !== h);
    } else {
      const e = h.tape[Math.min(h.age, h.tape.length) - 1];
      if (e && dist(e.x - f.x, e.z - f.z) <= range) w.helpers = w.helpers.filter((x) => x !== h);
    }
  }
  for (const t of w.fighters) {
    if (t.team === f.team || t.state === 'ko' || isInvulnerable(t) || dist(t.x - f.x, t.z - f.z) > range) continue;
    giveStatus(w, t, { kind: 'stun', ticks: EMP_STUN_TICKS });
    enterStun(w, t);
  }
  w.events.push({ type: 'emp', id: f.id, x: f.x, z: f.z, range });
}

/**
 * Effects of the current frame that fire once on frame entry: projectile spawn, teleport, self/ally statuses.
 * (Counters are resolved in combat.ts; velocities are handled by applyFrame.)
 */
export function applyFrameEffects(w: World, f: Fighter): void {
  const frame = currentFrame(f);
  if (!frame) return;
  if (frame.spawn) {
    // a basic (no MP cost) with a cancel window links its shots to this move instance: their hits open the cancel (combat.ts)
    const move = f.moveId === null ? undefined : moveOf(f, f.moveId);
    const link = move?.cancel && !(move.mpCost ?? 0) ? f.moveSeq : -1;
    spawnProjectiles(w, f, frame.spawn, f, link);
  }

  const hp = frame.helper;
  if (hp) {
    if ('kind' in hp) {
      if (hp.kind === 'turret') deployTurret(w, f);
      else if (hp.kind === 'clone') { if (f.id >= 0) spawnClone(w, f); } // a clone cannot clone itself
      else spawnAfterimage(w, f);
    }
    else if (hp.command === 'overclock') overclockTurret(w, f);
    else recallTurret(w, f, frame.refundMp ?? 0);
  }

  // Summon (Royal Decree): AI allies join the caster's team. Clone bodies (negative ids) never summon.
  if (frame.summon && f.id >= 0) summonAllies(w, f, frame.summon);

  // Playback: fire the copied projectile (from the character it was copied from), or the own fallback when nothing is
  // stored. A copied strike is not fired here: combat turns it into this frame's hitbox.
  const pb = frame.playback;
  if (pb) {
    const s = f.sample;
    const from = s?.kind === 'projectile' ? w.fighters[s.from] : undefined;
    if (s?.kind === 'projectile' && from) spawnProjectiles(w, f, { projectile: s.key }, from);
    else if (s?.kind !== 'hit') spawnProjectiles(w, f, { projectile: pb.fallback });
  }

  // Rewind: back to where the fighter stood `ticksAgo` ticks ago, regaining part of the HP lost since.
  const rw = frame.rewind;
  if (rw && f.history.length > 0) {
    const e = f.history[Math.max(0, f.history.length - 1 - rw.ticksAgo)]!;
    const fromX = f.x, fromZ = f.z;
    f.x = e.x; f.z = e.z;
    if (e.hp > f.hp) f.hp += Math.round((e.hp - f.hp) * rw.heal);
    w.events.push({ type: 'teleport', id: f.id, fromX, fromZ });
  }

  const tp = frame.teleport;
  if (tp) {
    const fromX = f.x, fromZ = f.z;
    let moved = false;
    if (tp.to === 'forward') { f.x += f.facing * (tp.dist ?? 0); moved = true; }
    else if (tp.to === 'cut') { cutThrough(w, f); moved = true; }
    else if (tp.to === 'behindTarget' || tp.to === 'behindFarthest') {
      const e = tp.to === 'behindTarget' ? nearestEnemy(w, f) : farthestEnemy(w, f);
      if (e) { f.x = e.x - BEHIND_TARGET_DIST * e.facing; f.z = e.z; f.facing = e.facing; moved = true; }
    } else {
      const h = f.history;
      const entry = h[Math.max(0, h.length - 1 - (tp.ticksAgo ?? 0))];
      if (entry) { f.x = entry.x; f.z = entry.z; moved = true; }
    }
    if (moved) {
      f.x = Math.min(Math.max(f.x, 0), w.stage.width);
      f.z = Math.min(Math.max(f.z, 0), w.stage.depth);
      w.events.push({ type: 'teleport', id: f.id, fromX, fromZ });
    }
  }

  // Self cost (Pyra's Detonation): never kills, ignores defend and shield.
  if (frame.selfDamage) f.hp = Math.min(f.hp, Math.max(1, f.hp - frame.selfDamage));

  const emp = frame.emp;
  if (emp) empBurst(w, f, emp.range);

  if (frame.selfStatus) giveStatus(w, f, frame.selfStatus);
  if (frame.allyStatus) giveStatus(w, nearestAlly(w, f, frame.allyStatus.range) ?? f, frame.allyStatus.status);

  const area = frame.areaStatus;
  if (area) { // every living, hittable enemy in range (ascending id); defending does not help
    for (const t of w.fighters) {
      if (t.team === f.team || t.state === 'ko' || isInvulnerable(t) || dist(t.x - f.x, t.z - f.z) > area.range) continue;
      giveStatus(w, t, area.status);
      if (area.status.kind === 'stun' || area.status.kind === 'freeze') enterStun(w, t);
    }
  }
}
