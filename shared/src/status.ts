import { BURN_DAMAGE, BURN_EVERY, HASTE_MULT, SLOW_MULT } from './constants';
import type { StatusApply, StatusKind } from './schema';
import type { Fighter, World } from './world';

export interface Status { kind: StatusKind; ticks: number; amount: number }

/** Add a status, or refresh the existing one of the same kind (no stacking). Shield keeps the larger amount. */
export function applyStatus(f: Fighter, s: StatusApply): void {
  const amount = s.amount ?? 0;
  const cur = f.statuses.find((x) => x.kind === s.kind);
  if (!cur) { f.statuses.push({ kind: s.kind, ticks: s.ticks, amount }); return; }
  cur.ticks = s.ticks;
  cur.amount = s.kind === 'shield' ? Math.max(cur.amount, amount) : amount;
}

export const hasStatus = (f: Fighter, k: StatusKind): boolean => f.statuses.some((s) => s.kind === k);

/** Walk/run/z speed multiplier. */
export const speedMult = (f: Fighter): number => (hasStatus(f, 'slow') ? SLOW_MULT : 1) * (hasStatus(f, 'haste') ? HASTE_MULT : 1);

/** Burn damage and expiry. Runs once per tick after combat. Burn never kills (floor 1 hp). */
export function tickStatuses(w: World): void {
  for (const f of w.fighters) {
    if (f.state === 'ko') { f.statuses = []; continue; }
    for (const s of f.statuses) {
      s.ticks--;
      if (s.kind === 'burn' && s.ticks % BURN_EVERY === 0) f.hp = Math.min(f.hp, Math.max(1, f.hp - BURN_DAMAGE));
    }
    f.statuses = f.statuses.filter((s) => s.ticks > 0);
  }
}

/** Soak damage with the shield. Returns the damage left over; the shield breaks at 0. */
export function absorbWithShield(f: Fighter, dmg: number): number {
  const s = f.statuses.find((x) => x.kind === 'shield');
  if (!s) return dmg;
  const absorbed = Math.min(s.amount, dmg);
  s.amount -= absorbed;
  if (s.amount <= 0) f.statuses = f.statuses.filter((x) => x !== s);
  return dmg - absorbed;
}
