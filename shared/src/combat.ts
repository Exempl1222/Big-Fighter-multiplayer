import { DEFEND_DAMAGE_MULT, DEFEND_KNOCKBACK_MULT, FALL_KNOCKDOWN, Z_HIT_RANGE } from './constants';
import { currentFrame, isInvulnerable, setState } from './fighter';
import type { Hitbox } from './schema';
import type { Fighter, World } from './world';

interface Hit { attacker: Fighter; target: Fighter; hb: Hitbox; defended: boolean }

/** Strict overlap: boxes that merely touch do not hit. */
const overlaps = (aMin: number, aMax: number, bMin: number, bMax: number): boolean => aMin < bMax && bMin < aMax;

function hitboxHits(a: Fighter, hb: Hitbox, t: Fighter): boolean {
  const ax0 = a.facing === 1 ? a.x + hb.x : a.x - hb.x - hb.w;
  const hurt = t.def.stats.hurtbox;
  return overlaps(ax0, ax0 + hb.w, t.x - hurt.w / 2, t.x + hurt.w / 2)
    && overlaps(a.y + hb.y, a.y + hb.y + hb.h, t.y, t.y + hurt.h)
    && Math.abs(a.z - t.z) <= Z_HIT_RANGE;
}

/** Detect every hit first, then apply them in (attacker id, target id) order so fighter array order never matters. */
export function resolveHits(w: World): void {
  const hits: Hit[] = [];
  for (const a of w.fighters) {
    const hb = a.state === 'move' ? currentFrame(a)?.hitbox : undefined;
    if (!hb) continue;
    for (const t of w.fighters) {
      if (t === a || t.team === a.team || isInvulnerable(t) || a.hitTargets.includes(t.id)) continue;
      if (!hitboxHits(a, hb, t)) continue;
      // Snapshot defend state now so earlier hits this tick cannot change the outcome of later ones.
      const dir = Math.sign(a.x - t.x);
      hits.push({ attacker: a, target: t, hb, defended: t.state === 'defend' && (dir === 0 || t.facing === dir) });
    }
  }
  hits.sort((p, q) => p.attacker.id - q.attacker.id || p.target.id - q.target.id);

  let anyKo = false;
  for (const { attacker: a, target: t, hb, defended } of hits) {
    if (t.state === 'ko') continue; // already KO'd by an earlier hit this tick
    a.hitTargets.push(t.id);
    const kbx = (hb.knockback[0] * a.facing) / t.def.stats.weight;
    const damage = defended ? Math.round(hb.damage * DEFEND_DAMAGE_MULT) : hb.damage;
    t.hp -= damage;
    w.events.push({ type: 'hit', attacker: a.id, target: t.id, damage, defended });

    if (defended) {
      t.x += kbx * DEFEND_KNOCKBACK_MULT; // instant shove; defenders have no hitstun or slide
    } else {
      t.fall += hb.fall;
      t.moveId = null; t.chainQueued = false;
      t.vx = kbx;
      t.vz = 0;
      if (t.fall >= FALL_KNOCKDOWN || t.y > 0) {
        t.fall = 0;
        t.vy = Math.max(hb.knockback[1] / t.def.stats.weight, 4);
        setState(t, 'fall');
      } else {
        t.stun = hb.hitstun;
        setState(t, 'hurt');
      }
      t.stateTick = 0;
    }

    if (t.hp <= 0) {
      t.state = 'ko'; t.stateTick = 0; t.moveId = null;
      t.vx = 0; t.vy = 0; t.vz = 0; t.y = 0;
      w.events.push({ type: 'ko', id: t.id });
      anyKo = true;
    }
  }

  if (anyKo && !w.over) {
    const teams = new Set(w.fighters.map((f) => f.team));
    const alive = new Set(w.fighters.filter((f) => f.state !== 'ko').map((f) => f.team));
    if (alive.size === 0) { w.events.push({ type: 'draw' }); w.over = true; }
    else if (alive.size === 1 && teams.size > 1) { w.events.push({ type: 'win', team: [...alive][0]! }); w.over = true; }
  }
}
