// Pure hit-feel mapping: sim event + context -> effect descriptors. No Phaser, no sim RNG.
import { WHIRLS } from './render/whirl';
import type { SimEvent } from '@bf/shared';
import { elementFx } from './render/elementFx';

export const FLASH_FRAMES = 2;
export const SHAKE_PX = 4;
export const SHAKE_MS = 150;
/** Colour for hits whose attacker is not a fighter (crates). */
export const NEUTRAL_COLOR = 0xd9c7a0;
/** Perfect Guard ring colour: white steel. */
export const PARRY_COLOR = 0xffffff;

export type ParticleStyle = 'spark' | 'ember' | 'frost' | 'leaf' | 'puff'
  // element styles (render/elementFx.ts): wind curls, earth chunks, water drops, arcane runes, shadow smoke,
  // glitch pixels, forest music notes, clockwork steam
  | 'wisp' | 'rock' | 'drop' | 'rune' | 'smoke' | 'pixel' | 'note' | 'steam';

/** Downward pull in px/s² for styles that fall (sparks, rock chunks, water drops); others float. */
export const PARTICLE_GRAVITY: Partial<Record<ParticleStyle, number>> = { spark: 260, rock: 520, drop: 420 };

/** Lifetime in ms: lingering styles (smoke, runes, notes, steam) outlive the quick hit sparks. */
export const PARTICLE_LIFE: Readonly<Record<ParticleStyle, number>> = {
  spark: 420, ember: 420, frost: 420, leaf: 420, puff: 420,
  wisp: 520, rock: 520, drop: 460, rune: 700, smoke: 650, pixel: 220, note: 800, steam: 600,
};

export type Effect =
  | { kind: 'flash'; fighter: number; frames: number; /** a soft tint over the art; the solid white blink without it */ tint?: number }
  | { kind: 'shake'; px: number; ms: number }
  | { kind: 'particles'; style: ParticleStyle; x: number; y: number; z: number; count: number; color: number;
      /** launcher hit: the particles fly upward with the target (launchVelocity) */ up?: boolean }
  /** Impact star + shockwave ring at the hit point; `size` 1 = a light hit. */
  | { kind: 'burst'; x: number; y: number; z: number; color: number; size: number };

export interface FxContext {
  /** Theme accent of a fighter id; undefined when the id is not a fighter. */
  accentOf(id: number): number | undefined;
  /** Current world position of a fighter. */
  position(id: number): { x: number; y: number; z: number };
  /** Hurtbox height of a fighter, for torso-height status particles. */
  bodyHeight(id: number): number;
  /** The element a hit is drawn in (render/elementFx.ts `elementOf`); omitted = the event's own. */
  elementOf?(attacker: number, source: string | undefined, element: string): string;
  /** The element of the last hit a fighter took, so a shadow snare does not throw leaves. */
  lastElement?(id: number): string;
  /** True when the hit came from a special (by attacker id and hit `source`); omitted = plain hits only. */
  isSpecialHit?(attacker: number, source: string | undefined): boolean;
}

/** Impact burst size of a whirlwind's hit (special hits are 1.8 to 3). */
const WHIRL_BURST = 0.6;
/** Pale wind tint a whirlwind's hit gives its target, so a group in it is never a row of white shapes. */
const WHIRL_FLASH = 0xa8e6da;

/** Special hits land big: a larger burst, an element-coloured shockwave, a shower of element particles, a shake. */
export const SPECIAL_HIT = { burstMult: 1.5, minBurst: 1.8, maxBurst: 3, wave: 2.6, particles: 9, sparks: 5, shake: [3, 120], shakeKnockdown: [7, 240] } as const;

const STATUS_FX: Partial<Record<string, { style: ParticleStyle; color: number }>> = {
  burn: { style: 'ember', color: 0xff8a2b },
  slow: { style: 'frost', color: 0x6fa8ff },
  freeze: { style: 'frost', color: 0xbfe6ff },
  snare: { style: 'leaf', color: 0x5fbf4a },
  silence: { style: 'puff', color: 0xb9a6e0 },
  mark: { style: 'smoke', color: 0x9c7bd6 },
  ward: { style: 'pixel', color: 0x6ff0e6 },
};

/** Colour of the dust kicked up when a fighter is knocked down. */
export const DUST_COLOR = 0xcbb894;
/** Tempest Step's wind ring, super armor's stone flash, Mountain Drop's quake. */
export const WIND_COLOR = 0xdff4f0;
export const STONE_COLOR = 0xb3a58c;
export const QUAKE_COLOR = 0x8a6a3b;

