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
