import Phaser from 'phaser';
import type { Fighter } from '@bf/shared';
import { ICON_PX, ICON_STEP, iconsCovered, statusIcons, type BodyBox } from './statusIcons';
import { statusVisual, type StatusVisual } from './visuals';
import { FX_ANIMS, fxAnimKey, placeFxAnim, placeFxFrame, type FxAnimName } from './fxAnim';

export const BODY_H = 90;
/** Over the floor and shadows, behind every fighter. */
const UNDER_ALL = -0.4;
/** Ice height as a multiple of the body's: peaks clear the head, and the clear window is as wide as a fighter. */
const ICE_HEIGHT = 1.38;

/** Pictures one fighter's statuses can need at once: rocks, flames, stars, vines, steam and the icon row. */
const POOL = 24;

/** Overlay effects for one fighter (ice, stone plates, embers, stars, vines, steam, the icon row). Tint and alpha are applied by FighterView.setLook. */
export class StatusView {
  /** the ice a frozen fighter stands in: solid behind them, clear in front */
  private readonly ice: readonly [back: Phaser.GameObjects.Image, front: Phaser.GameObjects.Image];
  /** every other status, drawn from a fixed pool */
  private readonly pool: Phaser.GameObjects.Image[];

  constructor(scene: Phaser.Scene) {
    const layer = (name: FxAnimName) => scene.add.image(0, 0, fxAnimKey(name)).setVisible(false);
    this.ice = [layer('iceBack'), layer('iceFront')];
    this.pool = Array.from({ length: POOL }, () => layer('mark'));
  }

  private used = 0;
  /** the element that snared this fighter: shadow grips with tendrils, the forest with vines */
  boundBy = '';
  /** the icon row is under the feet, out of another fighter's way */
  private tucked = false;

  objects(): Phaser.GameObjects.GameObject[] { return [...this.ice, ...this.pool]; }

  /** The next pooled picture, standing on (x, y) and `height` game px tall. */
  private art(name: FxAnimName, x: number, y: number, height: number, depth: number, alpha: number, frame = 0): Phaser.GameObjects.Image | null {
    const img = this.pool[this.used++];
    return img ? placeFxFrame(img, name, frame % FX_ANIMS[name].frames, x, y, height).setDepth(depth).setAlpha(alpha).setAngle(0).clearTint() : null;
  }

  /** Every status but ice. Things that circle the body pass behind it on the far side. */
  private drawArt(f: Fighter, v: StatusVisual, tick: number, sx: number, floorY: number, sy: number, alpha: number, others: readonly BodyBox[], tagged: boolean): void {
    const s = f.def.rigScale, h = BODY_H * s, w = 44 * s, front = f.z + 0.5, back = f.z - 0.02;
    if (v.stone) {
      for (let i = 0; i < 5; i++) { // slabs of rock circling at uneven heights
        const a = tick * 0.05 + (i * Math.PI * 2) / 5;
        this.art('stonePlate', sx + Math.cos(a) * w * 0.85, sy - h * (0.22 + 0.17 * ((i * 2) % 5)) + Math.sin(a) * 6, (13 + (i % 3) * 3) * s, Math.sin(a) > 0 ? front : back, alpha);
      }
    }
    if (v.embers) {
      for (let i = 0; i < 5; i++) { // licks of fire climbing the body, each at its own point of its climb
        const life = (tick * 0.045 + i * 0.37) % 1;
        this.art('burnFlame', sx + Math.sin(i * 2.3) * w * 0.55, sy - life * h * 0.75, (24 - 14 * life) * s, i % 2 ? front : back, alpha * Math.min(1, (1 - life) * 3))?.setFlipX((tick >> 2) % 2 === i % 2);
      }
    }
    if (v.stars) {
      const over = iconsCovered(f.id, 3, sx, sy - h - 4, others, false); // never on someone standing further back
      for (let i = 0; i < 3; i++) {
        const a = tick * 0.15 + (i * Math.PI * 2) / 3;
        this.art('stunStar', sx + Math.cos(a) * 19 * s, sy - h - 2 + Math.sin(a) * 5, 12, over ? UNDER_ALL : Math.sin(a) > 0 ? front : back, alpha);
      }
    }
    if (v.vines) this.art(this.boundBy === 'shadow' ? 'shadowBind' : 'vines', sx, floorY + 6, (this.boundBy === 'shadow' ? 40 : 32) * s, front, alpha);
    if (v.steam) {
      for (let i = 0; i < 4; i++) {
        const life = (tick * 0.06 + i / 4) % 1;
        this.art('steamPuff', sx - f.facing * (w * 0.3 + life * 14) + Math.sin(i * 3.1) * 8, sy - h * 0.25 - life * h * 0.55, (8 + life * 10) * s, back, alpha * 0.8 * (1 - life));
      }
    }
    // one row of small icons over the head (over the name tag and stars); when another fighter is drawn there, it moves under this one's feet
    const icons = statusIcons(f.statuses, tick), head = sy - Math.max(h + 10, tagged ? f.def.stats.hurtbox.h * s + 34 : 0) - (v.stars ? 14 : 0);
    this.tucked = icons.length > 0 && iconsCovered(f.id, icons.length, sx, head, others, this.tucked);
    const base = this.tucked ? floorY + ICON_PX + 5 : head + Math.round(Math.sin(tick * 0.1) * 1.5);
    icons.forEach(({ name, faint }, i) => this.art(name, sx + (i - (icons.length - 1) / 2) * ICON_STEP, base, ICON_PX, front, alpha * (faint ? 0.35 : 1)));
  }

  /** `sx, sy` is the floor under the fighter on screen, `feetY` its drawn feet (higher in a jump), `others` everyone's drawn bodies. */
  draw(f: Fighter, tick: number, sx: number, sy: number, alpha = 1, feetY = sy, others: readonly BodyBox[] = [], tagged = false): void {
    const v = statusVisual(f.statuses, tick), h = BODY_H * f.def.rigScale;
    for (const img of this.ice) img.setVisible(false);
    if (v.ice) {
      placeFxAnim(this.ice[0], 'iceBack', tick, sx, sy + 5, h * ICE_HEIGHT).setDepth(f.z - 0.02).setAlpha(alpha);
      placeFxAnim(this.ice[1], 'iceFront', tick, sx, sy + 5, h * ICE_HEIGHT).setDepth(f.z + 0.49).setAlpha(alpha);
    }
    this.used = 0;
    this.drawArt(f, v, tick, sx, sy, feetY, alpha, others, tagged);
    for (let i = this.used; i < this.pool.length; i++) this.pool[i]!.setVisible(false);
  }

  destroy(): void {
    for (const img of this.objects()) img.destroy();
  }
}
