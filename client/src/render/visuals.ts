// Pure draw descriptors (no Phaser): what to draw for projectiles, statuses, weapons and afterimages.
import type { CharacterDef, HistoryEntry, Projectile, Status } from '@bf/shared';

export type ProjectileShape =
  | 'swirl' | 'rock' | 'orb' | 'droplet' | 'wave' | 'ball' | 'arrow' | 'bolt' | 'square' | 'slab' | 'pool' | 'marker' | 'spike' | 'crack' | 'glyph' | 'bramble'
  /** a pulling vortex (Kael's Tornado): a spinning funnel standing on the ground */ | 'tornado';

export interface ProjectileVisual {
  shape: ProjectileShape; color: number; trail: boolean;
  /** draw a ground shadow under the projectile */ shadow: boolean;
}

const ELEMENT: Record<string, { shape: ProjectileShape; color: number; trail?: boolean }> = {
  wind: { shape: 'swirl', color: 0xdff4f0 },
  earth: { shape: 'rock', color: 0x8a6a3b },
  arcane: { shape: 'orb', color: 0x9b6cff, trail: true },
  shadow: { shape: 'orb', color: 0x4a3a6a },
  water: { shape: 'droplet', color: 0x3f9bff },
  fire: { shape: 'ball', color: 0x3ddc84 },
  ember: { shape: 'ball', color: 0xff7a22 },
  ice: { shape: 'droplet', color: 0x8fdcff },
  steel: { shape: 'arrow', color: 0xc9d2da },
  forest: { shape: 'arrow', color: 0x8fbf4a },
  clockwork: { shape: 'bolt', color: 0xffd23a },
  glitch: { shape: 'square', color: 0xff3fd0 },
};

/** `element`: the one it is drawn in, when that differs from its own (elementFx.ts `elementOf`). */
export function projectileVisual(p: Projectile, element: string = p.def.element): ProjectileVisual {
  const d = p.def;
  const el = ELEMENT[element] ?? { shape: 'ball' as const, color: 0xffffff };
  if (d.pull) return { shape: 'tornado', color: el.color, trail: false, shadow: true };
  if (d.blocksProjectiles) return { shape: 'slab', color: 0x8fd0ff, trail: false, shadow: true };
  // ground areas and dropped strikes take their element's colour (cinder field burns orange, lag field glitches pink)
  // tall narrow ground strikes (ice pillars): a crack in the floor while unarmed, an ice spike once up
  const pillar = element === 'ember' ? el.color : 0xbfe6ff;
  if (d.stationary && d.h > d.w * 1.5) return p.armed ? { shape: 'spike', color: pillar, trail: false, shadow: false } : { shape: 'crack', color: pillar, trail: false, shadow: false };
  // an armed floor trap (speed 0, consumed by its first hit): a turning circle
  if (d.speed === 0 && !d.target && !d.vy && !d.stationary && d.hit) return { shape: 'glyph', color: el.color, trail: false, shadow: false };
  // a row of upright brambles (Wren's Thornline), not a floor pool
  if (d.stationary && d.element === 'forest') return { shape: 'bramble', color: el.color, trail: false, shadow: false };
  // a moving water projectile that re-hits as it goes (Tide's Tidal Wave): a rolling wall, not a drop
  if (!d.stationary && d.element === 'water' && d.rehit) return { shape: 'wave', color: el.color, trail: false, shadow: true };
  if (d.stationary) return { shape: 'pool', color: el.color, trail: false, shadow: false };
  if (d.target === 'nearestEnemy') {
    return p.armed
      ? { shape: 'rock', color: el.color, trail: true, shadow: true }
      : { shape: 'marker', color: el.color, trail: false, shadow: false };
  }
  return { shape: el.shape, color: el.color, trail: el.trail ?? false, shadow: true };
}

export const INVISIBLE_ALPHA = 0.12;
export const SLOW_TINT = 0x6fa8ff;
export const FREEZE_TINT = 0xbfe6ff;
export const HASTE_TINT = 0xffd23a;
/** Stone grey of the armor stance (Brakka's Stone Skin). */
export const STONE_TINT = 0xb3a58c;

