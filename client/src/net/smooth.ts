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
 * Accepts each (tick, type, ids, ordinal) event once so a rollback resim cannot replay
 * cosmetic fx. Positions and damage are not part of the key: a resim may shift them and
 * it is still the same event. The ordinal counts earlier events in the same batch with the
 * same base key, because distinct same-tick hits (hitbox + projectile + afterimage) share
 * attacker and target; the sim emits events in deterministic order, so it is stable.
 *
 * The scene should use acceptTick with each tick's full event list. RollbackClient exposes
 * `world.events` only for the latest simulated tick, and they are empty right after adopting
 * a snapshot at the present tick, so the scene must feed events tick by tick as it steps.
 */
export class EventDedupe {
  private seen = new Map<string, number>();
  private newest = -Infinity;

  /** Returns the events of this tick not seen before. */
  acceptTick(tick: number, events: readonly SimEvent[]): SimEvent[] {
    if (tick > this.newest) {
      this.newest = tick;
      for (const [k, t] of this.seen) if (t < tick - FORGET_TICKS) this.seen.delete(k);
    }
    const counts = new Map<string, number>();
    const out: SimEvent[] = [];
    for (const e of events) {
      const base = keyOf(e);
      const n = counts.get(base) ?? 0;
      counts.set(base, n + 1);
      const key = `${tick}:${base}:${n}`;
      if (this.seen.has(key)) continue;
      this.seen.set(key, tick);
      out.push(e);
    }
    return out;
  }

  /** Single-event form (ordinal 0). Prefer acceptTick. */
  accept(tick: number, e: SimEvent): boolean {
    return this.acceptTick(tick, [e]).length === 1;
  }
}

function keyOf(e: SimEvent): string {
  switch (e.type) {
    case 'hit': return `hit:${e.attacker}:${e.target}`;
    case 'status': return `status:${e.id}:${e.kind}`;
    case 'shatter': return `shatter:${e.id}`;
    case 'teleport': return `teleport:${e.id}`;
    case 'counter': return `counter:${e.id}`;
    case 'grab': return `grab:${e.attacker}:${e.target}`;
    case 'reflect': return `reflect:${e.id}`;
    case 'sample': return `sample:${e.id}`;
    case 'cloneGone': return `cloneGone:${e.id}`;
    case 'parry': return `parry:${e.id}`;
    case 'markPop': return `markPop:${e.id}`;
    case 'ignite': return `ignite:${e.id}`;
    case 'emp': return `emp:${e.id}`;
    case 'airJump': return `airJump:${e.id}`;
    case 'armor': return `armor:${e.id}`;
    case 'quake': return `quake:${e.id}`;
    case 'phase': return `phase:${e.id}:${e.phase}`;
    case 'ko': return `ko:${e.id}`;
    case 'timeUp': return 'timeUp';
    case 'draw': return 'draw';
    case 'win': return `win:${e.team}`;
    case 'item': return `item:${e.id}:${e.kind}:${e.action}`;
    case 'itemBreak': return `itemBreak:${e.item}`;
    case 'summon': return `summon:${e.id}`;
    case 'vanish': return `vanish:${e.id}`;
    case 'wave': return `wave:${e.wave}`;
    case 'moment': return `moment:${e.kind}`;
    case 'hazard': return `hazard:${e.id}`;
    case 'boss': return `boss:${e.ids.join(',')}`;
    case 'stageClear': return 'stageClear';
    case 'campaignFailed': return 'campaignFailed';
  }
}
