// Loads every picture the game draws (PixelLab art, built by the tools/build_*_pixellab.py and build_items.py).
import type Phaser from 'phaser';
import { preloadBackdrops } from './backdrop';
import { preloadFrames } from './frames';
import { preloadItems } from './itemArt';
import { preloadFxAnims } from './fxAnim';

/** Particles, impacts and the bits of an aura: drawn in greys and tinted per use (tools/build_fx_pixellab.py). */
export type FxSprite = 'burst' | 'ring' | 'smoke' | 'flame' | 'frost' | 'leaf' | 'spark' | 'glow' | 'wisp' | 'rune' | 'drop' | 'square' | 'rock' | 'note' | 'shade';
const fxUrls = import.meta.glob<string>('../../../assets/fx/{burst,ring,smoke,flame,frost,leaf,spark,glow,wisp,rune,drop,square,rock,note,shade}.png', { eager: true, query: '?url', import: 'default' });
export const fxKey = (name: FxSprite): string => `fx:${name}`;

/** Queue every fighter, stage, item and effect image on `scene`'s loader (call from preload). Textures are global, so once is enough. */
export function preloadArt(scene: Phaser.Scene): void {
  preloadFrames(scene);
  preloadBackdrops(scene);
  preloadItems(scene);
  preloadFxAnims(scene);
  for (const [path, url] of Object.entries(fxUrls)) {
    const key = `fx:${path.slice(path.lastIndexOf('/') + 1, -'.png'.length)}`;
    if (!scene.textures.exists(key)) scene.load.image(key, url);
  }
}
