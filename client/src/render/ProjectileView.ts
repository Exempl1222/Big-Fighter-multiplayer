import Phaser from 'phaser';
import { Z_HIT_RANGE, type Projectile } from '@bf/shared';
import { projectileVisual } from './visuals';
import { fxKey } from './skins';

type Project = (x: number, y: number, z: number) => [number, number];

/** Ground effects and walls get no halo; everything in flight glows in its element colour. */
const NO_GLOW = new Set(['pool', 'marker', 'slab', 'spike', 'crack', 'tornado']);

/** One Graphics (plus a glow sprite when loaded) per live projectile, keyed by id; destroyed when the id disappears. */
export class ProjectileViews {
  private readonly views = new Map<number, Phaser.GameObjects.Graphics>();
  private readonly glows = new Map<number, Phaser.GameObjects.Image>();

  constructor(private readonly scene: Phaser.Scene, private readonly onCreate: (o: Phaser.GameObjects.GameObject) => void) {}

  update(projectiles: readonly Projectile[], project: Project, shadows: Phaser.GameObjects.Graphics): void {
    const live = new Set<number>();
    for (const p of projectiles) {
      live.add(p.id);
      let g = this.views.get(p.id);
      if (!g) {
        g = this.scene.add.graphics();
        this.views.set(p.id, g);
        this.onCreate(g);
      }
      const vis = projectileVisual(p);
      const [sx, sy] = project(p.x, p.y, p.z);
      const [, gy] = project(p.x, 0, p.z);
      if (vis.shadow) shadows.fillEllipse(sx, gy, Math.max(p.def.w, 16) * 1.2, 8);
      g.clear().setPosition(sx, sy).setDepth(p.z + (vis.shape === 'pool' || vis.shape === 'marker' || vis.shape === 'crack' ? -0.5 : 0.3));
      if (!NO_GLOW.has(vis.shape) && this.scene.textures.exists(fxKey('glow'))) {
        let glow = this.glows.get(p.id);
        if (!glow) {
          glow = this.scene.add.image(0, 0, fxKey('glow')).setBlendMode(Phaser.BlendModes.ADD);
          this.glows.set(p.id, glow);
          this.onCreate(glow);
        }
        const size = Math.max(p.def.w, p.def.h, 16) * 2.6 * (1 + 0.08 * Math.sin(p.age * 0.7));
        glow.setPosition(sx, sy).setDepth(p.z + 0.29).setTint(vis.color).setAlpha(0.55).setScale(size / glow.width);
      }
      draw(g, p, vis.shape, vis.color, vis.trail, gy - sy);
    }
    for (const [id, g] of this.views) {
      if (!live.has(id)) { g.destroy(); this.views.delete(id); }
    }
    for (const [id, g] of this.glows) {
      if (!live.has(id)) { g.destroy(); this.glows.delete(id); }
    }
  }

  destroy(): void {
    for (const g of this.views.values()) g.destroy();
    for (const g of this.glows.values()) g.destroy();
    this.views.clear();
    this.glows.clear();
  }
}

