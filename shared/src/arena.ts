import { MP_MAX } from './constants';
import { dropItem } from './items';
import { resetPhase } from './bosses';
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
  const c = w.campaign;
  if (c && t.ai === null && t.summonedBy === null && !(c.botSeats ?? []).includes(t.id)) {
    // campaign players share one pool of lives: a KO spends one from the pool while any are left (bot friends use their
    // own stocks, below)
    t.stats.falls++;
    if (c.lives > 0) { c.lives--; t.respawnAt = w.tick + RESPAWN_DELAY_TICKS; }
    else { t.stocks = 0; t.respawnAt = -1; t.outAt = w.tick; }
    return;
  }
  t.stocks = Math.max(0, t.stocks - 1);
  t.stats.falls++;
  const by = t.stats.lastHitBy === null ? undefined : w.fighters[t.stats.lastHitBy];
  if (by && by.team !== t.team) by.stats.kos++;
  t.respawnAt = t.stocks > 0 ? w.tick + RESPAWN_DELAY_TICKS : -1;
  if (t.stocks === 0) t.outAt = w.tick;
}

/** One team's line in the final table. In free-for-all every fighter is its own team. */
export interface Standing {
  team: number;
  /** fighter ids (= seats) on this team, ascending */ seats: number[];
  /** 1 = best; equal teams share a place (1, 1, 3) */ place: number;
  /** stocks left across the team (a KO'd fighter awaiting respawn still counts its remaining stocks) */ stocks: number;
  /** sum over members of max(0, hp) / max hp (KO'd members count 0) */ hpFrac: number;
  /** tick the team's last member went out, or -1 if it is still in */ outAt: number;
}

export interface MatchResult {
  /** world tick after the final step */ endTick: number;
  reason: 'last-team' | 'time' | 'draw';
  /** null on a draw (nobody left, or first place shared at time-out) */ winnerTeam: number | null;
  standings: Standing[];
  /** per fighter, by id */ fighters: FighterLine[];
}

export interface FighterLine { id: number; team: number; defId: string; kos: number; falls: number; damageDealt: number; stocks: number }

/**
 * Current standings. Teams still in rank above eliminated ones; teams still in rank by stocks, then hpFrac (decision A4);
 * eliminated teams rank by how late they went out. Exact ties share a place. Order within a shared place: team number.
 */
export function standings(w: World): Standing[] {
  const byTeam = new Map<number, Fighter[]>();
  for (const f of w.fighters) {
    if (f.summonedBy !== null) continue; // summoned helpers never count
    const list = byTeam.get(f.team);
    if (list) list.push(f); else byTeam.set(f.team, [f]);
  }
  const rows: Standing[] = [...byTeam.entries()].map(([team, fs]) => {
    let stocks = 0, hpFrac = 0, outAt = -1;
    const allOut = fs.every(isOut);
    for (const f of fs) {
      stocks += f.stocks;
      hpFrac += f.state === 'ko' ? 0 : Math.max(0, f.hp) / f.def.stats.hp;
      if (allOut) outAt = Math.max(outAt, f.outAt);
    }
    return { team, seats: fs.map((f) => f.id), place: 0, stocks, hpFrac, outAt };
  });
  // a > 0: a ranks below b
  const cmp = (a: Standing, b: Standing): number => {
    const aIn = a.outAt < 0, bIn = b.outAt < 0;
    if (aIn !== bIn) return aIn ? -1 : 1;
    if (aIn) return (b.stocks - a.stocks) || (b.hpFrac - a.hpFrac);
    return b.outAt - a.outAt;
  };
  rows.sort((a, b) => cmp(a, b) || a.team - b.team);
  rows.forEach((r, i) => { r.place = i > 0 && cmp(rows[i - 1]!, r) === 0 ? rows[i - 1]!.place : i + 1; });
  return rows;
}

