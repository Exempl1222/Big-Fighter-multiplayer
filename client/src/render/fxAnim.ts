// Animated pixel effects (PixelLab sheets built by tools/build_fx_pixellab.py). The frame shown comes from the sim's own
// tick count, never the wall clock, so a rollback or a pause redraws the same picture. Looks only: hit boxes stay in data.
import type Phaser from 'phaser';
import { TICK_HZ, type Projectile } from '@bf/shared';
import effectsJson from '../../../data/fx/effects.json';

/** `?fx=code` switches every sprite off (the before/after sheet, and a debugging aid). */
export const spritesDisabled = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('fx') === 'code';

export type FxAnimName = keyof typeof effectsJson;
export interface FxAnim {
  /** sheet cell, px */ cell: readonly number[];
  frames: number; fps: number;
  /** x, y, w, h of the steady body inside the cell (no flying bits): fitted to the hit box, its bottom edge stands on the ground */ body: readonly number[];
  /** a ground burst (PROJECTILE_BURSTS): frames of its thrust, hold and shatter */ phases?: { thrust: number; hold: number; shatter: number };
}
export const FX_ANIMS: Readonly<Record<FxAnimName, FxAnim>> = effectsJson;

const urls = import.meta.glob<string>('../../../assets/fxanim/*.png', { eager: true, query: '?url', import: 'default' });
export const fxAnimKey = (name: FxAnimName): string => `fxanim:${name}`;

/** How solid the front layer of an effect is over a fighter caught in it. */
const VEIL = 0.35;
/** Rows of strikes (PROJECTILE_BURSTS) with a front layer like that; Ice Wall and thorns stay solid. */
export const BURST_VEILS: Readonly<Record<string, number>> = { icePillar: VEIL, flamePillar: VEIL };

/**
 * Projectiles (by defKey) drawn by one effect instead of the code shape in ProjectileView. The art is fitted to the hit box
 * height (`height`: a multiple of it) and stands on the floor, or on the box's own bottom edge when it `floats`.
 */
export interface AnimLook {
  name: FxAnimName; height?: number; floats?: boolean;
  /** a strike that stays put: shoots up out of the floor and drops back, instead of fading */ erupts?: boolean;
  /** its front edge sits on the box's front edge, and the rest streams behind */ leads?: boolean;
  /** big enough to swallow a fighter: drawn solid behind whoever is in it and see-through (this alpha) in front */ veil?: number;
  /** ticks to grow to full size (6 if unset): longer keeps a long tail from starting behind the caster */ swell?: number;
  /** degrees a tick: a thrown thing tumbling about its middle */ spin?: number;
  /** flies nose first: placed on the shot's drawn path and turned along it, at full size from the first tick */ aims?: boolean;
  /** lies flat on the floor (squashed by FLOOR_SQUASH), turning by `spin`; `height` is then a multiple of the box width */ floor?: boolean;
  /** smaller copies round it (x along the cast, y up, size), to fill a wide hit box unevenly */ flock?: readonly (readonly [number, number, number])[];
  /** what is drawn until it arms (Starfall: the ring it will land in); without one it is drawn faint */ warns?: AnimLook;
}
const ARROW: AnimLook = { name: 'arrow', aims: true, leads: true, height: 1.7 };
/** Height of a flat thing on the floor against its width. */
export const FLOOR_SQUASH = 0.6;
export const PROJECTILE_ANIMS: Readonly<Record<string, AnimLook>> = {
  tidalWave: { name: 'wave', height: 0.9, leads: true, swell: 11, veil: VEIL },
  tornado: { name: 'tornado', veil: VEIL },
  geyser: { name: 'geyser', erupts: true, veil: VEIL },
  ashPillar: { name: 'ash', erupts: true, veil: VEIL },
  forceWave: { name: 'force' },
  severingWave: { name: 'blade', floats: true, leads: true },
  grasp: { name: 'hand', floats: true, leads: true, height: 1.25 },
  grasp2: { name: 'hand', floats: true, leads: true, height: 1.25 },
  wrench: { name: 'wrench', floats: true, height: 1.5, spin: 28 },
  // arrows: every one is told apart by what it does (plain, heavy, snaring)
  arrow: ARROW, snapShot: ARROW, quickShot: ARROW, retreatArrow: ARROW, airShot: ARROW, pointBlank: ARROW,
  powerShot: { name: 'powerArrow', aims: true, leads: true, height: 2.4 },
  chargedArrow: { name: 'powerArrow', aims: true, leads: true, height: 2.8 },
  snareArrow: { name: 'snareArrow', aims: true, leads: true, height: 2 },
  crownLance: { name: 'lance', aims: true, leads: true, height: 1.5 },
  frostBolt: { name: 'frostBolt', aims: true, leads: true, height: 1.1 },
  fireBolt: { name: 'fireBolt', aims: true, leads: true, height: 1.15 },
  ember: { name: 'greenBolt', aims: true, leads: true, height: 1.15 },
  galeShot: { name: 'gale', aims: true, leads: true, height: 1.6 },
  undertow: { name: 'undertow', aims: true, leads: true, height: 1.2 },
  arcBolt: { name: 'arcBolt', aims: true, leads: true, height: 1.5 },
  feedback: { name: 'feedback', aims: true, leads: true, height: 1.5 },
  boulder: { name: 'boulder', floats: true, height: 1.1, spin: 9 },
  orb: { name: 'orb', floats: true, height: 1.4, spin: 5 },
  bolt: { name: 'cog', floats: true, height: 1.6, spin: 30 },
  glyph: { name: 'glyph', floor: true, spin: 1.5 },
  starfall: { name: 'star', floats: true, height: 2.6, swell: 1, flock: [[-46, 34, 0.7], [41, 16, 0.82]], warns: { name: 'marker', floor: true, spin: 2 } },
};