/** Draws around the local origin = the projectile centre; `groundDy` is the screen offset down to its ground point. */
function draw(g: Phaser.GameObjects.Graphics, p: Projectile, shape: ReturnType<typeof projectileVisual>['shape'], color: number, trail: boolean, groundDy: number): void {
  const { w, h } = p.def;
  const dir = p.vx !== 0 ? Math.sign(p.vx) : p.facing;
  const r = Math.max(Math.min(w, h) / 2, 5);
  const dark = Phaser.Display.Color.IntegerToColor(color).darken(40).color;
  if (trail) {
    for (let i = 1; i <= 4; i++) {
      g.fillStyle(color, 0.35 - i * 0.07).fillCircle(-dir * i * 7, 0, r * (1 - i * 0.12));
    }
  }
  switch (shape) {
    case 'swirl': {
      g.fillStyle(color, 0.7).fillCircle(0, 0, r);
      g.lineStyle(2, 0xffffff, 0.9).beginPath();
      const a0 = p.age * 0.6;
      for (let i = 0; i <= 14; i++) {
        const a = a0 + i * 0.4, rr = r * (0.2 + i / 18);
        if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.strokePath();
      break;
    }
    case 'rock':
      g.fillStyle(color, 1).lineStyle(2, dark, 1);
      g.beginPath().moveTo(-r, r * 0.3).lineTo(-r * 0.5, -r * 0.9).lineTo(r * 0.6, -r).lineTo(r, r * 0.2).lineTo(r * 0.3, r).lineTo(-r * 0.6, r * 0.9).closePath().fillPath().strokePath();
      break;
    case 'orb':
      g.fillStyle(color, 0.35).fillCircle(0, 0, r * 1.5);
      g.fillStyle(color, 1).fillCircle(0, 0, r);
      g.fillStyle(0xffffff, 0.8).fillCircle(-r * 0.3, -r * 0.3, r * 0.35);
      break;
    case 'droplet':
      g.fillStyle(color, 1).fillCircle(-dir * r * 0.2, 0, r);
      g.fillTriangle(dir * r * 1.7, 0, -dir * r * 0.2, -r * 0.9, -dir * r * 0.2, r * 0.9);
      g.fillStyle(0xffffff, 0.6).fillCircle(-dir * r * 0.4, -r * 0.35, r * 0.25);
      break;
    case 'ball':
      g.fillStyle(0xff5a1a, 0.5).fillCircle(-dir * r * 0.8, 0, r * 0.9);
      g.fillStyle(color, 1).fillCircle(0, 0, r);
      g.fillStyle(0xffe08a, 1).fillCircle(0, 0, r * 0.5);
      break;
    case 'arrow': {
      const len = Math.max(w, 24);
      g.lineStyle(3, color, 1).lineBetween(-dir * len / 2, 0, dir * len / 2, 0);
      g.fillStyle(0xeeeeee, 1).fillTriangle(dir * len / 2 + dir * 7, 0, dir * len / 2 - dir * 2, -4, dir * len / 2 - dir * 2, 4);
      g.lineStyle(2, dark, 1).lineBetween(-dir * len / 2, -3, -dir * len / 2 - dir * 3, -5).lineBetween(-dir * len / 2, 3, -dir * len / 2 - dir * 3, 5);
      break;
    }
    case 'bolt': {
      const s = Math.max(w, 16) / 2;
      g.fillStyle(color, 1).lineStyle(2, 0x7a5a00, 1);
      g.beginPath().moveTo(-dir * s, -s * 0.5).lineTo(dir * s * 0.1, -s * 0.5).lineTo(-dir * s * 0.2, 0).lineTo(dir * s, s * 0.1).lineTo(-dir * s * 0.1, s * 0.6).lineTo(dir * s * 0.1, 0.0).lineTo(-dir * s, -s * 0.1).closePath().fillPath().strokePath();
      break;
    }
    case 'square': {
      const s = Math.max(w, 14);
      const j = (p.age % 3) - 1; // glitchy jitter
      g.fillStyle(color, 1).fillRect(-s / 2 + j * 2, -s / 2, s, s);
      g.fillStyle(0x6ff0e6, 0.8).fillRect(-s / 2 - j * 3, -s / 6, s, s / 3);
      break;
    }
    case 'slab':
      // translucent ice wall standing on the ground
      g.fillStyle(color, 0.45).fillRect(-w / 2, groundDy - h, w, h);
      g.lineStyle(2, 0xdff4ff, 0.9).strokeRect(-w / 2, groundDy - h, w, h);
      g.lineStyle(1, 0xffffff, 0.5).lineBetween(-w / 4, groundDy - h * 0.8, w / 4, groundDy - h * 0.5);
      break;
    case 'pool': {
      const zr = (p.def.zRange ?? Z_HIT_RANGE) * 2;
      const fade = Math.min(1, (p.def.ttl - p.age) / 20);
      g.fillStyle(color, 0.4 * fade).fillEllipse(0, groundDy, w, Math.max(zr, 20));
      g.lineStyle(2, 0xdff4ff, 0.8 * fade).strokeEllipse(0, groundDy, w, Math.max(zr, 20));
      break;
    }
    case 'spike': { // tall ice spikes: a main shard with two smaller ones, shrinking away at the end of the ttl
      const fade = Math.min(1, (p.def.ttl - p.age) / 6), rise = Math.min(1, p.age / 3);
      const sh = h * fade * rise;
      const shard = (cx: number, sw: number, hh: number) => {
        g.fillStyle(color, 0.75).fillTriangle(cx - sw / 2, groundDy, cx + sw / 2, groundDy, cx, groundDy - hh);
        g.lineStyle(2, 0xffffff, 0.8).strokeTriangle(cx - sw / 2, groundDy, cx + sw / 2, groundDy, cx, groundDy - hh);
      };
      shard(-w * 0.3, w * 0.4, sh * 0.7); shard(w * 0.3, w * 0.4, sh * 0.6); shard(0, w * 0.6, sh);
      break;
    }
    case 'crack': { // unarmed pillar: a jagged crack in the floor
      const hw = p.def.w / 2;
      g.lineStyle(3, 0xeaf8ff, 0.9).beginPath().moveTo(-hw, groundDy).lineTo(-hw * 0.4, groundDy - 3).lineTo(0, groundDy + 2).lineTo(hw * 0.5, groundDy - 3).lineTo(hw, groundDy).strokePath();
      g.lineStyle(1, color, 0.7).lineBetween(0, groundDy + 2, hw * 0.2, groundDy + 7);
      break;
    }
    case 'glyph': { // armed floor trap: two counter-turning rune rings and a pulsing core
      const rw = w / 2, ry = rw * 0.35, a = p.age * 0.05;
      g.fillStyle(color, 0.22).fillEllipse(0, groundDy, w, w * 0.7);
      g.lineStyle(2, color, 0.9).strokeEllipse(0, groundDy, w, w * 0.7).strokeEllipse(0, groundDy, w * 0.65, w * 0.45);
      for (let i = 0; i < 6; i++) { // six rune ticks on the outer ring
        const t = a + (i * Math.PI) / 3;
        g.fillStyle(0xe6d9ff, 0.9).fillCircle(Math.cos(t) * rw * 0.82, groundDy + Math.sin(t) * ry * 1.1, 2.5);
      }
      g.beginPath();
      for (let i = 0; i <= 3; i++) { // triangle, turning the other way
        const t = -a * 1.5 + (i * 2 * Math.PI) / 3;
        const x = Math.cos(t) * rw * 0.5, y = groundDy + Math.sin(t) * ry * 0.6;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.lineStyle(1.5, 0xe6d9ff, 0.8).strokePath();
      g.fillStyle(0xffffff, 0.5 + 0.3 * Math.sin(p.age * 0.2)).fillCircle(0, groundDy, 3);
      break;
    }
    case 'bramble': { // upright thorny bush: crossed green stems with thorn tips, sways a little
      const fade = Math.min(1, (p.def.ttl - p.age) / 15), sway = Math.sin(p.age * 0.2 + p.x) * 2;
      const bh = Math.max(p.def.h, 30) * Math.min(1, 0.4 + p.age / 8);
      g.lineStyle(3, 0x3f7a2a, fade);
      for (const dx of [-w * 0.3, 0, w * 0.3]) {
        g.beginPath().moveTo(dx, groundDy).lineTo(dx * 1.3 + sway, groundDy - bh * 0.55).lineTo(dx * 0.6 + sway * 1.5, groundDy - bh).strokePath();
        g.fillStyle(0xcfe89a, fade).fillTriangle(dx * 0.6 + sway * 1.5 - 3, groundDy - bh, dx * 0.6 + sway * 1.5 + 3, groundDy - bh, dx * 0.6 + sway * 1.5, groundDy - bh - 8);
      }
      g.fillStyle(color, 0.8 * fade).fillCircle(-w * 0.25 + sway, groundDy - bh * 0.4, 3).fillCircle(w * 0.25 + sway, groundDy - bh * 0.7, 3);
      break;
    }
    case 'tornado': {
      // a funnel standing on the ground: rings widen with height and spin; wind streaks wrap around it
      const fade = Math.min(1, (p.def.ttl - p.age) / 12, (p.age + 1) / 6);
      const rings = 7;
      for (let i = 0; i < rings; i++) {
        const t = i / (rings - 1);
        const y = groundDy - t * h;
        const rw = w * (0.18 + 0.42 * t) * (1 + 0.08 * Math.sin(p.age * 0.9 + i));
        const sway = Math.sin(p.age * 0.35 + t * 3) * 6 * t;
        g.fillStyle(color, 0.22 * fade).fillEllipse(sway, y, rw * 2, rw * 0.45);
        g.lineStyle(2, 0xffffff, 0.55 * fade).strokeEllipse(sway, y, rw * 2, rw * 0.45);
      }
      g.lineStyle(2, dark, 0.7 * fade);
      for (let k = 0; k < 3; k++) {
        const a = p.age * 0.5 + (k * Math.PI * 2) / 3;
        g.beginPath();
        for (let i = 0; i <= 10; i++) {
          const t = i / 10, rw = w * (0.18 + 0.42 * t);
          const x = Math.cos(a + t * 5) * rw, y = groundDy - t * h + Math.sin(a + t * 5) * rw * 0.22;
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.strokePath();
      }
      break;
    }
    case 'marker': {
      const pulse = 1 + 0.25 * Math.sin(p.age * 0.5);
      const rw = p.def.w * 0.5 * pulse;
      g.lineStyle(3, color, 0.9).strokeEllipse(0, groundDy, rw * 2, rw * 0.5);
      g.lineStyle(1, 0xffffff, 0.6).strokeEllipse(0, groundDy, rw * 1.2, rw * 0.3);
      break;
    }
  }
}
