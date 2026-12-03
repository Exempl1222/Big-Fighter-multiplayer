/** Euclidean length of (dx, dz). Math.sqrt is IEEE-exact; the built-in hypot is engine-dependent. */
export function dist(dx: number, dz: number): number {
  return Math.sqrt(dx * dx + dz * dz);
}