/** Height factor of a strike that `erupts`: up in 3 ticks with a little overshoot, gone over its last 5. */
export function eruptHeight(age: number, ticksLeft: number): number {
  const up = age >= 4 ? 1 : [0.45, 0.8, 1.06, 1.03][Math.max(0, age)]!;
  return up * Math.min(1, Math.max(0.05, ticksLeft / 5));
}

/**
 * A row of ground strikes drawn as one surge running away from the caster: each strike of a cast gets its own picture, size
 * and place, so the row is uneven, leans the way it was cast and builds to its last burst. `height` is game px, `dx` along the
 * cast, `dz` in depth. Looks only: every strike still hits its own box, so keep the art over it (test: fxAnim.test.ts).
 */
export interface BurstLook { name: FxAnimName; height: number; dx: number; dz: number; /** a looping effect (no `phases`): ticks into its loop, so a row is not in step */ offset?: number }
export const PROJECTILE_BURSTS: Readonly<Record<string, readonly BurstLook[]>> = {
  icePillar: [
    { name: 'iceSpike1', height: 70, dx: -4, dz: 6 },
    { name: 'iceSpike2', height: 88, dx: 2, dz: -7 },
    { name: 'iceSpike3', height: 82, dx: -5, dz: 5 },
    { name: 'iceSpike4', height: 112, dx: -10, dz: -2 },
  ],
  flamePillar: [
    { name: 'flame', height: 82, dx: 0, dz: 5, offset: 0 },
    { name: 'flame', height: 102, dx: 3, dz: -6, offset: 4 },
    { name: 'flame', height: 90, dx: -3, dz: 4, offset: 1 },
    { name: 'flame', height: 112, dx: 0, dz: -2, offset: 7 },
  ],
  thorn: [
    { name: 'thorn1', height: 40, dx: -2, dz: 6 },
    { name: 'thorn2', height: 44, dx: 3, dz: -8 },
    { name: 'thorn3', height: 42, dx: -3, dz: 7 },
    { name: 'thorn4', height: 46, dx: 2, dz: -4 },
    { name: 'thorn1', height: 46, dx: -3, dz: 3 },
  ],
  iceWall: [{ name: 'iceWall', height: 104, dx: 2, dz: 0 }],
};

/** A crack racing along the floor (Fault Line): slabs burst up at fixed spots as it passes and crumble behind it. */
export const PROJECTILE_FISSURES: Readonly<Record<string, readonly BurstLook[]>> = {
  faultLine: [
    { name: 'rock1', height: 34, dx: 0, dz: 4 },
    { name: 'rock2', height: 42, dx: 3, dz: -6 },
    { name: 'rock3', height: 30, dx: -3, dz: 7 },
    { name: 'rock4', height: 46, dx: 2, dz: -2 },
  ],
};
/** Game px between slabs, and ticks each one stands. */
export const FISSURE_STEP = 30, FISSURE_LIFE = 13;
/** Slabs break the floor this far ahead of the projectile's middle: at the front of its hit box. */
const FISSURE_LEAD = 18;