/** Impact size from damage: 0.6 when blocked, else 1 (jab) up to 2 (40+ damage). */
export function burstSize(damage: number, defended: boolean): number {
  return defended ? 0.6 : 1 + Math.min(damage, 40) / 40;
}

/** Particle count (6-10) from damage only, so it never depends on sim RNG. */
function hitCount(damage: number, defended: boolean): number {
  return defended ? 6 : Math.min(10, 6 + Math.floor(damage / 15));
}

export function effectsFor(e: SimEvent, ctx: FxContext): Effect[] {
  switch (e.type) {
    case 'hit': {
      const out: Effect[] = [];
      const whirl = WHIRLS.has(e.source ?? '');
      if (!e.defended) out.push({ kind: 'flash', fighter: e.target, frames: FLASH_FRAMES, ...(whirl ? { tint: WHIRL_FLASH } : {}) });
      const color = ctx.accentOf(e.attacker) ?? NEUTRAL_COLOR;
      const up = e.launch ? { up: true } : {}; // launchers throw their particles upward, with the target
      // a whirlwind hits a whole group again and again in one place: a small gust each, or the bursts hide everyone in it
      if (!e.defended && whirl) {
        const wind = elementFx(e.element);
        out.push({ kind: 'burst', x: e.x, y: e.y, z: e.z, color: wind.colors[0], size: WHIRL_BURST });
        out.push({ kind: 'particles', style: wind.impact, x: e.x, y: e.y, z: e.z, count: 5, color: wind.colors[0], ...up });
        return out;
      }
      if (!e.defended && ctx.isSpecialHit?.(e.attacker, e.source)) {
        const el = elementFx(ctx.elementOf?.(e.attacker, e.source, e.element) ?? e.element);
        const [px, ms] = e.knockdown ? SPECIAL_HIT.shakeKnockdown : SPECIAL_HIT.shake;
        const size = Math.min(SPECIAL_HIT.maxBurst, Math.max(SPECIAL_HIT.minBurst, burstSize(e.damage, false) * SPECIAL_HIT.burstMult));
        out.push({ kind: 'shake', px, ms });
        out.push({ kind: 'burst', x: e.x, y: e.y, z: e.z, color, size });
        out.push({ kind: 'burst', x: e.x, y: e.y, z: e.z, color: el.colors[0], size: SPECIAL_HIT.wave });
        out.push({ kind: 'particles', style: el.impact, x: e.x, y: e.y, z: e.z, count: SPECIAL_HIT.particles, color: el.colors[0], ...up });
        out.push({ kind: 'particles', style: 'spark', x: e.x, y: e.y, z: e.z, count: SPECIAL_HIT.sparks, color: el.colors[1], ...up });
        if (e.knockdown) {
          const t = ctx.position(e.target);
          out.push({ kind: 'particles', style: 'puff', x: t.x, y: 0, z: t.z, count: 10, color: DUST_COLOR });
        }
        return out;
      }
      if (e.knockdown) out.push({ kind: 'shake', px: SHAKE_PX, ms: SHAKE_MS });
      out.push({ kind: 'burst', x: e.x, y: e.y, z: e.z, color, size: burstSize(e.damage, e.defended) });
      // the attacker's element decides what flies off the hit (wisps, rock chunks, drops, runes...); crates spark
      const el = elementFx(ctx.elementOf?.(e.attacker, e.source, e.element) ?? e.element);
      const style = e.defended ? 'spark' : el.impact;
      out.push({ kind: 'particles', style, x: e.x, y: e.y, z: e.z, count: hitCount(e.damage, e.defended), color: style === 'spark' && el.impact === 'spark' ? color : el.colors[0], ...up });
      if (e.knockdown) {
        const t = ctx.position(e.target);
        out.push({ kind: 'particles', style: 'puff', x: t.x, y: 0, z: t.z, count: 6, color: DUST_COLOR });
      }
      return out;
    }
    case 'status': {
      const s = e.kind === 'snare' && ctx.lastElement?.(e.id) === 'shadow' ? STATUS_FX.mark : STATUS_FX[e.kind];
      if (!s) return [];
      const p = ctx.position(e.id);
      const y = e.kind === 'snare' ? p.y : p.y + ctx.bodyHeight(e.id) / 2; // vines at the feet, the rest at the torso
      return [{ kind: 'particles', style: s.style, x: p.x, y, z: p.z, count: 8, color: s.color }];
    }
    case 'shatter': // white/blue shard burst at the broken ice
      return [
        { kind: 'burst', x: e.x, y: e.y, z: e.z, color: 0xeaf8ff, size: 1.6 },
        { kind: 'particles', style: 'frost', x: e.x, y: e.y, z: e.z, count: 16, color: 0xbfe6ff },
        { kind: 'particles', style: 'spark', x: e.x, y: e.y, z: e.z, count: 10, color: 0xffffff },
      ];
    case 'item': {
      if (e.action !== 'drink' && e.action !== 'read') return [];
      const p = ctx.position(e.id);
      const color = e.action === 'read' ? 0xd9b8ff : e.kind === 'beer' ? 0x6fb0ff : e.kind === 'milk' ? 0xffffff : 0xff6b7a;
      return [{ kind: 'particles', style: 'spark', x: p.x, y: p.y + ctx.bodyHeight(e.id) / 2, z: p.z, count: 12, color }];
    }
    case 'hazard': {
      if (e.kind === 'barrels') return [];
      const dust: Effect = { kind: 'particles', style: e.kind === 'eruption' ? 'ember' : 'puff', x: e.x, y: 0, z: e.z, count: e.kind === 'arrows' ? 2 : 8, color: e.kind === 'eruption' ? 0xff8a2b : DUST_COLOR };
      if (e.kind !== 'chandeliers') return [dust];
      return [dust, { kind: 'shake', px: SHAKE_PX, ms: SHAKE_MS }, { kind: 'particles', style: 'spark', x: e.x, y: 20, z: e.z, count: 14, color: 0xffd76a }];
    }
    case 'itemBreak': {
      // splinters (wood) or shards (metal) fall out where it broke; deliberately silent
      const color = e.kind === 'sword' ? 0xdfe6ec : e.kind === 'barrel' ? 0x7a4a22 : e.kind === 'boomerang' ? 0xc98a3a : 0x8b5a2b;
      return [
        { kind: 'particles', style: 'rock', x: e.x, y: e.y + 10, z: e.z, count: 10, color },
        { kind: 'particles', style: 'puff', x: e.x, y: e.y + 10, z: e.z, count: 5, color: 0xffffff },
      ];
    }
    case 'summon': {
      const p = ctx.position(e.id);
      return [{ kind: 'burst', x: p.x, y: p.y + 40, z: p.z, color: 0xd9b8ff, size: 1.4 }, { kind: 'particles', style: 'puff', x: p.x, y: 0, z: p.z, count: 10, color: 0xffffff }];
    }
    case 'vanish': {
      const p = ctx.position(e.id);
      return [{ kind: 'particles', style: 'puff', x: p.x, y: p.y + 20, z: p.z, count: 10, color: 0xd9b8ff }];
    }
    case 'teleport': {
      const p = ctx.position(e.id);
      return [
        { kind: 'particles', style: 'puff', x: e.fromX, y: 0, z: e.fromZ, count: 8, color: 0xffffff },
        { kind: 'particles', style: 'puff', x: p.x, y: p.y, z: p.z, count: 8, color: 0xffffff },
      ];
    }
    case 'counter': {
      const p = ctx.position(e.id);
      const y = p.y + ctx.bodyHeight(e.id) / 2;
      const color = ctx.accentOf(e.id) ?? NEUTRAL_COLOR;
      return [
        { kind: 'flash', fighter: e.id, frames: FLASH_FRAMES },
        { kind: 'burst', x: p.x, y, z: p.z, color, size: 1.5 },
        { kind: 'particles', style: 'spark', x: p.x, y, z: p.z, count: 10, color },
      ];
    }
    case 'markPop': { // purple claw burst
      const color = 0x9c7bd6;
      return [
        { kind: 'flash', fighter: e.id, frames: FLASH_FRAMES },
        { kind: 'burst', x: e.x, y: e.y, z: e.z, color, size: 2 },
        { kind: 'particles', style: 'smoke', x: e.x, y: e.y, z: e.z, count: 10, color },
        { kind: 'particles', style: 'spark', x: e.x, y: e.y, z: e.z, count: 12, color: 0xd9b8ff },
      ];
    }
    case 'sample': { // the copy snaps into Echo: glitch pixels, plus a flash when caught out of the air
      const p = ctx.position(e.id);
      const y = p.y + ctx.bodyHeight(e.id) / 2;
      const color = ctx.accentOf(e.id) ?? NEUTRAL_COLOR;
      const out: Effect[] = [{ kind: 'particles', style: 'pixel', x: p.x, y, z: p.z, count: e.caught ? 24 : 6, color }];
      // a catch (the ward or a sample window) lands big: flash, a pink and a cyan ring, and a second shower of cyan pixels
      if (e.caught) out.push(
        { kind: 'flash', fighter: e.id, frames: FLASH_FRAMES },
        { kind: 'burst', x: p.x, y, z: p.z, color, size: 2.2 },
        { kind: 'burst', x: p.x, y, z: p.z, color: 0x6ff0e6, size: 1.4 },
        { kind: 'particles', style: 'pixel', x: p.x, y, z: p.z, count: 14, color: 0x6ff0e6 },
      );
      return out;
    }
    case 'ignite': // big fire burst on the consumed burn
      return [
        { kind: 'burst', x: e.x, y: e.y, z: e.z, color: 0xff8a2b, size: 3 },
        { kind: 'burst', x: e.x, y: e.y, z: e.z, color: 0xffe27a, size: 2 },
        { kind: 'particles', style: 'ember', x: e.x, y: e.y, z: e.z, count: 24, color: 0xff8a2b },
      ];
    case 'emp': // electric ring around the caster
      return [
        { kind: 'burst', x: e.x, y: 40, z: e.z, color: 0xffd23a, size: Math.min(4, e.range / 60) },
        { kind: 'particles', style: 'spark', x: e.x, y: 40, z: e.z, count: 20, color: 0xffd23a },
      ];
    case 'parry': { // Perfect Guard: a white steel ring at the point of contact, glints, and a flash on the parrier
      return [
        { kind: 'flash', fighter: e.id, frames: FLASH_FRAMES },
        { kind: 'burst', x: e.x, y: e.y, z: e.z, color: PARRY_COLOR, size: 2.4 },
        { kind: 'burst', x: e.x, y: e.y, z: e.z, color: 0xc9d2da, size: 1.4 },
        { kind: 'particles', style: 'spark', x: e.x, y: e.y, z: e.z, count: 12, color: PARRY_COLOR },
      ];
    }
    case 'airJump': // Tempest Step: a wind ring kicked off under the feet
      return [
        { kind: 'burst', x: e.x, y: e.y, z: e.z, color: WIND_COLOR, size: 1.1 },
        { kind: 'particles', style: 'wisp', x: e.x, y: e.y, z: e.z, count: 10, color: WIND_COLOR },
      ];
    case 'armor': { // super armor took the hit: a stone flash and chips off the body
      const p = ctx.position(e.id);
      const y = p.y + ctx.bodyHeight(e.id) / 2;
      return [
        { kind: 'flash', fighter: e.id, frames: FLASH_FRAMES },
        { kind: 'burst', x: p.x, y, z: p.z, color: STONE_COLOR, size: 1.3 },
        { kind: 'particles', style: 'rock', x: p.x, y, z: p.z, count: 6, color: STONE_COLOR },
      ];
    }
    case 'quake': // Mountain Drop: the landing shakes the ground
      return [
        { kind: 'shake', px: 8, ms: 260 },
        { kind: 'burst', x: e.x, y: 0, z: e.z, color: QUAKE_COLOR, size: 3 },
        { kind: 'particles', style: 'rock', x: e.x, y: 0, z: e.z, count: 16, color: QUAKE_COLOR },
        { kind: 'particles', style: 'puff', x: e.x, y: 0, z: e.z, count: 12, color: DUST_COLOR },
      ];
    case 'phase': { // a boss enters its next phase: flash, a heavy shake and a ring of its colour
      const p = ctx.position(e.id);
      const y = p.y + ctx.bodyHeight(e.id) / 2;
      const color = ctx.accentOf(e.id) ?? NEUTRAL_COLOR;
      return [
        { kind: 'flash', fighter: e.id, frames: FLASH_FRAMES * 2 },
        { kind: 'shake', px: 10, ms: 400 },
        { kind: 'burst', x: p.x, y, z: p.z, color, size: 3 },
        { kind: 'particles', style: 'puff', x: p.x, y, z: p.z, count: 18, color },
      ];
    }
    case 'cloneGone':
      return [{ kind: 'particles', style: 'pixel', x: e.x, y: 40, z: e.z, count: 16, color: ctx.accentOf(e.owner) ?? NEUTRAL_COLOR }];
    case 'grab': {
      const p = ctx.position(e.target);
      return [{ kind: 'particles', style: 'puff', x: p.x, y: p.y + ctx.bodyHeight(e.target) / 2, z: p.z, count: 6, color: ctx.accentOf(e.attacker) ?? NEUTRAL_COLOR }];
    }
    default:
      return [];
  }
}