function finish(w: World, reason: MatchResult['reason']): void {
  const table = standings(w);
  const sole = table.length > 0 && table.filter((r) => r.place === 1).length === 1;
  const winnerTeam = reason !== 'draw' && sole ? table[0]!.team : null;
  const fighters = w.fighters.filter((f) => f.summonedBy === null).map((f) => ({
    id: f.id, team: f.team, defId: f.def.id, kos: f.stats.kos, falls: f.stats.falls, damageDealt: f.stats.damageDealt, stocks: f.stocks,
  }));
  w.result = { endTick: w.tick + 1, reason, winnerTeam, standings: table, fighters };
  w.events.push(winnerTeam === null ? { type: 'draw' } : { type: 'win', team: winnerTeam });
  w.over = true;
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

/** A summoned helper's time is up: it leaves the field (out for good, no KO credit, no ko event). */
function vanish(w: World, f: Fighter): void {
  dropItem(w, f);
  f.state = 'ko'; f.stateTick = 0; f.moveId = null; f.hp = 0; f.stocks = 0; f.respawnAt = -1; f.outAt = w.tick;
  f.vx = 0; f.vy = 0; f.vz = 0; f.y = 0; f.shove = 0; f.juggle = 0;
  w.events.push({ type: 'vanish', id: f.id });
}

function respawn(w: World, f: Fighter): void {
  const s = w.stage.spawns[safestSpawn(w, f)]!;
  f.x = s.x; f.z = s.z; f.y = RESPAWN_DROP_Y;
  f.vx = 0; f.vy = 0; f.vz = 0;
  f.facing = s.x < w.stage.width / 2 ? 1 : -1;
  f.hp = f.def.stats.hp; f.mp = MP_MAX;
  f.fall = 0; f.stun = 0; f.hitstop = 0; f.chargeTicks = 0;
  f.moveId = null; f.frameIndex = 0; f.frameTick = 0; f.chainQueued = false; f.chainBranch = null; f.juggle = 0;
  f.hitTargets = []; f.heldItemId = null; f.statuses = [];
  f.heldBy = null; f.grabbedId = null; f.shove = 0; // holds were already broken by the KO (updateHolds); be explicit
  // drops in as an ordinary jump that has already spent its air attack, so it cannot attack on the way down
  f.state = 'jump'; f.stateTick = 0; f.airAttackUsed = true; f.airJumpsLeft = 0; f.landingShock = null;
  f.respawnAt = -1; f.respawnInvuln = RESPAWN_INVULN_TICKS; f.stats.lastHitBy = null;
  resetPhase(w, f);
}

/**
 * Per tick, after statuses: count down respawn invulnerability (starting any move ends it at once, so a respawned fighter
 * cannot attack while it cannot be hit), respawn fighters whose time has come, and end the match
 * when a KO this tick leaves at most one team with fighters still in it, or when this step reaches the time limit.
 * A match with a single team never ends by KO (practice). The result is written once.
 */
export function updateArena(w: World): void {
  for (const f of w.fighters) {
    if (f.respawnInvuln > 0) f.respawnInvuln = f.state === 'move' ? 0 : f.respawnInvuln - 1;
    if (f.state === 'ko' && f.respawnAt >= 0 && w.tick >= f.respawnAt) respawn(w, f);
    if (f.expiresAt >= 0 && w.tick >= f.expiresAt && f.state !== 'ko') vanish(w, f);
  }
  if (w.over || w.campaign) return; // the campaign director decides how a campaign stage ends
  if (w.events.some((e) => e.type === 'ko')) {
    const counted = w.fighters.filter((f) => f.summonedBy === null);
    const teams = new Set(counted.map((f) => f.team));
    const alive = new Set(counted.filter((f) => !isOut(f)).map((f) => f.team));
    if (alive.size === 0) { finish(w, 'draw'); return; }
    if (alive.size === 1 && teams.size > 1) { finish(w, 'last-team'); return; }
  }
  const limit = w.rules.timeLimitTicks;
  if (limit > 0 && w.tick + 1 >= limit) {
    w.events.push({ type: 'timeUp' });
    finish(w, 'time');
  }
}
