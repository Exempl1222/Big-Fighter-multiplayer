import Phaser from 'phaser';
import type { Fighter } from '@bf/shared';
import { ICON_PX, ICON_STEP, iconsCovered, statusIcons, type BodyBox } from './statusIcons';
import { statusVisual, type StatusVisual } from './visuals';
import { FX_ANIMS, fxAnimKey, hasFxAnim, placeFxAnim, placeFxFrame, type FxAnimName } from './fxAnim';

export const BODY_H = 90;
/** Over the floor and shadows, behind every fighter. */
const UNDER_ALL = -0.4;
/** Ice height as a multiple of the body's: peaks clear the head, and the clear window is as wide as a fighter. */
const ICE_HEIGHT = 1.38;

/** Overlay effects for one fighter (bubble, stone plates, embers, stars, vines, silence ring). Tint and alpha are applied by RigView.setLook. */
export class StatusView {
  readonly gfx: Phaser.GameObjects.Graphics;

  /** the ice a frozen fighter stands in: solid behind them, clear in front (null when not loaded: the code slab is drawn) */
  private readonly ice: readonly [back: Phaser.GameObjects.Image, front: Phaser.GameObjects.Image] | null;

  constructor(scene: Phaser.Scene) {
    this.gfx = scene.add.graphics();
    const layer = (name: 'iceBack' | 'iceFront') => scene.add.image(0, 0, fxAnimKey(name)).setVisible(false);
    this.ice = hasFxAnim(scene, 'iceFront') ? [layer('iceBack'), layer('iceFront')] : null;
    if (hasFxAnim(scene, 'mark')) for (let i = 0; i < 24; i++) this.pool.push(scene.add.image(0, 0, fxAnimKey('mark')).setVisible(false));
  }

  /** pixel art for every other status, drawn from a fixed pool (0 = not loaded: the code shapes are drawn) */
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  /** the element that snared this fighter: shadow grips with tendrils, the forest with vines */
  boundBy = '';
  /** the icon row is under the feet, out of another fighter's way */
  private tucked = false;

  objects(): Phaser.GameObjects.GameObject[] { return [this.gfx, ...(this.ice ?? []), ...this.pool]; }

  /** The next pooled picture, standing on (x, y) and `height` game px tall. */
  private art(name: FxAnimName, x: number, y: number, height: number, depth: number, alpha: number, frame = 0): Phaser.GameObjects.Image | null {
    const img = this.pool[this.used++];
    return img ? placeFxFrame(img, name, frame % FX_ANIMS[name].frames, x, y, height).setDepth(depth).setAlpha(alpha).setAngle(0).clearTint() : null;
  }

