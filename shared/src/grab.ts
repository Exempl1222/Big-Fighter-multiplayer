import { HOLD_DIST, HOLD_MAX_TICKS } from './constants';
import { applyFrame, currentFrame, isInvulnerable, setState, startMove } from './fighter';
import { dropItem } from './items';
import { overlaps } from './math';
import type { Fighter, StateId, World } from './world';

/** States a grab can catch: grounded and not already down, held or getting up. */
const GRABBABLE: ReadonlySet<StateId> = new Set<StateId>(['idle', 'walk', 'run', 'defend', 'move', 'hurt']);

/** Same box test as hitboxes: `box` is forward-relative from the grabber's feet. */
function inBox(a: Fighter, box: { x: number; y: number; w: number; h: number }, t: Fighter, zRange: number): boolean {
  const x0 = a.facing === 1 ? a.x + box.x : a.x - box.x - box.w;
  const hurt = t.def.stats.hurtbox;
  return overlaps(x0, x0 + box.w, t.x - hurt.w / 2, t.x + hurt.w / 2)
    && overlaps(a.y + box.y, a.y + box.y + box.h, t.y, t.y + hurt.h)
    && Math.abs(a.z - t.z) <= zRange;
}

/** Let go of `t` (if held) and clear its holder's link. A held fighter dropped in the air falls. */
export function breakHold(w: World, t: Fighter): void {
  if (t.heldBy === null) return;
  const holder = w.fighters[t.heldBy];
  if (holder && holder.grabbedId === t.id) holder.grabbedId = null;
  t.heldBy = null;
  if (t.state === 'held') setState(t, t.y > 0 ? 'fall' : 'idle');
}

/**
 * Grabbers (ascending id) on a `grab` frame catch the nearest grabbable enemy in the box (|dx|, then id).
 * The grab is not a hit: defending does not stop it. The grabber then starts the grab's throw move.
 */
export function resolveGrabs(w: World, zRange: number): void {
  for (const a of w.fighters) {
    if (a.state !== 'move' || a.grabbedId !== null || a.hitstop > 0) continue;
    const g = currentFrame(a)?.grab;
    if (!g) continue;
    let best: Fighter | null = null;
    for (const t of w.fighters) {
      if (t.team === a.team || !GRABBABLE.has(t.state) || t.y > 0 || isInvulnerable(t)) continue;
      if (!inBox(a, g, t, zRange)) continue;
      if (!best || Math.abs(t.x - a.x) < Math.abs(best.x - a.x)) best = t;
    }
    if (!best) continue;
    const t = best;
    dropItem(w, t);
    t.moveId = null; t.chainQueued = false; t.chainBranch = null; t.chargeTicks = 0; t.stun = 0;
    t.vx = 0; t.vy = 0; t.vz = 0; t.shove = 0;
    setState(t, 'held');
    t.heldBy = a.id;
    a.grabbedId = t.id;
    w.events.push({ type: 'grab', attacker: a.id, target: t.id });
    startMove(a, g.move);
    applyFrame(w, a);
  }
  updateHolds(w);
}

/**
 * Keep every held fighter pinned in front of its holder, facing it. A hold ends when the holder is no longer in a move
 * (hit, KO'd, move over), when the target left `held` (e.g. stunned by an area status), or after HOLD_MAX_TICKS.
 */
export function updateHolds(w: World): void {
  for (const a of w.fighters) {
    if (a.grabbedId === null) continue;
    const t = w.fighters[a.grabbedId];
    if (!t || t.heldBy !== a.id) a.grabbedId = null;
  }
  for (const t of w.fighters) {
    if (t.heldBy === null) continue;
    const h = w.fighters[t.heldBy];
    if (!h || h.grabbedId !== t.id || h.state !== 'move' || t.state !== 'held' || t.stateTick >= HOLD_MAX_TICKS) {
      breakHold(w, t);
      continue;
    }
    t.x = h.x + h.facing * HOLD_DIST; t.y = h.y; t.z = h.z;
    t.facing = h.facing === 1 ? -1 : 1;
    t.vx = 0; t.vy = 0; t.vz = 0;
  }
}
