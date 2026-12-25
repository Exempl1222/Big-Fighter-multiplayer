import type Phaser from 'phaser';
import { ITEM_SPECS, itemHealth, type Item, type ItemKind } from '@bf/shared';

// Item sprites, built by tools/build_items.py from PixelLab art (assets/vendor/pixellab-items). Looks only: hit boxes live in ITEM_SPECS.
const urls = import.meta.glob<string>('../../../assets/items/*.png', { eager: true, query: '?url', import: 'default' });

/** Every built image name (`crate`, `crate_1`, ...). */
export const ITEM_IMAGES: ReadonlySet<string> = new Set(Object.keys(urls).map((p) => p.slice(p.lastIndexOf('/') + 1, -'.png'.length)));

/** Drawn length of each item's longer side, in game px (a little larger than its hit box, for readability). */
const ITEM_LENGTH: Readonly<Record<ItemKind, number>> = {
  crate: 31, barrel: 44, rock: 23, ball: 26, shuriken: 26, net: 29, sword: 62, spear: 88, boomerang: 29, potion: 30, beer: 28, milk: 31, scroll: 39,
};

/** Items drawn in the leading hand: weapons, and the thrown ones light enough for one hand (crates and barrels go overhead). */
export type HeldKind = 'sword' | 'spear' | 'boomerang' | 'rock' | 'ball' | 'shuriken' | 'net';
/** Where the hand holds each, as a fraction of its image (weapons point right). */
export const ITEM_GRIP: Readonly<Record<HeldKind, readonly [number, number]>> = {
  sword: [0.18, 0.5], spear: [0.4, 0.37], boomerang: [0.1, 0.85], rock: [0.5, 0.6], ball: [0.5, 0.65], shuriken: [0.5, 0.5], net: [0.45, 0.15],
};
export const isHeldKind = (k: ItemKind | null): k is HeldKind => k !== null && k in ITEM_GRIP;
/** Light thrown items stay upright in the hand and keep their floor size; weapons turn with the grip and scale with the fighter. */
export const isUpright = (k: HeldKind): boolean => ITEM_SPECS[k].use === 'throw';

/** Wear shown on an item: 0 none, 1 cracked (half its durability used), 2 badly cracked (three quarters). */
export function crackLevel(c: Item): 0 | 1 | 2 {
  const h = itemHealth(c);
  return h <= 0.25 ? 2 : h <= 0.5 ? 1 : 0;
}

/** Image name for an item at a wear level. */
export const itemImage = (kind: ItemKind, crack: 0 | 1 | 2): string => (crack ? `${kind}_${crack}` : kind);
export const itemKey = (kind: ItemKind, crack: 0 | 1 | 2 = 0): string => `item:${itemImage(kind, crack)}`;

/** Scale that draws `img` (showing `kind`) at its game size. */
export const itemScale = (img: Phaser.GameObjects.Image, kind: ItemKind): number => ITEM_LENGTH[kind] / Math.max(img.width, img.height);

/** Queue every item image (call from preload). */
export function preloadItems(scene: Phaser.Scene): void {
  for (const [path, url] of Object.entries(urls)) {
    const key = `item:${path.slice(path.lastIndexOf('/') + 1, -'.png'.length)}`;
    if (!scene.textures.exists(key)) scene.load.image(key, url);
  }
}

/** Thrown items that spin in flight (degrees per tick of flight). */
export const ITEM_SPIN: Partial<Record<ItemKind, number>> = { shuriken: 40, boomerang: 30, rock: 12, ball: 15, crate: 6, barrel: 5 };
