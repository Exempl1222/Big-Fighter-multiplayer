import { MP_MAX } from './constants';
import type { Fighter, World } from './world';

/** Ticks from a KO to the respawn (3 s). */
export const RESPAWN_DELAY_TICKS = 90;
/** Ticks a respawned fighter cannot be hit (2 s). */
export const RESPAWN_INVULN_TICKS = 60;
/** Height a respawned fighter drops in from. */
export const RESPAWN_DROP_Y = 240;

/** KO'd with no respawn pending: this fighter is done for the match. */
export const isOut = (f: Fighter): boolean => f.state === 'ko' && f.respawnAt < 0;

/** Called by combat the moment `t` is KO'd (state already 'ko'): spend a stock, credit the KO, schedule a respawn. */
export function onKo(w: World, t: Fighter): void {
  t.stocks = Math.max(0, t.stocks - 1);
  t.stats.falls++;
  const by = t.stats.lastHitBy === null ? undefined : w.fighters[t.stats.lastHitBy];
  if (by && by.team !== t.team) by.stats.kos++;
  t.respawnAt = t.stocks > 0 ? w.tick + RESPAWN_DELAY_TICKS : -1;
}

/**
 * Spawn index whose nearest living enemy is farthest away (squared distance on x and z, so no sqrt rounding);
 * ties and "no living enemies" go to the lowest index.
 */
export function safestSpawn(w: World, f: Fighter): number {
  let best = 0, bestScore = -1;
  w.stage.spawns.forEach((s, i) => {
    let score = Infinity;
    for (const o of w.fighters) {
      if (o === f || o.team === f.team || o.state === 'ko') continue;
      const dx = o.x - s.x, dz = o.z - s.z;
      score = Math.min(score, dx * dx + dz * dz);
    }
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return best;
}

function respawn(w: World, f: Fighter): void {
  const s = w.stage.spawns[safestSpawn(w, f)]!;
  f.x = s.x; f.z = s.z; f.y = RESPAWN_DROP_Y;
  f.vx = 0; f.vy = 0; f.vz = 0;
  f.facing = s.x < w.stage.width / 2 ? 1 : -1;
  f.hp = f.def.stats.hp; f.mp = MP_MAX;
  f.fall = 0; f.stun = 0; f.hitstop = 0; f.chargeTicks = 0;
  f.moveId = null; f.frameIndex = 0; f.frameTick = 0; f.chainQueued = false;
  f.hitTargets = []; f.heldItemId = null; f.statuses = [];
  // drops in as an ordinary jump that has already spent its air attack, so it cannot attack on the way down
  f.state = 'jump'; f.stateTick = 0; f.airAttackUsed = true;
  f.respawnAt = -1; f.respawnInvuln = RESPAWN_INVULN_TICKS; f.stats.lastHitBy = null;
}

/**
 * Per tick, after statuses: count down respawn invulnerability, respawn fighters whose time has come, and end the match
 * when a KO this tick leaves at most one team with fighters still in it.
 */
export function updateArena(w: World): void {
  for (const f of w.fighters) {
    if (f.respawnInvuln > 0) f.respawnInvuln--;
    if (f.state === 'ko' && f.respawnAt >= 0 && w.tick >= f.respawnAt) respawn(w, f);
  }
  if (w.over || !w.events.some((e) => e.type === 'ko')) return;
  const teams = new Set(w.fighters.map((f) => f.team));
  const alive = new Set(w.fighters.filter((f) => !isOut(f)).map((f) => f.team));
  if (alive.size === 0) { w.events.push({ type: 'draw' }); w.over = true; }
  else if (alive.size === 1 && teams.size > 1) { w.events.push({ type: 'win', team: [...alive][0]! }); w.over = true; }
}
