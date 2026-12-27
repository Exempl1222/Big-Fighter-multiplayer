// Copies of one campaign enemy, and online players on the same fighter, get a slightly different shade each, so two on the
// same spot do not blur into one. Looks only.

/** Multiplied over the sprite: as drawn, cooler and darker, warmer, dusky. Light enough that the type's own colour still leads. */
export const COPY_TINTS: readonly (number | null)[] = [null, 0xc2ceea, 0xffd8a8, 0xc8a8b8];

/** The shade fewest of the copies in play wear (the first such one). `worn`: their indexes into COPY_TINTS. */
export function nextCopy(worn: readonly number[]): number {
  const n = COPY_TINTS.map((_, i) => worn.filter((k) => k === i).length);
  return n.indexOf(Math.min(...n));
}

/** A shade per online seat: the first on a fighter wears its own colours, each further one the next shade. */
export const seatTints = (defIds: readonly string[]): (number | null)[] =>
  defIds.map((id, i) => COPY_TINTS[defIds.slice(0, i).filter((o) => o === id).length % COPY_TINTS.length]!);
