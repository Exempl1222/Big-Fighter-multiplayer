import type { SimEvent } from '@bf/shared';

export interface Offset { dx: number; dy: number; dz: number }

const DECAY = 0.75;
const SNAP_BELOW = 0.5;
const TELEPORT_PX = 120;
const FORGET_TICKS = 60;

/**
 * Hides rollback corrections: after a resim moves a fighter from `before` to `after`,
 * the renderer draws at sim position + offset and the offset decays each rendered frame.
 */
export class Smoother {
  private offsets = new Map<string, Offset>();

  correct(id: string, before: { x: number; y: number; z: number }, after: { x: number; y: number; z: number }): void {
    const ddx = before.x - after.x, ddy = before.y - after.y, ddz = before.z - after.z;
    if (Math.abs(ddx) > TELEPORT_PX || Math.abs(ddy) > TELEPORT_PX || Math.abs(ddz) > TELEPORT_PX) {
      this.offsets.delete(id);
      return;
    }
    const o = this.offsets.get(id);
    if (o) { o.dx += ddx; o.dy += ddy; o.dz += ddz; }
    else this.offsets.set(id, { dx: ddx, dy: ddy, dz: ddz });
  }

  offset(id: string): Offset {
    const o = this.offsets.get(id);
    return o ? { ...o } : { dx: 0, dy: 0, dz: 0 };
  }

  /** Call once per rendered frame. */
  tick(): void {
    for (const [id, o] of this.offsets) {
      o.dx *= DECAY; o.dy *= DECAY; o.dz *= DECAY;
      if (Math.abs(o.dx) < SNAP_BELOW && Math.abs(o.dy) < SNAP_BELOW && Math.abs(o.dz) < SNAP_BELOW) this.offsets.delete(id);
    }
  }
}

/**
 * Accepts each (tick, type, ids) event once so a rollback resim cannot replay cosmetic fx.
 * Expects to be fed each tick's events as they are produced (RollbackClient exposes
 * `world.events` only for the latest simulated tick, and it is empty right after adopting
 * a snapshot at the present tick). Positions and damage are not part of the key: a resim
 * may shift them and it is still the same event.
 */
export class EventDedupe {
  private seen = new Map<string, number>();
  private newest = -Infinity;

  accept(tick: number, e: SimEvent): boolean {
    if (tick > this.newest) {
      this.newest = tick;
      for (const [k, t] of this.seen) if (t < tick - FORGET_TICKS) this.seen.delete(k);
    }
    const key = `${tick}:${keyOf(e)}`;
    if (this.seen.has(key)) return false;
    this.seen.set(key, tick);
    return true;
  }
}

function keyOf(e: SimEvent): string {
  switch (e.type) {
    case 'hit': return `hit:${e.attacker}:${e.target}`;
    case 'status': return `status:${e.id}:${e.kind}`;
    case 'teleport': return `teleport:${e.id}`;
    case 'counter': return `counter:${e.id}`;
    case 'ko': return `ko:${e.id}`;
    case 'draw': return 'draw';
    case 'win': return `win:${e.team}`;
  }
}
