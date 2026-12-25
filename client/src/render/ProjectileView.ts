import Phaser from 'phaser';
import { Z_HIT_RANGE, type Projectile } from '@bf/shared';
import { launchLift, projectileVisual } from './visuals';
import { fxKey } from './skins';
import { FISSURE_LIFE, FISSURE_STEP, FX_ANIMS, BURST_VEILS, PROJECTILE_ANIMS, PROJECTILE_BURSTS, PROJECTILE_FISSURES, FLOOR_SQUASH, burstFrame, castIndex, eruptHeight, fissure, fxAnimKey, hasFxAnim, placeFxAnim, placeFxFrame, type AnimLook, type BurstLook, type FxAnimName } from './fxAnim';
import { hasFx, projectileSprite, type ProjectileSprite } from './spriteFx';

type Project = (x: number, y: number, z: number) => [number, number];

/** Ground effects and walls get no halo; everything in flight glows in its element colour. */
const NO_GLOW = new Set(['pool', 'marker', 'slab', 'spike', 'crack', 'tornado']);

/** Images a fissure cycles through: enough for every slab that can stand at once, at any speed up to 20 px a tick. */
const FISSURE_IMAGES = Math.ceil((FISSURE_LIFE * 20) / FISSURE_STEP) + 1;

/** One Graphics (plus a glow sprite when loaded) per live projectile, keyed by id; destroyed when the id disappears. */
export class ProjectileViews {
  private readonly views = new Map<number, Phaser.GameObjects.Graphics>();
  private readonly glows = new Map<number, Phaser.GameObjects.Image>();
  /** fx sprites (spriteFx.ts) per projectile id */
  private readonly sprites = new Map<number, Phaser.GameObjects.Container[]>();

  /** effect images (fxAnim.ts) per projectile id: one, or one per slab of a fissure */
  private readonly anims = new Map<number, Phaser.GameObjects.Image[]>();
  /** flat circles on the floor (AnimLook.floor) per projectile id */
  private readonly floors = new Map<number, Phaser.GameObjects.Container>();
  /** ground bursts: the look a strike was given when it appeared, and the age it arms at */
  private readonly bursts = new Map<number, { look: BurstLook; armAt: number }>();

  constructor(private readonly scene: Phaser.Scene, private readonly onCreate: (o: Phaser.GameObjects.GameObject) => void) {}

  update(projectiles: readonly Projectile[], project: Project, shadows: Phaser.GameObjects.Graphics, elementOf: (p: Projectile) => string = (p) => p.def.element, ownerOf: (p: Projectile) => string | undefined = () => undefined): void {
    const live = new Set<number>();
    for (const p of projectiles) {
      live.add(p.id);
      let g = this.views.get(p.id);
      if (!g) {
        g = this.scene.add.graphics();
        this.views.set(p.id, g);
        this.onCreate(g);
      }
      const vis = projectileVisual(p, elementOf(p));
      const lift = launchLift(p, ownerOf(p));
      const [sx, sy] = project(p.x, p.y + lift.y, p.z);
      const [, gy] = project(p.x, 0, p.z);
      if (vis.shadow) shadows.fillEllipse(sx, gy, Math.max(p.def.w, 16) * 1.2, 8);
      g.clear().setPosition(sx, sy).setRotation(lift.tilt).setDepth(p.z + (vis.shape === 'pool' || vis.shape === 'marker' || vis.shape === 'crack' ? -0.5 : 0.3));
      const looks = PROJECTILE_BURSTS[p.defKey];
      if (looks && hasFxAnim(this.scene, looks[0]!.name)) { this.drawBurst(p, looks, projectiles, project); continue; }
      const slabs = PROJECTILE_FISSURES[p.defKey];
      if (slabs && hasFxAnim(this.scene, slabs[0]!.name)) { this.drawFissure(p, slabs, project); continue; }
      const anim = PROJECTILE_ANIMS[p.defKey];
      if (anim && hasFxAnim(this.scene, anim.name)) { this.drawAnim(p, p.armed ? anim : anim.warns ?? anim, sx, sy, lift.tilt, project); continue; }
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
      const spec = projectileSprite(p.defKey);
      const drewSprite = spec !== undefined && p.armed && hasFx(this.scene, spec.tex) && this.drawSprites(p, spec, sx, sy, gy);
      if (!drewSprite) this.hideSprites(p.id);
      if (!drewSprite || spec!.keepShape) draw(g, p, vis.shape, vis.color, vis.trail, gy - sy);
    }
    for (const [id, g] of this.views) {
      if (!live.has(id)) { g.destroy(); this.views.delete(id); }
    }
    for (const [id, g] of this.glows) {
      if (!live.has(id)) { g.destroy(); this.glows.delete(id); }
    }
    for (const [id, list] of this.anims) {
      if (!live.has(id)) { for (const o of list) o.destroy(); this.anims.delete(id); this.bursts.delete(id); }
    }
    for (const [id, o] of this.floors) if (!live.has(id)) { o.destroy(); this.floors.delete(id); }
    for (const [id, list] of this.sprites) {
      if (!live.has(id)) { for (const o of list) o.destroy(); this.sprites.delete(id); }
    }
  }

