/** Pure camera framing: how far to zoom and where to centre, given the fighters to keep in view. No Phaser here. */

export const SCREEN_W = 960;
export const SCREEN_H = 540;
/** screen px kept free around the outermost fighters */
export const CAMERA_MARGIN = 240;
/** Furthest the camera zooms out. Past this, fighters far from the players leave the screen instead of shrinking everyone. */
export const MIN_ZOOM = 0.7;
/** One local player: a steady zoom, so bots walking in and out never move the picture. */
export const SOLO_ZOOM = 0.85;
/** When P1 and P2 pull apart, the centre sits this far of the way from P1 toward P2 (P1 wins the trade-off). */
const P1_WEIGHT = 0.6;

export interface CameraTarget { zoom: number; mid: number }

/**
 * `xs`: every fighter that should ideally be on screen. `focus`: the local human players' x, P1 first.
 * If everyone fits at or above MIN_ZOOM, frame them all around their midpoint (as before). Otherwise hold MIN_ZOOM and
 * centre on the players: P1 stays in the middle half of the screen, P2 is kept on screen when that is still possible,
 * and anyone else may drop off the edge until they walk back in.
 * `solo` (one human against or beside bots): the camera stays on that player at a fixed zoom, wherever the bots are.
 */
export function cameraTarget(xs: readonly number[], focus: readonly number[], solo = false): CameraTarget {
  if (solo && focus.length === 1) return { zoom: SOLO_ZOOM, mid: focus[0]! };
  const lo = Math.min(...xs), hi = Math.max(...xs);
  const fit = Math.min(1, (SCREEN_W - CAMERA_MARGIN) / Math.max(hi - lo, 1));
  if (fit >= MIN_ZOOM || focus.length === 0) return { zoom: Math.max(fit, MIN_ZOOM), mid: (lo + hi) / 2 };
  const slack = (SCREEN_W - CAMERA_MARGIN) / 2 / MIN_ZOOM; // world px from centre to the edge, minus the margin
  const p1 = focus[0]!;
  if (focus.length === 1) return { zoom: MIN_ZOOM, mid: p1 };
  const p2 = focus[1]!;
  let mid = P1_WEIGHT * p1 + (1 - P1_WEIGHT) * p2;
  // P1 stays in the middle half of the view
  let a = p1 - slack / 2, b = p1 + slack / 2;
  // ...and P2 stays on screen too, if both constraints can hold at once
  const a2 = Math.max(a, p2 - slack), b2 = Math.min(b, p2 + slack);
  if (a2 <= b2) { a = a2; b = b2; }
  mid = Math.min(Math.max(mid, a), b);
  return { zoom: MIN_ZOOM, mid };
}
