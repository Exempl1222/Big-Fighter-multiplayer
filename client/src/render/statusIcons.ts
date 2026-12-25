// The small icons over a fighter's head (shield, Sample ward, Night Mark, silence): which show, and where they go so they never sit
// on another fighter. Pure (no Phaser); StatusView draws them.
import type { Status } from '@bf/shared';
import type { FxAnimName } from './fxAnim';

const ICONS: readonly { kind: Status['kind']; name: FxAnimName }[] = [
  { kind: 'shield', name: 'shieldIcon' }, { kind: 'ward', name: 'wardIcon' }, { kind: 'mark', name: 'mark' }, { kind: 'silence', name: 'muteIcon' },
];
/** Drawn height of an icon and the step between two, game px. */
export const ICON_PX = 16, ICON_STEP = 19;
/** An icon blinks through its last second. */
const LAST_TICKS = 30;

export function statusIcons(statuses: readonly Status[], tick: number): { name: FxAnimName; faint: boolean }[] {
  return ICONS.flatMap(({ kind, name }) => {
    const s = statuses.find((x) => x.kind === kind);
    return s ? [{ name, faint: s.ticks < LAST_TICKS && tick % 8 < 4 }] : [];
  });
}

/** Where a fighter's body is drawn on screen: left, right, top, bottom. */
export interface BodyBox { id: number; l: number; r: number; t: number; b: number }

/** Room an icon row must get back before it returns over the head, so it does not flicker as someone walks past. */
const RETURN_MARGIN = 8;

/** Is the row of `n` icons standing on (x, base) over someone else's body? `was`: it already was. */
export function iconsCovered(id: number, n: number, x: number, base: number, others: readonly BodyBox[], was: boolean): boolean {
  const half = (n * ICON_STEP) / 2 + (was ? RETURN_MARGIN : 0), pad = was ? RETURN_MARGIN : 0;
  return others.some((o) => o.id !== id && o.l < x + half && o.r > x - half && o.t < base + pad && o.b > base - ICON_PX - pad);
}
