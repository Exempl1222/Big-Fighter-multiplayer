// Sprite layer for signature moves: maps projectile keys, swoosh moves and events to the CC0 effect sprites in assets/fx.
// The tables are pure data (testable); the code shapes in ProjectileView / elementDraw stay as the fallback when a texture is missing.
import Phaser from 'phaser';
import type { Swoosh } from './elementFx';
import type { FxSprite } from './skins';
import { fxKey } from './skins';

/** How a projectile's sprite is laid out. `floor`: one flattened disc on the ground; `stack`: flattened discs up its height; `body`: one upright image at its centre. */
export interface ProjectileSprite {
  tex: FxSprite;
  layout: 'floor' | 'stack' | 'body';
  /** fixed tint, or null = keep the sprite's own colours */ tint: number | null;
  alpha: number;
  /** spin in radians per sim tick (stack layers alternate direction) */ spin: number;
  /** vertical squash of a flat disc (floor / stack) */ flatten: number;
  /** width as a multiple of def.w */ widthMul: number;
  /** stack: number of discs */ layers?: number;
  /** also draw the code shape (on top of / under the sprite) instead of replacing it */ keepShape: boolean;
  /** additive blending (glowing things) */ add: boolean;
}

/** Keyed by the projectile's defKey (the key in the character's `projectiles`). */
export const PROJECTILE_SPRITES: Readonly<Record<string, ProjectileSprite>> = {
  // Morrow's Glyph Trap: an arcane summoning circle turning on the floor
  glyph: { tex: 'circle', layout: 'floor', tint: 0x5a2fd0, alpha: 1, spin: 0.03, flatten: 0.7, widthMul: 1.0, keepShape: true, add: false },
  // Kael's Tornado: flattened swirls stacked up the funnel
  tornado: { tex: 'twirl', layout: 'stack', tint: 0xa9c9d6, alpha: 0.75, spin: 0.35, flatten: 0.4, widthMul: 1.1, layers: 5, keepShape: true, add: false },
  // Tide's Tidal Wave: tried the CC0 wave sprite; it read as a green blob next to the code droplet, so the droplet stays
};

export const projectileSprite = (defKey: string): ProjectileSprite | undefined => PROJECTILE_SPRITES[defKey];

/** Sprites drawn over an active hitbox, keyed by move id (area fire) or swoosh shape. */
export type SwooshSprite = { tex: FxSprite; tint: number | null; alpha: number; add: boolean };
export const CUT_SPRITE: SwooshSprite = { tex: 'lunge', tint: 0xf2f6fa, alpha: 0.95, add: true };

/** Area attacks (a swoosh with a depth reach) that get a floor sprite instead of the code footprint's flames: keyed by element. */
export const AREA_SPRITES: Readonly<Record<string, SwooshSprite>> = {
  fire: { tex: 'fire_ring', tint: 0x3ddc84, alpha: 0.95, add: false },
};

/** `?fx=code` switches every sprite off (the before/after sheet, and a debugging aid). */
export const spritesDisabled = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('fx') === 'code';

/** Textures that all of the above need; used to decide when the code shapes must stay. */
export const hasFx = (scene: Phaser.Scene, tex: FxSprite): boolean => !spritesDisabled() && scene.textures.exists(fxKey(tex));

/** Reused images drawn fresh every frame (swooshes): `begin`, then `get` per sprite, then `end` hides the rest. */
export class SpritePool {
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private n = 0;
  constructor(private readonly scene: Phaser.Scene, private readonly depth: number, private readonly hide: (o: Phaser.GameObjects.GameObject) => void) {}

  begin(): void { this.n = 0; }

  get(tex: FxSprite, add: boolean): Phaser.GameObjects.Image {
    let o = this.pool[this.n];
    if (!o) {
      o = this.scene.add.image(0, 0, fxKey(tex)).setDepth(this.depth);
      this.hide(o);
      this.pool.push(o);
    }
    this.n++;
    return o.setTexture(fxKey(tex)).setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL).setVisible(true).clearTint().setAlpha(1).setAngle(0).setFlipX(false).setScale(1);
  }

  end(): void { for (let i = this.n; i < this.pool.length; i++) this.pool[i]!.setVisible(false); }

  destroy(): void { for (const o of this.pool) o.destroy(); this.pool.length = 0; }
}

type Project = (x: number, y: number, z: number) => [number, number];

/** Draws the sprite for a swoosh (charged cut, fire area) into `pool`; true when it did, so the code shape can be skipped. */
export function drawSwooshSprite(scene: Phaser.Scene, pool: SpritePool, s: Swoosh, element: string, project: Project): boolean {
  const [l, top] = project(s.x0, s.y1, s.z);
  const [r, bot] = project(s.x1, s.y0, s.z);
  const fade = 0.55 + 0.45 * (1 - s.progress);
  if (s.shape === 'cut' && hasFx(scene, CUT_SPRITE.tex)) {
    const img = pool.get(CUT_SPRITE.tex, CUT_SPRITE.add);
    const w = r - l;
    img.setPosition((l + r) / 2, (top + bot) / 2).setTint(CUT_SPRITE.tint ?? 0xffffff).setAlpha(CUT_SPRITE.alpha * fade).setFlipX(s.facing < 0);
    img.setScale(w / img.width, Math.min(2, Math.max(0.5, (bot - top) / img.height * 0.8)) * (0.7 + 0.3 * s.progress));
    return true;
  }
  const area = AREA_SPRITES[element];
  if (s.zRange !== undefined && area && s.shape === 'flames' && hasFx(scene, area.tex)) {
    const [, zTop] = project(s.x0, 0, s.z - s.zRange);
    const [, zBot] = project(s.x0, 0, s.z + s.zRange);
    const grow = Math.min(1, 0.6 + s.progress);
    const img = pool.get(area.tex, area.add);
    img.setPosition((l + r) / 2, (zTop + zBot) / 2).setAlpha(area.alpha * fade);
    img.setScale(((r - l) * grow * 1.1) / img.width, ((zBot - zTop) * grow * 1.3) / img.height);
    return true;
  }
  return false;
}
