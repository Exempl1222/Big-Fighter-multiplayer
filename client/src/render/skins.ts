import type Phaser from 'phaser';
import { validateSkin, type SkinDef } from '@bf/shared';
import { RIG } from '../roster';
import { preloadBackdrops } from './backdrop';
import { preloadFrames } from './frames';
import { preloadItems } from './itemArt';
import { preloadFxAnims } from './fxAnim';

// Built by tools/build_skins.py from the vendored Kenney Toon Characters 1 parts (CC0, see assets/LICENSES.md).
const skinJson = import.meta.glob<SkinDef>('../../../data/skins/*.json', { eager: true, import: 'default' });
const imageUrls = import.meta.glob<string>('../../../assets/characters/*/*.png', { eager: true, query: '?url', import: 'default' });

/** Fighter id -> validated skin. A fighter without one keeps the shape rig. */
export const SKINS: ReadonlyMap<string, SkinDef> = new Map(
  Object.values(skinJson).map((j) => {
    const r = validateSkin(j, RIG);
    if (!r.ok) throw new Error(`invalid skin ${(j as { id?: string }).id}: ${r.errors.join('; ')}`);
    return [r.value.id, r.value];
  }),
);

export const skinFor = (fighterId: string): SkinDef | null => SKINS.get(fighterId) ?? null;

export const skinTextureKey = (skin: SkinDef, image: string): string => `skin:${skin.id}:${image}`;

/** Queue every skin image on `scene`'s loader (call from preload). Textures are global, so once is enough. */
export function preloadSkins(scene: Phaser.Scene): void {
  for (const skin of SKINS.values()) {
    for (const image of new Set([...Object.values(skin.parts).map((p) => p.image), ...(skin.gear ?? []).map((g) => g.image)])) {
      const key = skinTextureKey(skin, image);
      const url = imageUrls[`../../../assets/characters/${skin.id}/${image}.png`];
      if (!url) throw new Error(`skin ${skin.id}: missing image ${image}.png`);
      if (!scene.textures.exists(key)) scene.load.image(key, url);
    }
  }
}

// Effect sprites. Particles, impacts and the aura bits are PixelLab art in greys, tinted per use (tools/build_fx_pixellab.py);
// the rest are the older CC0 sprites (tools/build_fx2.py), used only when the pixel sheets are missing.
const fxUrls = import.meta.glob<string>('../../../assets/fx/*.png', { eager: true, query: '?url', import: 'default' });

export type FxSprite = 'burst' | 'ring' | 'smoke' | 'flame' | 'frost' | 'leaf' | 'spark' | 'glow' | 'wisp' | 'rune' | 'drop' | 'square' | 'rock' | 'note' | 'shade'
  /** second batch (tools/build_fx2.py): CC0 sprites for signature moves */ | 'twirl' | 'zap' | 'claws' | 'fire_ring' | 'fire_burst' | 'fire_flame' | 'wave' | 'circle' | 'slash' | 'crescent' | 'lunge';
export const fxKey = (name: FxSprite): string => `fx:${name}`;

/** Queue every skin image and effect sprite on `scene`'s loader (call from preload). Textures are global, so once is enough. */
export function preloadArt(scene: Phaser.Scene): void {
  preloadSkins(scene);
  preloadFrames(scene);
  preloadBackdrops(scene);
  preloadItems(scene);
  preloadFxAnims(scene);
  for (const [path, url] of Object.entries(fxUrls)) {
    const key = `fx:${path.slice(path.lastIndexOf('/') + 1, -'.png'.length)}`;
    if (!scene.textures.exists(key)) scene.load.image(key, url);
  }
}