  /** The `i`th image of a projectile's effect, made the first time it is asked for. */
  private fxImage(id: number, i: number, name: FxAnimName): Phaser.GameObjects.Image {
    let list = this.anims.get(id);
    if (!list) this.anims.set(id, (list = []));
    let img = list[i];
    if (!img) {
      img = list[i] = this.scene.add.image(0, 0, fxAnimKey(name));
      this.onCreate(img);
    }
    return img;
  }

  /**
   * Keep whoever is inside an effect in sight: the solid picture moves behind every fighter it can reach, and a see-through
   * copy stays in front of them. With nobody in it the two look like one solid picture.
   */
  private drawVeil(p: Projectile, img: Phaser.GameObjects.Image, name: FxAnimName, veil: number | undefined): void {
    if (veil === undefined) return;
    this.fxImage(p.id, 1, name).setFrame(img.frame.name).setOrigin(img.originX, img.originY).setPosition(img.x, img.y)
      .setScale(img.scaleX, img.scaleY).setFlipX(img.flipX).setVisible(img.visible).setDepth(img.depth).setAlpha(img.alpha * veil);
    img.setDepth(Math.max(-0.9, img.depth - (p.def.zRange ?? Z_HIT_RANGE) - 1)); // never under the shadows (-1)
  }

  /** One strike of a surge (PROJECTILE_BURSTS), leaning and thrusting the way it was cast. */
  private drawBurst(p: Projectile, looks: readonly BurstLook[], all: readonly Projectile[], project: Project): void {
    let b = this.bursts.get(p.id);
    if (!b) this.bursts.set(p.id, (b = { look: looks[castIndex(all, p) % looks.length]!, armAt: 0 }));
    if (!p.armed) b.armAt = p.age + p.delayLeft;
    const { name, height, dx, dz, offset } = b.look;
    const img = this.fxImage(p.id, 0, name), a = FX_ANIMS[name];
    const [sx, gy] = project(p.x + dx * p.facing, 0, p.z + dz);
    const armedFor = p.armed ? p.age - b.armAt : -1, left = p.def.ttl - p.age;
    if (a.phases) placeFxFrame(img, name, burstFrame(a.phases, armedFor, left), sx, gy, height, p.facing < 0);
    else placeFxAnim(img, name, p.age + (offset ?? 0), sx, gy, height * eruptHeight(armedFor, left), p.facing < 0);
    img.setDepth(p.z + dz + 0.3);
    this.drawVeil(p, img, name, BURST_VEILS[p.defKey]);
  }

  /** A crack racing along the floor (PROJECTILE_FISSURES): slabs stay where they came up and crumble behind it. */
  private drawFissure(p: Projectile, looks: readonly BurstLook[], project: Project): void {
    const dir = Math.sign(p.vx) || p.facing;
    for (const img of this.anims.get(p.id) ?? []) img.setVisible(false);
    for (const s of fissure(p)) {
      const { name, height, dx, dz } = looks[s.k % looks.length]!;
      const [sx, gy] = project(s.x + dx * dir, 0, p.z + dz);
      const img = this.fxImage(p.id, s.k % FISSURE_IMAGES, name);
      placeFxFrame(img, name, burstFrame(FX_ANIMS[name].phases!, s.since, FISSURE_LIFE - 1 - s.since), sx, gy, height, dir < 0).setDepth(p.z + dz + 0.3);
    }
  }

