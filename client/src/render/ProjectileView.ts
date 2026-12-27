import Phaser from 'phaser';
import { Z_HIT_RANGE, type Projectile } from '@bf/shared';
import { castsShadow, launchLift } from './visuals';
import { FISSURE_LIFE, FISSURE_STEP, FX_ANIMS, BURST_VEILS, PROJECTILE_ANIMS, PROJECTILE_BURSTS, PROJECTILE_FISSURES, FLOOR_SQUASH, burstFrame, castIndex, eruptHeight, fissure, fxAnimKey, placeFxAnim, placeFxFrame, type AnimLook, type BurstLook, type FxAnimName } from './fxAnim';

type Project = (x: number, y: number, z: number) => [number, number];

/** Images a fissure cycles through: enough for every slab that can stand at once, at any speed up to 20 px a tick. */
const FISSURE_IMAGES = Math.ceil((FISSURE_LIFE * 20) / FISSURE_STEP) + 1;

/** The live projectiles' effects, keyed by projectile id; destroyed when the id disappears. */
export class ProjectileViews {
  /** effect images (fxAnim.ts) per projectile id: one, or one per slab of a fissure */
  private readonly anims = new Map<number, Phaser.GameObjects.Image[]>();
  /** flat circles on the floor (AnimLook.floor) per projectile id */
  private readonly floors = new Map<number, Phaser.GameObjects.Container>();
  /** ground bursts: the look a strike was given when it appeared, and the age it arms at */
  private readonly bursts = new Map<number, { look: BurstLook; armAt: number }>();

  constructor(private readonly scene: Phaser.Scene, private readonly onCreate: (o: Phaser.GameObjects.GameObject) => void) {}

  update(projectiles: readonly Projectile[], project: Project, shadows: Phaser.GameObjects.Graphics, ownerOf: (p: Projectile) => string | undefined = () => undefined): void {
    const live = new Set<number>();
    for (const p of projectiles) {
      live.add(p.id);
      const lift = launchLift(p, ownerOf(p));
      const [sx, sy] = project(p.x, p.y + lift.y, p.z);
      const [, gy] = project(p.x, 0, p.z);
      if (castsShadow(p)) shadows.fillEllipse(sx, gy, Math.max(p.def.w, 16) * 1.2, 8);
      const looks = PROJECTILE_BURSTS[p.defKey];
      if (looks) { this.drawBurst(p, looks, projectiles, project); continue; }
      const slabs = PROJECTILE_FISSURES[p.defKey];
      if (slabs) { this.drawFissure(p, slabs, project); continue; }
      const anim = PROJECTILE_ANIMS[p.defKey]; // every other key has one (client/test/fxAnim.test.ts)
      if (anim) this.drawAnim(p, p.armed ? anim : anim.warns ?? anim, sx, sy, lift.tilt, project);
    }
    for (const [id, list] of this.anims) {
      if (!live.has(id)) { for (const o of list) o.destroy(); this.anims.delete(id); this.bursts.delete(id); }
    }
    for (const [id, o] of this.floors) if (!live.has(id)) { o.destroy(); this.floors.delete(id); }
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

  destroy(): void {
    for (const list of this.anims.values()) for (const o of list) o.destroy();
    for (const o of this.floors.values()) o.destroy();
    this.floors.clear();
    this.anims.clear();
    this.bursts.clear();
  }
}
