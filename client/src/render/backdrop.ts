// Stage backdrops: parallax image layers drawn behind the fight. Client-only art data (data/backdrops/<stage>.json,
// built by tools/build_stage_pixellab.py); the sim's StageDef is untouched, so dataVersion and the netcode hash do not change.
import type Phaser from 'phaser';
import { SCREEN_W } from './camera';
import { RES } from './resolution';

export interface BackdropLayer {
  image: string;
  /** parallax factor: 1 moves with the fighters, 0 is fixed to the screen */ scroll: number;
  /** world y of the layer's bottom edge */ y: number;
  /** world x of the left edge (default: centred on the stage); for scroll 0, the screen x of the centre */ x?: number;
  /** tile horizontally across the whole view */ repeat?: boolean;
  /** stretch to width x height (a gradient strip) */ stretch?: boolean; width?: number; height?: number;
  /** lightning: hidden, with one soft flash about every this many seconds (never with "reduce motion" on) */ flash?: number;
  /** draw scale of a one-off prop (art drawn finer than 1 px per world px) */ scale?: number;
}
export interface BackdropDef { id: string; /** colour under and around the layers */ fill: number; layers: BackdropLayer[] }

/** Structural check of a backdrop file; returns error strings (empty = valid). */
export function backdropErrors(json: unknown): string[] {
  const errors: string[] = [];
  const j = json as Partial<BackdropDef> | null;
  if (!j || typeof j !== 'object') return ['backdrop: expected object'];
  if (typeof j.id !== 'string') errors.push('id: expected string');
  if (typeof j.fill !== 'number') errors.push('fill: expected number');
  if (!Array.isArray(j.layers) || j.layers.length === 0) return [...errors, 'layers: expected non-empty array'];
  j.layers.forEach((l, i) => {
    const p = `layers[${i}]`;
    if (typeof l.image !== 'string') errors.push(`${p}.image: expected string`);
    if (typeof l.scroll !== 'number' || l.scroll < 0 || l.scroll > 2) errors.push(`${p}.scroll: expected 0..2`);
    if (typeof l.y !== 'number') errors.push(`${p}.y: expected number`);
    if (l.scale !== undefined && !(typeof l.scale === 'number' && l.scale > 0)) errors.push(`${p}.scale: expected a positive number`);
    if (l.flash !== undefined && !(typeof l.flash === 'number' && l.flash >= 5)) errors.push(`${p}.flash: expected at least 5 seconds`);
    if (l.stretch && (typeof l.width !== 'number' || typeof l.height !== 'number')) errors.push(`${p}: stretch needs width and height`);
  });
  return errors;
}

const backdropJson = import.meta.glob<BackdropDef>('../../../data/backdrops/*.json', { eager: true, import: 'default' });
const imageUrls = import.meta.glob<string>('../../../assets/stages/*/*.png', { eager: true, query: '?url', import: 'default' });
const thumbUrls = import.meta.glob<string>('../../../assets/stages/*/thumb.jpg', { eager: true, query: '?url', import: 'default' });

/** Texture key of a stage's select-screen thumbnail (built by tools/build_stage_pixellab.py); loaded by preloadBackdrops. */
export const thumbKey = (stageId: string) => `stage-thumb:${stageId}`;

export const BACKDROPS: ReadonlyMap<string, BackdropDef> = new Map(
  Object.values(backdropJson).map((j) => {
    const errs = backdropErrors(j);
    if (errs.length) throw new Error(`invalid backdrop ${(j as { id?: string }).id}: ${errs.join('; ')}`);
    return [j.id, j];
  }),
);

export const stageTexKey = (stageId: string, image: string) => `stage:${stageId}:${image}`;

/** Queue every backdrop image (call from preload). */
export function preloadBackdrops(scene: Phaser.Scene): void {
  for (const b of BACKDROPS.values()) {
    for (const l of b.layers) {
      const url = imageUrls[`../../../assets/stages/${b.id}/${l.image}.png`];
      if (!url) throw new Error(`backdrop ${b.id}: missing image ${l.image}.png (run tools/build_stage_pixellab.py)`);
      if (!scene.textures.exists(stageTexKey(b.id, l.image))) scene.load.image(stageTexKey(b.id, l.image), url);
    }
    const thumb = thumbUrls[`../../../assets/stages/${b.id}/thumb.jpg`];
    if (thumb && !scene.textures.exists(thumbKey(b.id))) scene.load.image(thumbKey(b.id), thumb);
  }
}

/** How far past the stage a tiled layer reaches, so a zoomed-out camera never sees its end. */
const TILE_REACH = 4000;

/** One soft pulse every `seconds`: far below the 3 flashes per second that can harm light-sensitive players. */
function flashNowAndThen(scene: Phaser.Scene, img: Phaser.GameObjects.Image, seconds: number): void {
  img.setAlpha(0);
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const ms = seconds * 1000;
  const tween = scene.tweens.add({ targets: img, alpha: 0.6, duration: 120, hold: 80, yoyo: true, repeat: -1, delay: ms / 2, repeatDelay: ms });
  img.once('destroy', () => tween.remove());
}

/** Create the layers for `stageId` (depths below every fight object). Returns [] when it has no backdrop or its art is not loaded. */
export function createBackdrop(scene: Phaser.Scene, stageId: string, stageWidth: number): Phaser.GameObjects.GameObject[] {
  const b = BACKDROPS.get(stageId);
  if (!b || !b.layers.every((l) => scene.textures.exists(stageTexKey(b.id, l.image)))) return [];
  return b.layers.map((l, i) => {
    const key = stageTexKey(b.id, l.image);
    // a parallax layer sits relative to the camera's centre, which is RES times further from the left edge on a RES canvas:
    // shift it so it lands where it does at RES 1 (layers that scroll with the stage, scroll 1, need nothing)
    const px = (SCREEN_W / 2) * (1 - l.scroll) * (RES - 1);
    const depth = -100 + i;
    if (l.stretch) {
      return scene.add.image((l.x ?? stageWidth / 2) + px, l.y, key).setOrigin(0.5, 1).setDisplaySize(l.width!, l.height!)
        .setScrollFactor(l.scroll, 1).setDepth(depth);
    }
    if (l.repeat) {
      const src = scene.textures.get(key).getSourceImage();
      return scene.add.tileSprite(stageWidth / 2 + px, l.y, stageWidth + 2 * TILE_REACH, src.height, key).setOrigin(0.5, 1)
        .setScrollFactor(l.scroll, 1).setDepth(depth);
    }
    const img = scene.add.image((l.x ?? stageWidth / 2) + px, l.y, key).setOrigin(l.x === undefined ? 0.5 : 0, 1);
    if (l.flash) flashNowAndThen(scene, img, l.flash);
    return img.setScale(l.scale ?? 1).setScrollFactor(l.scroll, 1).setDepth(depth);
  });
}

/** Fill colour for the void around a stage (backdrop fill, else the stage's own ground colour). */
export const backdropFill = (stageId: string, fallback: number): number => BACKDROPS.get(stageId)?.fill ?? fallback;