/** A launcher's particle: a narrow fan flying upward, fast enough to clear the target's head whatever its style. */
export function launchVelocity(v: { vx: number; vy: number }, mag: number): { vx: number; vy: number } {
  return { vx: v.vx * 0.3, vy: Math.abs(v.vy) * 0.5 + 220 + mag * 160 };
}

/** Small deterministic hash -> [0,1), for particle jitter (client side only). */
export function fxHash(n: number): number {
  let h = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Styles that hang in the air: they start further apart, or a batch of them reads as one lump. */
const SLOW: ReadonlySet<ParticleStyle> = new Set(['smoke', 'rune', 'puff', 'steam', 'note', 'frost', 'leaf']);

/**
 * Throw a particle the way the blow went (`dir` 1 right, -1 left, 0 = nowhere in particular); one in five still flies back.
 * `slice` turns the throw that many degrees up (minus = down), the way a blade went through. */
export function castVelocity(v: { vx: number; vy: number }, dir: number, mag: number, roll: number, slice = 0): { vx: number; vy: number } {
  if (dir === 0) return v;
  const out = { vx: Math.abs(v.vx) * dir * (roll < 0.2 ? -0.6 : 1) + dir * (roll < 0.2 ? 0 : 35 + mag * 75), vy: v.vy };
  if (slice === 0) return out;
  const c = Math.cos((slice * Math.PI) / 180), s = Math.sin((slice * Math.PI) / 180) * dir;
  return { vx: out.vx * c - out.vy * s, vy: out.vx * s + out.vy * c };
}

/** Where a particle starts, off the point it bursts from: scattered (`a`, `b` in [0,1)) and already a little along its way. */
export function particleStart(style: ParticleStyle, v: { vx: number; vy: number }, a: number, b: number): { dx: number; dy: number } {
  const r = SLOW.has(style) ? 17 : 6;
  return { dx: (a - 0.5) * 2 * r + v.vx * 0.05, dy: (b - 0.5) * 2 * r + v.vy * 0.03 };
}

/**
 * Initial particle velocity in px/s (x horizontal, y HEIGHT: positive is up). `ang` and `mag` are in [0,1).
 * spark/puff burst outward; ember rises; frost drifts sideways and slowly up; leaf settles gently downward
 * (the scene clamps y >= 0 so it rests at the feet).
 */
export function particleVelocity(style: ParticleStyle, ang: number, mag: number): { vx: number; vy: number } {
  const a = ang * Math.PI * 2;
  const c = Math.cos(a), s = Math.sin(a);
  switch (style) {
    case 'spark': return { vx: c * (40 + mag * 120), vy: Math.abs(s) * (40 + mag * 120) * 0.8 };
    case 'puff': return { vx: c * (30 + mag * 60), vy: Math.abs(s) * (30 + mag * 60) * 0.4 };
    case 'ember': return { vx: c * 15, vy: 40 + mag * 60 };
    case 'frost': return { vx: c * (20 + mag * 30), vy: 5 + mag * 15 };
    case 'leaf': return { vx: c * 15, vy: -(10 + mag * 20) };
    case 'wisp': return { vx: c * (60 + mag * 80), vy: 20 + s * 40 };
    case 'rock': return { vx: c * (60 + mag * 100), vy: 90 + mag * 130 };
    case 'drop': return { vx: c * (40 + mag * 80), vy: 70 + mag * 120 };
    case 'rune': return { vx: c * 12, vy: 25 + mag * 30 };
    case 'smoke': return { vx: c * (15 + mag * 25), vy: 10 + mag * 15 };
    case 'pixel': return { vx: c * mag * 140, vy: Math.abs(s) * mag * 100 };
    case 'note': return { vx: c * 20, vy: 40 + mag * 30 };
    case 'steam': return { vx: c * 15, vy: 35 + mag * 40 };
  }
}
