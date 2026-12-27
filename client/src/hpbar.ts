import type { Fighter } from '@bf/shared';

/** Smallest HP fill drawn for a fighter that is not (yet) KO'd in the confirmed world, as a fraction of the bar. */
export const HP_SLIVER = 0.03;

/**
 * HP bar fill. HP comes from the predicted world for responsiveness, but a predicted KO can be undone by a rollback, so an
 * empty bar is drawn only when the CONFIRMED world has the fighter KO'd (`confirmedKo`); otherwise a small sliver stays.
 * The local match has no confirmed world: it passes its own KO state, which keeps the old behaviour.
 */
export function hpFraction(hp: number, maxHp: number, confirmedKo: boolean): number {
  if (confirmedKo) return 0;
  return Math.min(1, Math.max(hp / maxHp, HP_SLIVER));
}

/** "galeShot" -> "GALE SHOT": the move or projectile a mimic has stored, as shown next to its name. */
export function sampleLabel(f: Pick<Fighter, 'def' | 'sample'>): string {
  if (!f.def.mimic) return '';
  const s = f.sample;
  const key = s === null ? '' : s.kind === 'projectile' ? s.key : s.name;
  return key === '' ? 'no sample' : key.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
}

/** Darkest a bar's brightest channel gets: Vesh's near-black read as an empty bar on the dark frame. */
const MIN_BRIGHT = 0x8a;
/** A fighter's colour for its HP bar: its own tint, lifted in the same hue when it is too dark to read as full. */
export function barColor(tint: number): number {
  const rgb = [tint >> 16, (tint >> 8) & 255, tint & 255], k = Math.max(1, MIN_BRIGHT / Math.max(1, ...rgb));
  return rgb.reduce((n, c) => n * 256 + Math.round(c * k), 0);
}
