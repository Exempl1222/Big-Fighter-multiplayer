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
export type BurstName = Extract<FxAnimName, `iceSpike${number}`>;

const urls = import.meta.glob<string>('../../../assets/fxanim/*.png', { eager: true, query: '?url', import: 'default' });
export const fxAnimKey = (name: FxAnimName): string => `fxanim:${name}`;

/** Projectiles (by defKey) drawn by an animated effect instead of the code shape in ProjectileView. */
export const PROJECTILE_ANIMS: Readonly<Record<string, FxAnimName>> = { tidalWave: 'wave', tornado: 'tornado' };

/**
 * A row of ground strikes drawn as one surge running away from the caster: each strike of a cast gets its own picture, size
 * and place, so the row is uneven, leans the way it was cast and builds to its last burst. `height` is game px, `dx` along the
 * cast, `dz` in depth. Looks only: every strike still hits its own box, so keep the art over it (test: fxAnim.test.ts).
 */
export interface BurstLook { name: BurstName; height: number; dx: number; dz: number }
export const PROJECTILE_BURSTS: Readonly<Record<string, readonly BurstLook[]>> = {
  icePillar: [
    { name: 'iceSpike1', height: 70, dx: -4, dz: 6 },
    { name: 'iceSpike2', height: 88, dx: 2, dz: -7 },
    { name: 'iceSpike3', height: 82, dx: -5, dz: 5 },
    { name: 'iceSpike4', height: 112, dx: -10, dz: -2 },
  ],
};

/** Which strike of its cast `p` is (0 = nearest the caster): a cast's projectiles are spawned together with ids in a row. */
export function castIndex(all: readonly Projectile[], p: Projectile): number {
  let i = 0;
  while (all.some((q) => q.id === p.id - i - 1 && q.ownerId === p.ownerId && q.defKey === p.defKey && q.age === p.age)) i++;
  return i;
}

/** Frame of a burst: tips in the floor while it waits, a thrust as it arms, held with a glint, shattering over its last ticks. */
export function burstFrame(phases: { thrust: number; hold: number; shatter: number }, armedFor: number, ticksLeft: number): number {
  const { thrust, hold, shatter } = phases;
  if (armedFor < 0) return 0;
  if (ticksLeft < shatter) return thrust + hold + (shatter - 1 - Math.max(0, ticksLeft));
  if (armedFor < thrust - 1) return 1 + armedFor; // it hits as soon as it arms, so it is mostly out on that very tick
  const t = armedFor - (thrust - 1);
  return thrust + (t < hold ? t : 0);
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
