// Menu portraits: a waist-up crop of the fighter's in-game idle sprite, so the menus always match the current art.
import type Phaser from 'phaser';
import { frameTextureKey, framesFor, type FrameImage } from './frames';

/** Phaser.Textures.FilterMode.NEAREST (Phaser itself cannot load in the unit tests) */
const NEAREST = 1;

/** The part of idle frame `f` a `w` x `h` window shows, frame px: from `top` rows down the figure, centred on it, or on its feet anchor when it is wider than the window. */
export function portraitCrop(f: FrameImage, w: number, h: number, top = 0): { x: number; y: number; w: number; h: number } {
  const [fw, fh] = f.size;
  const x = fw <= w ? 0 : Math.round(Math.min(Math.max(f.anchor[0] - w / 2, 0), fw - w));
  return { x, y: top, w: Math.min(fw, w), h: Math.min(fh - top, h) };
}

/** Draws a fighter's portrait at the art's own size, filling the window with its top left at (x, y); returns the image. */
export function addPortrait(scene: Phaser.Scene, defId: string, x: number, y: number, w: number, h: number, top = 0): Phaser.GameObjects.Image {
  const set = framesFor(defId)!, pose = set.poses['idle']!; // every pickable fighter has one (client/test/portrait.test.ts)
  const f = set.frames[pose.cycle?.frames[0] ?? pose.frame]!;
  const c = portraitCrop(f, w, h, top), art = frameTextureKey(set, f.image), key = `portrait:${art}`;
  // its own texture, so the sharp pixel filter does not change how the sprite is drawn in a match
  if (!scene.textures.exists(key)) scene.textures.addImage(key, scene.textures.get(art).getSourceImage() as HTMLImageElement)!.setFilter(NEAREST);
  return scene.add.image(x + Math.round((w - c.w) / 2) - c.x, y - c.y, key).setOrigin(0, 0).setCrop(c.x, c.y, c.w, c.h);
}
