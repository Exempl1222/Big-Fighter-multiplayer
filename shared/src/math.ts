/** Strict 1D overlap: spans that merely touch do not overlap. */
export const overlaps = (aMin: number, aMax: number, bMin: number, bMax: number): boolean => aMin < bMax && bMin < aMax;

/** Keep a body inside the stage floor. */
export function clampToStage(stage: { width: number; depth: number }, b: { x: number; z: number }): void {
  b.x = Math.min(Math.max(b.x, 0), stage.width);
  b.z = Math.min(Math.max(b.z, 0), stage.depth);
}

/** Euclidean length of (dx, dz). Math.sqrt is IEEE-exact; the built-in hypot is engine-dependent. */
export function dist(dx: number, dz: number): number {
  return Math.sqrt(dx * dx + dz * dz);
}
