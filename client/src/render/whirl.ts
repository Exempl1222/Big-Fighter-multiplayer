// Fighters caught in a pulling whirlwind (Tornado) are all dragged onto its exact centre by the sim, so a group is one pile.
// Here each is drawn on their own turn round the funnel instead. Looks only: hits still use the real positions. Pure.
import { Z_HIT_RANGE, type Fighter, type World } from '@bf/shared';

/** Projectiles (by defKey) that carry fighters round. */
export const WHIRLS: ReadonlySet<string> = new Set(['tornado']);
const RADIUS = 38, LIFT = 26, TURN = 0.17; // game px, game px, radians a tick
/** Turn between one fighter id and the next: the golden angle keeps any group apart without knowing who else is in it. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** Share of the gap to the wanted pull closed per tick, so nobody jumps on or off the ring. */
const EASE = 0.16;

export interface WhirlOffset { dx: number; dy: number; /** on the near side: drawn over the wind instead of in it */ near: boolean }
export const NO_WHIRL: WhirlOffset = { dx: 0, dy: 0, near: false };

/** How firmly a whirlwind holds `f`: 0 outside, rising to 1 at its middle; it lets go over the wind's last ticks. */
export function whirlHold(w: Pick<World, 'projectiles'>, f: Fighter): number {
  if (f.state !== 'hurt' && f.state !== 'fall') return 0;
  let hold = 0;
  for (const p of w.projectiles) {
    if (!WHIRLS.has(p.defKey) || !p.armed || p.team === f.team || Math.abs(p.z - f.z) > (p.def.zRange ?? Z_HIT_RANGE)) continue;
    if (f.y > p.y + p.def.h) continue;
    hold = Math.max(hold, Math.min(1 - Math.abs(p.x - f.x) / p.def.w, (p.def.ttl - p.age) / 14));
  }
  return Math.max(0, hold);
}

/** Where on the ring fighter `id` is drawn at `tick`, for a hold of 0..1. */
export function whirlOffset(id: number, tick: number, hold: number): WhirlOffset {
  if (hold < 0.01) return NO_WHIRL;
  const a = tick * TURN + id * GOLDEN;
  return { dx: Math.cos(a) * RADIUS * hold, dy: ((id * 0.618) % 1) * LIFT * hold, near: Math.sin(a) > 0 };
}

/** Eased hold per fighter id, stepped by sim ticks. */
export class Whirl {
  private readonly holds = new Map<number, number>();
  private tick = -1;

  update(w: World): void {
    const steps = this.tick < 0 ? 1 : Math.min(Math.max(w.tick - this.tick, 0), 10);
    this.tick = w.tick;
    if (steps === 0) return;
    const k = 1 - (1 - EASE) ** steps;
    for (const f of w.fighters) {
      const from = this.holds.get(f.id) ?? 0;
      this.holds.set(f.id, from + (whirlHold(w, f) - from) * k);
    }
  }

  offset(id: number): WhirlOffset { return whirlOffset(id, this.tick, this.holds.get(id) ?? 0); }
}
