// Element auras: glowing fists plus a trickle of element particles. Pure data + helpers (no Phaser), so it is testable.
import type { FxSprite } from './skins';

/** Which cosmetic extras fighters wear. 'gear' = signature costume piece, 'aura' = glowing fists + element particles. */
export interface Extras { gear: boolean; aura: boolean }

/** `?extras=a|b|ab|none` picks the experiment: a = aura, b = gear (default: both). */
export function parseExtras(q: string | null): Extras {
  switch (q) {
    case 'a': return { gear: false, aura: true };
    case 'b': return { gear: true, aura: false };
    case 'none': return { gear: false, aura: false };
    default: return { gear: true, aura: true };
  }
}

/** Where particles spawn: fists, torso centre or feet. */
export type AuraSource = 'fists' | 'body' | 'feet';

export interface AuraStyle {
  /** fist glow colour */ glow: number;
  tex: FxSprite;
  /** additive (light) or normal (smoke, debris) */ add: boolean;
  colors: readonly number[];
  /** particles per second */ rate: number;
  /** ms */ life: number;
  /** on-screen size, px */ size: number;
  source: AuraSource;
  /** velocity ranges in screen px/s (y down); `vx` is mirrored by facing so trails stream behind */
  vx: readonly [number, number]; vy: readonly [number, number];
  /** spawn scatter radius, px */ spread: number;
  /** degrees per second */ spin: number;
  /** turned along its flight instead of at random */ points?: boolean;
  /** peak alpha */ alpha: number;
}

/** The pixel bits fill their picture and are solid, where the old soft ones were mostly empty: drawn smaller and fewer to weigh the same. */
const BIT = 0.62;
const style = (s: Partial<AuraStyle> & Pick<AuraStyle, 'glow' | 'tex' | 'colors'>): AuraStyle => ({
  add: true, rate: 12, life: 500, source: 'fists', vx: [-10, 10], vy: [-30, -10], spread: 4, spin: 0, alpha: 0.9, ...s,
  size: Math.round((s.size ?? 12) * BIT),
});

/** One look per element (character theme.element). Unknown elements get a plain white shimmer. */
export const AURAS: Readonly<Record<string, AuraStyle>> = {
  fire: style({ glow: 0x2ecc71, tex: 'flame', colors: [0x3ddc84, 0xc8ffd4], rate: 28, life: 450, size: 13, vy: [-75, -40] }),
  wind: style({ glow: 0x9ff5e6, tex: 'wisp', colors: [0xe8f6f3, 0x9ff5e6], rate: 5, life: 650, size: 15, source: 'body', vx: [-70, -40], vy: [-20, 0], spread: 14, spin: 220, alpha: 0.5 }),
  water: style({ glow: 0x59b8ff, tex: 'drop', colors: [0x9fd8ff, 0x59b8ff], rate: 16, life: 380, size: 12, vy: [50, 90], vx: [-6, 6] }),
  earth: style({ glow: 0xd9a04a, tex: 'smoke', add: false, colors: [0xb59a70, 0x8a7350], rate: 7, life: 700, size: 18, source: 'feet', vx: [-25, 25], vy: [-18, -6], spread: 10, alpha: 0.55 }),
  shadow: style({ glow: 0x9c7bd6, tex: 'shade', add: false, colors: [0x4a3b7a, 0x7a5cc0], rate: 4, life: 650, size: 27, source: 'body', vx: [-45, -22], vy: [-20, -6], spread: 15, points: true, alpha: 0.65 }),
  glitch: style({ glow: 0x6ff0e6, tex: 'square', add: false, colors: [0x6ff0e6, 0xd64fa3, 0xffffff], rate: 22, life: 140, size: 4, source: 'body', vx: [0, 0], vy: [0, 0], spread: 22, alpha: 1 }),
  arcane: style({ glow: 0xb48cff, tex: 'rune', colors: [0xd9ccff, 0xb48cff], rate: 3, life: 900, size: 16, vy: [-35, -15], spread: 9 }),
  steel: style({ glow: 0xe9eef2, tex: 'spark', colors: [0xffffff, 0xe9eef2], rate: 5, life: 280, size: 16, vx: [0, 0], vy: [0, 0], spread: 10, spin: 90 }),
  clockwork: style({ glow: 0xffc94a, tex: 'spark', colors: [0xffd23a, 0xffffff], rate: 12, life: 420, size: 8, source: 'body', vx: [-50, 50], vy: [-60, -20], spread: 8 }),
  forest: style({ glow: 0x8fe06a, tex: 'leaf', add: false, colors: [0x6fae4f, 0x8fe06a, 0xc9b26a], rate: 6, life: 900, size: 9, source: 'body', vx: [-20, 10], vy: [15, 35], spread: 14, spin: 160, alpha: 0.95 }),
};
/** Hands with an element of their own (FrameImage.fire's fourth entry): Solstice burns with one and freezes with the other. */
export const HAND_AURAS: Readonly<Record<'ember' | 'ice', AuraStyle>> = {
  ember: style({ glow: 0xff8a2a, tex: 'flame', colors: [0xff9a3c, 0xffd68a], life: 420, size: 9 }),
  ice: style({ glow: 0x8fdcff, tex: 'spark', colors: [0xdff6ff, 0x8fdcff], life: 700, size: 8 }),
};
const DEFAULT_AURA = style({ glow: 0xffffff, tex: 'spark', colors: [0xffffff], rate: 4 });

export const auraFor = (element: string): AuraStyle => AURAS[element] ?? DEFAULT_AURA;

/** Fist glow alpha over time: a slow breathe between 0.45 and 0.75. */
export const glowPulse = (ms: number): number => 0.6 + 0.15 * Math.sin(ms / 260);

/** This page's extras, from the URL (fixed for the session). */
export const EXTRAS: Extras = parseExtras(typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('extras'));

/** Extras for a fighter of `element` under this page's setting. */
export const viewExtras = (element: string): { gear: boolean; aura: AuraStyle | null } => ({
  gear: EXTRAS.gear,
  aura: EXTRAS.aura ? auraFor(element) : null,
});