  /** The projectile as its animated effect, fitted to its hit box: it swells up as it appears, then fades (or drops back) at the end. */
  private drawAnim(p: Projectile, look: AnimLook, sx: number, sy: number, tilt: number, project: Project): void {
    const img = this.fxImage(p.id, 0, look.name);
    const flip = (p.vx !== 0 ? Math.sign(p.vx) : p.facing) < 0, left = p.def.ttl - p.age;
    if (look.floor) { this.drawFloor(p, look, sx, project(p.x, 0, p.z)[1]); return; }
    if (look.aims) {
      const h = p.def.h * (look.height ?? 1), b = FX_ANIMS[look.name].body, long = (b[2]! * h) / b[3]!;
      placeFxAnim(img, look.name, p.age, sx, sy, h, flip);
      const back = look.leads ? (long - p.def.w) / 2 : 0, a = tilt + (p.vx === 0 ? 0 : Math.atan(-p.vy / p.vx));
      // turned about its middle, and drawn back so its nose is the front of the hit box
      img.setOrigin(img.originX, (b[1]! + b[3]! / 2) / FX_ANIMS[look.name].cell[1]!)
        .setPosition(sx - (flip ? -back : back) * Math.cos(a), sy - (flip ? -back : back) * Math.sin(a)).setRotation(a).setDepth(p.z + 0.3).setAlpha(Math.max(0, Math.min(1, left / 4)));
      return;
    }
    const height = p.def.h * (look.height ?? 1) * (look.erupts ? eruptHeight(p.age, left) : look.spin ? 1 : Math.min(1, (p.age + 2) / (look.swell ?? 6)));
    // taller than its box: the extra is shared above and below it
    const [, base] = project(p.x, look.floats ? p.y - (p.def.h * ((look.height ?? 1) - 1)) / 2 : 0, p.z);
    const a = FX_ANIMS[look.name], behind = look.leads ? ((a.body[2]! * height) / a.body[3]! - p.def.w) / 2 : 0;
    placeFxAnim(img, look.name, p.age, sx + (flip ? behind : -behind), base, height, flip).setDepth(p.z + 0.3).setAlpha(look.erupts ? 1 : Math.max(0, Math.min(1, left / 8)));
    if (look.spin) img.setOrigin(0.5, 0.5).setPosition(sx, project(p.x, p.y + p.def.h / 2, p.z)[1]).setAngle(p.age * look.spin * (flip ? -1 : 1));
    this.drawVeil(p, img, look.name, look.veil);
    if (look.warns) this.drawFloor(p, look.warns, sx, project(p.x, 0, p.z)[1]); // the ring stays down until it lands
    look.flock?.forEach(([dx, dy, k], i) => {
      placeFxAnim(this.fxImage(p.id, i + 1, look.name), look.name, p.age, img.x + dx * p.facing, base - dy, height * k, flip).setDepth(p.z + (i % 2 ? 0.35 : 0.25)).setAlpha(img.alpha);
    });
  }

  /** A circle on the floor: spun first, then squashed flat by its container, so it turns like a real disc. Faint until it arms. */
  private drawFloor(p: Projectile, look: AnimLook, sx: number, gy: number): void {
    if (!p.armed || look === PROJECTILE_ANIMS[p.defKey]) this.anims.get(p.id)?.[0]?.setVisible(false);
    let o = this.floors.get(p.id);
    if (!o) {
      o = this.scene.add.container(0, 0, [this.scene.add.image(0, 0, fxAnimKey(look.name))]);
      this.floors.set(p.id, o);
      this.onCreate(o);
    }
    const img = o.list[0] as Phaser.GameObjects.Image, k = (p.def.w * (look.height ?? 1)) / FX_ANIMS[look.name].body[2]!;
    const ready = p.armed || look === PROJECTILE_ANIMS[p.defKey]?.warns;
    img.setAngle(p.age * (look.spin ?? 0));
    o.setPosition(sx, gy).setScale(k, k * FLOOR_SQUASH).setDepth(p.z - 0.5).setVisible(true)
      .setAlpha((ready ? 1 : 0.4) * Math.min(1, (p.age + 1) / 6, (p.def.ttl - p.age) / 12));
  }

  private hideSprites(id: number): void { for (const o of this.sprites.get(id) ?? []) o.setVisible(false); }