  /** Every status but ice, as pixel art. Things that circle the body pass behind it on the far side. */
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
    const v = statusVisual(f.statuses, tick);
    const g = this.gfx.clear().setPosition(sx, sy).setDepth(f.z + 0.5).setAlpha(alpha);
    const h = BODY_H * f.def.rigScale;
    const w = 44 * f.def.rigScale;
    for (const img of this.ice ?? []) img.setVisible(false);
    if (v.ice && this.ice) {
      placeFxAnim(this.ice[0], 'iceBack', tick, sx, sy + 5, h * ICE_HEIGHT).setDepth(f.z - 0.02).setAlpha(alpha);
      placeFxAnim(this.ice[1], 'iceFront', tick, sx, sy + 5, h * ICE_HEIGHT).setDepth(f.z + 0.49).setAlpha(alpha);
    } else if (v.ice) { // ice block: pale translucent slab with bright edges and a glint
      const bw = w * 1.5, bh = h * 1.1;
      g.fillStyle(0xbfe6ff, 0.35).fillRect(-bw / 2, -bh, bw, bh);
      g.lineStyle(2, 0xeaf8ff, 0.9).strokeRect(-bw / 2, -bh, bw, bh);
      g.lineStyle(2, 0xffffff, 0.6).lineBetween(-bw * 0.3, -bh * 0.85, -bw * 0.1, -bh * 0.55).lineBetween(bw * 0.15, -bh * 0.4, bw * 0.3, -bh * 0.2);
    }
    if (this.pool.length) {
      this.used = 0;
      this.drawArt(f, v, tick, sx, sy, feetY, alpha, others, tagged);
      for (let i = this.used; i < this.pool.length; i++) this.pool[i]!.setVisible(false);
      return;
    }
    if (v.bubble) {
      const a = f.def.theme.accent;
      g.fillStyle(a, 0.18).fillEllipse(0, -h / 2, w * 1.6, h * 1.15);
      g.lineStyle(2, a, 0.7).strokeEllipse(0, -h / 2, w * 1.6, h * 1.15);
      g.fillStyle(0xffffff, 0.35).fillEllipse(-w * 0.4, -h * 0.75, 8, 14);
    }
    if (v.stone) { // armor stance: rocky plates around the body
      const a = (tick * 0.04) % (Math.PI * 2);
      for (let i = 0; i < 6; i++) {
        const t = a + (i * Math.PI) / 3;
        const px = Math.cos(t) * w * 0.7, py = -h / 2 + Math.sin(t) * h * 0.45;
        g.fillStyle(0x8a7a5c, 0.85).lineStyle(1, 0x4a3f2c, 1);
        g.beginPath().moveTo(px - 5, py + 3).lineTo(px - 2, py - 5).lineTo(px + 5, py - 3).lineTo(px + 4, py + 4).closePath().fillPath().strokePath();
      }
    }
    if (v.embers) {
      for (let i = 0; i < 6; i++) {
        const life = (tick * 0.07 + i / 6) % 1;
        const px = Math.sin(i * 2.3 + tick * 0.05) * w * 0.5 + Math.sin(life * 6 + i) * 4;
        g.fillStyle(i % 2 ? 0xff8a2b : 0xffd27a, 1 - life).fillCircle(px, -life * h, 2.5 - life);
      }
    }
    if (v.stars) {
      for (let i = 0; i < 3; i++) {
        const a = tick * 0.15 + (i * Math.PI * 2) / 3;
        star(g, Math.cos(a) * 18, -h - 6 + Math.sin(a) * 5, 5);
      }
    }
    if (v.vines) {
      g.lineStyle(3, 0x3f9a3a, 1);
      for (const dx of [-16, -5, 7, 17]) {
        g.beginPath().moveTo(dx, 2);
        g.lineTo(dx + 4, -6).lineTo(dx - 3, -14).lineTo(dx + 3, -22).strokePath();
        g.fillStyle(0x6fcf5a, 1).fillCircle(dx + 3, -22, 2.5);
      }
    }
    if (v.marked) { // Night Mark: a dark sigil (ringed, slashed eye) floating over the head
      const cy = -h - 18 + Math.sin(tick * 0.1) * 2;
      g.fillStyle(0x1a1228, 0.85).fillCircle(0, cy, 9);
      g.lineStyle(2, 0x9c7bd6, 1).strokeCircle(0, cy, 9);
      g.lineStyle(2, 0xd9b8ff, 1).lineBetween(-6, cy + 6, 6, cy - 6).lineBetween(-2, cy + 7, 8, cy - 3);
    }
    if (v.steam) { // hasted: steam puffs rising off the gears
      for (let i = 0; i < 4; i++) {
        const life = (tick * 0.09 + i / 4) % 1;
        g.fillStyle(0xf2f2e6, 0.55 * (1 - life)).fillCircle(Math.sin(i * 3.1) * w * 0.5, -h * 0.4 - life * h * 0.5, 3 + life * 4);
      }
    }
    if (v.ward) { // Sample ward: pink and cyan glitch blocks orbit the body, snapping to new spots, plus a faint frame
      g.lineStyle(2.5, 0x6ff0e6, 0.55 + 0.3 * Math.sin(tick * 0.3)).strokeRect(-w * 0.85, -h * 1.05, w * 1.7, h * 1.1);
      const seed = Math.floor(tick / 3);
      for (let i = 0; i < 6; i++) {
        const a = tick * 0.08 + (i * Math.PI) / 3;
        const jx = ((seed * 7 + i * 13) % 5) - 2;
        const px = Math.cos(a) * w * 0.85 + jx, py = -h / 2 + Math.sin(a) * h * 0.5;
        g.fillStyle(i % 2 ? 0xff3fd0 : 0x6ff0e6, 1).fillRect(px - 6, py - 3, 12, 6);
      }
    }
    if (v.muted) { // crossed-out ring above the head: specials locked
      const cy = -h - (v.stars ? 20 : 10), r = 7;
      g.lineStyle(2.5, 0xb9a6e0, 1).strokeCircle(0, cy, r);
      g.lineBetween(-r * 0.7, cy - r * 0.7, r * 0.7, cy + r * 0.7);
    }
  }

  destroy(): void {
    this.gfx.destroy();
    for (const img of [...(this.ice ?? []), ...this.pool]) img.destroy();
  }
}

function star(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number): void {
  g.fillStyle(0xffe84a, 1).lineStyle(1, 0xb59a00, 1).beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath().fillPath().strokePath();
}