/** The slabs standing now: `k` counts them from the cast, `x` is where, `since` the ticks since the crack reached it. */
export function fissure(p: Pick<Projectile, 'x' | 'vx' | 'age'>): { k: number; x: number; since: number }[] {
  const speed = Math.abs(p.vx), out: { k: number; x: number; since: number }[] = [];
  if (speed === 0) return out;
  const start = p.x - p.vx * p.age;
  for (let k = Math.floor((p.age * speed + FISSURE_LEAD) / FISSURE_STEP); k >= 0; k--) {
    const since = Math.floor(p.age - (k * FISSURE_STEP - FISSURE_LEAD) / speed);
    if (since >= FISSURE_LIFE) break;
    out.push({ k, x: start + Math.sign(p.vx) * k * FISSURE_STEP, since });
  }
  return out;
}

/** Which strike of its cast `p` is (0 = nearest the caster): a cast's projectiles are spawned together with ids in a row. */
export function castIndex(all: readonly Projectile[], p: Projectile): number {
  let i = 0;
  while (all.some((q) => q.id === p.id - i - 1 && q.ownerId === p.ownerId && q.defKey === p.defKey && q.age === p.age)) i++;
  return i;
}

/** Ticks between glints on a burst that stands a long time (Ice Wall). */
const GLINT_EVERY = 50;

/** Frame of a burst: tips in the floor while it waits, a thrust as it arms, held with a glint, shattering over its last ticks. */
export function burstFrame(phases: { thrust: number; hold: number; shatter: number }, armedFor: number, ticksLeft: number): number {
  const { thrust, hold, shatter } = phases;
  if (armedFor < 0) return 0;
  if (ticksLeft < shatter) return thrust + hold + (shatter - 1 - Math.max(0, ticksLeft));
  if (armedFor < thrust - 1) return 1 + armedFor; // it hits as soon as it arms, so it is mostly out on that very tick
  const t = armedFor - (thrust - 1);
  return thrust + (t % GLINT_EVERY < hold ? t % GLINT_EVERY : 0);
}

/** Sheet frame at `ticks` sim ticks into the loop. */
export function fxAnimFrame(a: FxAnim, ticks: number): number {
  return Math.floor((Math.max(0, ticks) * a.fps) / TICK_HZ) % a.frames;
}

/** Scale that draws the body `height` game px tall. */
export const fxAnimScale = (a: FxAnim, height: number): number => height / a.body[3]!;

/** Origin (0..1 of the cell) at the bottom centre of the body: where the effect stands on the ground. */
export const fxAnimOrigin = (a: FxAnim): [number, number] => [(a.body[0]! + a.body[2]! / 2) / a.cell[0]!, (a.body[1]! + a.body[3]!) / a.cell[1]!];

/** The sheet is loaded and sprites are on; otherwise the caller keeps its code shape. */
export const hasFxAnim = (scene: Phaser.Scene, name: FxAnimName): boolean => !spritesDisabled() && scene.textures.exists(fxAnimKey(name));

/** Show `name` at `ticks`, standing on (x, groundY). The art faces right; `flip` mirrors it about the body's middle. */
export function placeFxAnim(img: Phaser.GameObjects.Image, name: FxAnimName, ticks: number, x: number, groundY: number, height: number, flip = false): Phaser.GameObjects.Image {
  return placeFxFrame(img, name, fxAnimFrame(FX_ANIMS[name], ticks), x, groundY, height, flip);
}

/** The same, for a given sheet frame. */
export function placeFxFrame(img: Phaser.GameObjects.Image, name: FxAnimName, frame: number, x: number, groundY: number, height: number, flip = false): Phaser.GameObjects.Image {
  const a = FX_ANIMS[name], [ox, oy] = fxAnimOrigin(a), k = fxAnimScale(a, height);
  return img.setTexture(fxAnimKey(name), frame).setOrigin(ox, oy).setPosition(x, groundY).setScale(flip ? -k : k, k).setVisible(true);
}

/** Queue every effect sheet (call from preload). */
export function preloadFxAnims(scene: Phaser.Scene): void {
  for (const [name, a] of Object.entries(FX_ANIMS) as [FxAnimName, FxAnim][]) {
    const url = urls[`../../../assets/fxanim/${name}.png`];
    if (!url) throw new Error(`effect ${name}: missing assets/fxanim/${name}.png`);
    if (!scene.textures.exists(fxAnimKey(name))) scene.load.spritesheet(fxAnimKey(name), url, { frameWidth: a.cell[0]!, frameHeight: a.cell[1]! });
  }
}