  /** Place the sprite layers of `p` (one disc on the floor, a stack up its height, or one upright body image). */
  private drawSprites(p: Projectile, spec: ProjectileSprite, sx: number, sy: number, gy: number): boolean {
    const n = spec.layout === 'stack' ? spec.layers ?? 4 : 1;
    let list = this.sprites.get(p.id);
    if (!list) {
      list = [];
      for (let i = 0; i < n; i++) {
        // a container so a flattened disc can spin: the child rotates, then the container squashes it
        const img = this.scene.add.image(0, 0, fxKey(spec.tex)).setBlendMode(spec.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
        const o = this.scene.add.container(0, 0, [img]);
        this.onCreate(o);
        list.push(o);
      }
      this.sprites.set(p.id, list);
    }
    const { w, h } = p.def;
    const dir = p.vx !== 0 ? Math.sign(p.vx) : p.facing;
    const fade = Math.min(1, (p.def.ttl - p.age) / 12, (p.age + 1) / 6);
    const base = p.z + (spec.layout === 'body' ? 0.3 : -0.4);
    list.forEach((o, i) => {
      const img = o.list[0] as Phaser.GameObjects.Image;
      o.setVisible(true).setAlpha(spec.alpha * fade);
      img.setTexture(fxKey(spec.tex));
      if (spec.tint !== null) img.setTint(spec.tint); else img.clearTint();
      const width = w * spec.widthMul;
      if (spec.layout === 'body') {
        o.setPosition(sx, sy).setDepth(base).setRotation(0);
        const k = width / img.width;
        img.setFlipX(dir < 0).setRotation(0);
        o.setScale(k, k * (1 + 0.06 * Math.sin(p.age * 0.5)));
      } else {
        const t = n > 1 ? i / (n - 1) : 0;
        const yy = spec.layout === 'stack' ? gy - t * h : gy;
        const ww = spec.layout === 'stack' ? width * (0.35 + 0.65 * t) : width;
        const sign = i % 2 === 0 ? 1 : -1;
        o.setPosition(spec.layout === 'stack' ? sx + Math.sin(p.age * 0.35 + t * 3) * 6 * t : sx, yy).setDepth(spec.layout === 'stack' ? p.z + 0.35 : base).setRotation(0);
        img.setRotation(sign * p.age * spec.spin + i);
        const k = ww / img.width;
        o.setScale(k, k * spec.flatten);
      }
    });
    return true;
  }

  destroy(): void {
    for (const g of this.views.values()) g.destroy();
    for (const g of this.glows.values()) g.destroy();
    for (const list of this.sprites.values()) for (const o of list) o.destroy();
    for (const list of this.anims.values()) for (const o of list) o.destroy();
    for (const o of this.floors.values()) o.destroy();
    this.floors.clear();
    this.anims.clear();
    this.bursts.clear();
    this.sprites.clear();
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
    case 'droplet': // round head leading, tail trailing behind (like a thrown drop)
      g.fillStyle(color, 1).fillCircle(dir * r * 0.2, 0, r);
      g.fillTriangle(-dir * r * 1.7, 0, dir * r * 0.2, -r * 0.9, dir * r * 0.2, r * 0.9);
      g.fillStyle(0xffffff, 0.6).fillCircle(dir * r * 0.45, -r * 0.35, r * 0.25);
      break;
    case 'wave': { // a wall of water rolling forward: low at the back, cresting and curling over at the front
      const hw = w / 2, top = groundDy - h, bob = Math.sin(p.age * 0.3) * 3;
      const body = (sc: number, a: number, c: number) => {
        g.fillStyle(c, a).beginPath()
          .moveTo(-dir * hw * sc, groundDy)
          .lineTo(-dir * hw * 0.6 * sc, groundDy - h * 0.35)
          .lineTo(0, groundDy - h * 0.8 * sc + bob)
          .lineTo(dir * hw * 0.55, top + bob)
          .lineTo(dir * hw * 1.05, top + h * 0.18 + bob) // the lip curls forward
          .lineTo(dir * hw * 0.7, top + h * 0.3 + bob)
          .lineTo(dir * hw * 0.85, groundDy)
          .closePath().fillPath();
      };
      body(1.15, 0.35, color); body(1, 0.9, color);
      g.lineStyle(3, 0xffffff, 0.85).beginPath().moveTo(0, groundDy - h * 0.8 + bob).lineTo(dir * hw * 0.55, top + bob).lineTo(dir * hw * 1.05, top + h * 0.18 + bob).strokePath();
      for (let i = 0; i < 5; i++) { // foam flecks along the crest and spray off the lip
        const t = (p.age * 0.15 + i / 5) % 1;
        g.fillStyle(0xffffff, 0.8 * (1 - t)).fillCircle(dir * (hw * 0.6 + t * hw * 0.7), top + h * 0.1 + bob - t * 10 + i * 3, 2 + i % 2);
      }
      g.fillStyle(dark, 0.5).fillRect(-hw, groundDy - 3, w, 3); // spray line where it meets the floor
      break;
    }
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