export interface StatusVisual {
  alpha: number; tint: number | null; bubble: boolean; embers: boolean; stars: boolean; vines: boolean;
  /** frozen: an ice block over the fighter */ ice: boolean;
  /** hasted: gold gear tint and steam puffs */ steam: boolean;
  /** silenced: crossed-out ring over the head (no specials) */ muted: boolean;
  /** carrying a Night Mark: dark sigil over the head */ marked: boolean;
  /** armor stance: stone-grey body with a rocky outline */ stone: boolean;
  /** Sample ward armed: glitch blocks flicker around the body, waiting to catch a special */ ward: boolean;
}

/** `tick` drives the burn flicker. Slow's blue tint takes priority over the burn flicker, which beats armor's stone grey.
 * `twoTone`: a fighter told by its two colours (Solstice) keeps them under its own buffs (gold haste turned her ice half green); steam and rocks still show them. */
export function statusVisual(statuses: readonly Status[], tick: number, twoTone = false): StatusVisual {
  const has = (k: Status['kind']) => statuses.some((s) => s.kind === k);
  let tint: number | null = null;
  if (has('armor') && !twoTone) tint = STONE_TINT;
  if (has('burn')) tint = tick % 4 < 2 ? 0xff8a2b : 0xffc26b;
  if (has('haste') && !twoTone) tint = HASTE_TINT;
  if (has('slow')) tint = SLOW_TINT;
  if (has('freeze')) tint = FREEZE_TINT; // pale ice over everything else
  return {
    alpha: has('invisible') ? INVISIBLE_ALPHA : 1, tint,
    bubble: has('shield'), embers: has('burn'), stars: has('stun'), vines: has('snare'), muted: has('silence'), ice: has('freeze'), marked: has('mark'), steam: has('haste'),
    stone: has('armor'), ward: has('ward'),
  };
}

export interface WeaponShape { kind: NonNullable<CharacterDef['weapon']>['kind']; length: number }

export function weaponShape(w: CharacterDef['weapon'], scale: number): WeaponShape | null {
  return w ? { kind: w.kind, length: w.length * scale } : null;
}

/** The afterimage replays tape[age - 1] (matches updateHelpers), clamped to the tape. */
export function afterimageEntry(tape: readonly HistoryEntry[], age: number): HistoryEntry | undefined {
  return tape[Math.min(Math.max(age - 1, 0), tape.length - 1)];
}

/**
 * Game px above the projectile's real height that it is drawn at when it leaves the hand: Wren's bow hand is higher than the
 * shared spawn height (40). Only the drawing moves: raising the real spawn would stop Brakka and Rook jumping over arrows.
 */
const LAUNCH_LIFT: Record<string, number> = {
  arrow: 25, quickShot: 22, powerShot: 22, chargedArrow: 22, retreatArrow: 36, snareArrow: 30, pointBlank: 14, snapShot: 10, airShot: 26,
};
const LIFT_TICKS = 8;
/** Archers drawn with the bow hand at the arrows' real height: their shots need no lift, though they share Wren's projectile keys. */
const LEVEL_ARCHERS: ReadonlySet<string> = new Set(['npc-marksman']);

/** Extra drawn height of a projectile at its age, and the tilt (radians) of its settling path; 0 once it flies at its real height. `owner` = the character id of whoever fired it. */
export function launchLift(p: Pick<Projectile, 'defKey' | 'age' | 'ownerId' | 'creditId' | 'defFrom' | 'vx'>, owner = ''): { y: number; tilt: number } {
  // a reflected arrow starts its age again at the wall, and a copied one leaves another fighter's hand: neither is lifted
  const lift = p.creditId === p.ownerId && p.defFrom === p.ownerId && !LEVEL_ARCHERS.has(owner) ? LAUNCH_LIFT[p.defKey] ?? 0 : 0;
  if (lift === 0 || p.age >= LIFT_TICKS) return { y: 0, tilt: 0 };
  return { y: lift * (1 - p.age / LIFT_TICKS), tilt: p.vx === 0 ? 0 : Math.atan(lift / LIFT_TICKS / p.vx) };
}
