import type { StatusApply } from './schema';
import { dist } from './math';
import { nearestEnemy, spawnProjectiles } from './projectiles';
import { deployTurret, overclockTurret, recallTurret, spawnAfterimage, spawnClone } from './helpers';
import { applyStatus } from './status';
import type { Fighter, World } from './world';
import { currentFrame, enterStun, isInvulnerable } from './fighter';

const BEHIND_TARGET_DIST = 40;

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

/**
 * Effects of the current frame that fire once on frame entry: projectile spawn, teleport, self/ally statuses.
 * (Counters are resolved in combat.ts; velocities are handled by applyFrame.)
 */
export function applyFrameEffects(w: World, f: Fighter): void {
  const frame = currentFrame(f);
  if (!frame) return;
  if (frame.spawn) spawnProjectiles(w, f, frame.spawn);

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
    else if (tp.to === 'behindTarget') {
      const e = nearestEnemy(w, f);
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
