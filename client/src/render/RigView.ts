import { drawCracks } from './itemDraw';
import Phaser from 'phaser';
import { skinnedRig, skinPose, solveRig, type CharacterDef, type ItemKind, type GearDef, type PartTransform, type Pose, type RigDef, type RigPart, type SkinDef } from '@bf/shared';
import { weaponShape, type WeaponShape } from './visuals';
import { fxKey, skinTextureKey } from './skins';
import { glowPulse, type AuraStyle } from './aura';
import { frameTextureKey, VY_AIR, type FrameSet } from './frames';

type PartGfx = Phaser.GameObjects.Graphics | Phaser.GameObjects.Image;

/** Skin images behind the torso (back arm/leg) are shaded so the two limbs of a pair read apart. */
const BACK_SHADE = 0xc4c4cc;
const AURA_POOL = 24;
const FIST_GLOW_PX = 24;

/** Cosmetic extras for one view: the skin's signature gear and/or an element aura. */
export interface ViewExtras { gear: boolean; aura: AuraStyle | null }

interface AuraParticle { x: number; y: number; vx: number; vy: number; age: number; color: number; spin: number }

/**
 * Draws a solved cutout rig. Part shapes extend from the pivot (sprite px, origin top-left, y down).
 * With a skin, each part is an image hung from its joint pivot and the rig takes the skin's joint geometry.
 */
export class RigView {
  private readonly objs = new Map<string, PartGfx>();
  private readonly rig: RigDef;
  /** Resting tint per skin image (back-limb shade, or the override tint); null = natural colours. */
  private readonly restTint = new Map<string, number | null>();
  private readonly weapon: WeaponShape | null;
  private weaponGfx: Phaser.GameObjects.Graphics | null = null;
  /** a picked-up weapon item, drawn in the front hand in place of the character's own weapon */
  private readonly heldGfx: Phaser.GameObjects.Graphics;
  private heldKind: ItemKind | null = null;
  private heldCrack: 0 | 1 | 2 = 0;
  private readonly lowerArm: number;
  private curTint: number;
  private alpha = 1;
  private readonly gear: { def: GearDef; img: Phaser.GameObjects.Image }[] = [];
  private readonly aura: AuraStyle | null;
  private readonly glows: Phaser.GameObjects.Image[] = [];
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private particles: AuraParticle[] = [];
  private emitAcc = 0;
  private emitN = 0;
  private lastMs = -1;
  private frameImgs = new Map<string, Phaser.GameObjects.Image>();
  /** a held weapon drawn from the sprite's hand (grip point), in place of the forearm-hung one */
  private heldSprite: Phaser.GameObjects.Graphics | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    rig: RigDef,
    private readonly baseTint: number,
    private readonly scale: number,
    /** Tiny per-fighter depth offset (below the layer step) so overlapping rigs draw as units. */
    private readonly depthBias = 0,
    weapon?: CharacterDef['weapon'],
    private readonly skin: SkinDef | null = null,
    /** Tint multiplied into skin images (afterimages, same-character seats); null keeps the art's colours. */
    spriteTint: number | null = null,
    extras: ViewExtras = { gear: false, aura: null },
    /** One sprite per pose name (Gemini art); poses it lacks, and held pickups, draw the cutout rig. */
    private readonly frames: FrameSet | null = null,
  ) {
    this.rig = skin ? skinnedRig(rig, skin) : rig;
    this.curTint = baseTint;
    for (const part of this.rig.parts) {
      this.objs.set(part.name, this.make(scene, part, baseTint, spriteTint));
    }
    this.lowerArm = (this.rig.parts.find((p) => p.name === 'armFrontLower')?.length ?? 16) * scale;
    this.heldGfx = scene.add.graphics().setVisible(false);
    this.weapon = weaponShape(weapon, scale);
    if (this.weapon && this.rig.parts.some((p) => p.name === 'armFrontLower')) {
      this.weaponGfx = scene.add.graphics();
      drawWeapon(this.weaponGfx, this.weapon, this.rig.parts.find((p) => p.name === 'armFrontLower')!.length * scale);
    }
    if (skin && extras.gear) {
      for (const def of skin.gear ?? []) {
        const key = skinTextureKey(skin, def.image);
        if (!scene.textures.exists(key)) continue;
        const img = scene.add.image(0, 0, key).setScale(skin.scale * scale);
        if (spriteTint !== null) img.setTint(spriteTint);
        this.gear.push({ def, img });
      }
    }
    if (frames) {
      this.frameImgs = new Map(Object.values(frames.frames).map((f) => [f.image, scene.add.image(0, 0, frameTextureKey(frames, f.image)).setVisible(false)]));
      if (spriteTint !== null) for (const img of this.frameImgs.values()) img.setTint(spriteTint);
      this.heldSprite = scene.add.graphics().setVisible(false);
    }
    this.aura = extras.aura && scene.textures.exists(fxKey(extras.aura.tex)) ? extras.aura : null;
    if (this.aura) {
      for (let i = 0; i < 2; i++) {
        const g = scene.add.image(0, 0, fxKey('glow')).setBlendMode(Phaser.BlendModes.ADD).setTint(this.aura.glow);
        this.glows.push(g.setScale((FIST_GLOW_PX * scale) / g.width));
      }
      for (let i = 0; i < AURA_POOL; i++) {
        this.pool.push(scene.add.image(0, 0, fxKey(this.aura.tex)).setBlendMode(this.aura.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL).setVisible(false));
      }
    }
  }

  /** Status tint (null = natural colour) and overall alpha. Graphics parts are redrawn only when the tint changes. */
  setLook(tint: number | null, alpha: number): void {
    const t = tint ?? this.baseTint;
    if (t !== this.curTint) {
      this.curTint = t;
      for (const part of this.rig.parts) {
        const o = this.objs.get(part.name)!;
        if (o instanceof Phaser.GameObjects.Image) applyTint(o, tint ?? this.restTint.get(part.name) ?? null);
        else { o.clear(); this.paint(o, part, t); }
      }
    }
    for (const o of this.objs.values()) o.setAlpha(alpha);
    for (const img of this.frameImgs.values()) { applyTint(img, tint); img.setAlpha(alpha); }
    this.weaponGfx?.setAlpha(alpha);
    this.heldGfx.setAlpha(alpha);
    this.heldSprite?.setAlpha(alpha);
    this.alpha = alpha;
    for (const g of this.gear) {
      if (tint === null) g.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      else g.img.setTint(tint).setTintMode(tint === 0xffffff ? Phaser.TintModes.FILL : Phaser.TintModes.MULTIPLY);
    }
  }

  private make(scene: Phaser.Scene, part: RigPart, tint: number, spriteTint: number | null): PartGfx {
    const s = this.scale;
    const sp = this.skin?.parts[part.name];
    if (this.skin && sp && scene.textures.exists(skinTextureKey(this.skin, sp.image))) {
      const img = scene.add.image(0, 0, skinTextureKey(this.skin, sp.image)).setScale(this.skin.scale * s);
      img.setOrigin(sp.pivot[0] / img.width, sp.pivot[1] / img.height);
      const rest = spriteTint ?? (part.layer < 2 ? BACK_SHADE : null);
      this.restTint.set(part.name, rest);
      applyTint(img, rest);
      return img;
    }
    if (part.sprite && scene.textures.exists(part.sprite)) {
      return scene.add.image(0, 0, part.sprite).setOrigin(part.pivot[0] / part.width, part.pivot[1] / part.length).setDisplaySize(part.width * s, part.length * s);
    }
    const g = scene.add.graphics();
    this.paint(g, part, tint);
    return g;
  }

  private paint(g: Phaser.GameObjects.Graphics, part: RigPart, tint: number): void {
    const s = this.scale;
    const w = part.width * s;
    const l = part.length * s;
    const px = part.pivot[0] * s;
    const py = part.pivot[1] * s;
    const dark = Phaser.Display.Color.IntegerToColor(tint).darken(40).color;
    g.fillStyle(tint, 1);
    g.lineStyle(2, dark, 1);
    if (part.shape === 'circle') {
      g.fillCircle(w / 2 - px, l / 2 - py, w / 2);
      g.strokeCircle(w / 2 - px, l / 2 - py, w / 2);
    } else {
      const r = Math.min(w, l) / 2;
      g.fillRoundedRect(-px, -py, w, l, r);
      g.strokeRoundedRect(-px, -py, w, l, r);
      // joint disc at the pivot so limbs read as connected
      g.fillStyle(tint, 1);
      g.fillCircle(0, 0, w / 2);
      g.lineStyle(2, dark, 1);
      g.strokeCircle(0, 0, w / 2);
    }
  }

  objects(): Phaser.GameObjects.GameObject[] {
    const out: Phaser.GameObjects.GameObject[] = [...this.objs.values(), ...this.frameImgs.values(), ...this.gear.map((g) => g.img), ...this.glows, ...this.pool];
    if (this.weaponGfx) out.push(this.weaponGfx);
    out.push(this.heldGfx);
    if (this.heldSprite) out.push(this.heldSprite);
    return out;
  }

  /** Show a held weapon item (sword, spear, boomerang) in the front hand; null hides it. Redraws only on change. */
  /** `crack`: wear shown on the held weapon (crackLevel). */
  setHeld(kind: ItemKind | null, crack: 0 | 1 | 2 = 0): void {
    const k = kind === 'sword' || kind === 'spear' || kind === 'boomerang' ? kind : null;
    if (k === this.heldKind && crack === this.heldCrack) return;
    this.heldKind = k;
    this.heldCrack = crack;
    this.heldGfx.clear().setVisible(k !== null);
    this.weaponGfx?.setVisible(k === null);
    this.heldSprite?.clear();
    if (k && this.heldSprite) drawHeldWeapon(this.heldSprite, k, 0, this.scale); // grip at the origin, blade along +y
    if (k) {
      drawHeldWeapon(this.heldGfx, k, this.lowerArm, this.scale);
      // on the blade / shaft / bend, a little past the grip
      const grip = this.lowerArm * 0.85;
      const at = k === 'sword' ? grip + 5 + 21 * this.scale : k === 'spear' ? grip + 20 * this.scale : grip + 11 * this.scale;
      drawCracks(this.heldGfx, k === 'boomerang' ? 9 * this.scale : 0, at, (k === 'boomerang' ? 7 : 10) * this.scale, crack, true);
    }
  }

  /**
   * `poseName`: the rig pose the fighter is in (see fighterPoseRef); with a frame set that has art for it, the sprite is
   * drawn instead of the rig. Ground frames stand on the feet anchor; air frames hang from the hip at the rig's height.
   */
  draw(pose: Pose, facing: 1 | -1, screenX: number, screenY: number, depth: number, poseName?: string, cycleTick = 0, vy?: number): void {
    let fp = poseName && this.frames ? this.frames.poses[poseName] : undefined;
    let frameName = fp ? (fp.cycle ? fp.cycle.frames[Math.floor(cycleTick / fp.cycle.ticks) % fp.cycle.frames.length]! : fp.frame) : undefined;
    if (fp?.byVy && vy !== undefined) frameName = vy > VY_AIR ? fp.byVy.rise : vy < -VY_AIR ? fp.byVy.fall : fp.byVy.apex; // a jump: by vertical speed
    let fi = fp && this.frames && frameName ? this.frames.frames[frameName] : undefined;
    if (this.heldKind && !fi?.grip) { fp = undefined; fi = undefined; } // a frame with no hand to hold the weapon: the rig draws it
    this.drawSprite(fi ?? null, fp, pose, facing, screenX, screenY, depth, cycleTick);
    const solved = solveRig(this.rig, skinPose(pose, this.skin), facing, this.scale);
    const spriteMode = fp !== undefined;
    for (const o of this.objs.values()) o.setVisible(!spriteMode);
    this.weaponGfx?.setVisible(!spriteMode && this.heldKind === null);
    this.heldGfx.setVisible(!spriteMode && this.heldKind !== null);
    if (!spriteMode) this.heldSprite?.setVisible(false);
    for (const g of this.gear) g.img.setVisible(!spriteMode);
    for (const t of solved) {
      const o = this.objs.get(t.name);
      if (!o) continue;
      // solved: y up, CCW-positive degrees; Phaser: y down, clockwise-positive
      o.setPosition(screenX + t.x, screenY - t.y);
      o.setAngle(-t.angle);
      o.setDepth(depth + t.layer * 0.01 + this.depthBias);
      if (t.name === 'armFrontLower' && this.weaponGfx) {
        this.weaponGfx.setPosition(screenX + t.x, screenY - t.y).setAngle(-t.angle).setDepth(depth + t.layer * 0.01 + this.depthBias + 0.005);
      }
      if (t.name === 'armFrontLower' && this.heldKind) {
        this.heldGfx.setPosition(screenX + t.x, screenY - t.y).setAngle(-t.angle).setDepth(depth + t.layer * 0.01 + this.depthBias + 0.006);
      }
      if (o instanceof Phaser.GameObjects.Image) {
        // sprites: mirror and flip the pivot x so the limb hangs from the same joint
        const part = this.rig.parts.find((p) => p.name === t.name)!;
        const sp = this.skin?.parts[t.name];
        const [ox, oy] = sp ? [sp.pivot[0] / o.width, sp.pivot[1] / o.height] : [part.pivot[0] / part.width, part.pivot[1] / part.length];
        o.setFlipX(facing === -1);
        o.setOrigin(facing === -1 ? 1 - ox : ox, oy);
      }
    }
    if (this.gear.length || this.aura) this.drawExtras(solved, facing, screenX, screenY, depth);
  }

  private drawSprite(f: FrameSet['frames'][string] | null, fp: FrameSet['poses'][string] | undefined, pose: Pose, facing: 1 | -1, sx: number, sy: number, depth: number, cycleTick: number): void {
    for (const [name, img] of this.frameImgs) {
      if (!f || name !== f.image) img.setVisible(false);
    }
    if (!f || !fp || !this.frames) return;
    const img = this.frameImgs.get(f.image)!;
    const k = this.frames.scale * this.scale;
    let y = sy;
    if (fp.lift !== undefined) {
      y = sy - fp.lift * k;
    } else if (f.air || fp.air) {
      // hang the hips (the anchor) at the standing hip height plus the pose's rootY, as the rig would
      const rootY = (pose['rootY'] ?? 0) * (this.skin?.rootYScale ?? 1);
      y = sy - (this.frames.hip * this.frames.scale + rootY) * this.scale;
      y = Math.min(y, sy - (f.size[1] - f.anchor[1]) * k); // never below the fighter's feet
    }
    if (fp.cycle) { // a small hop per step: up at mid-step, down at contact
      const step = fp.cycle.ticks * Math.max(1, fp.cycle.frames.length / 2);
      y -= Math.abs(Math.sin((Math.PI * cycleTick) / step)) * fp.cycle.bob * this.scale;
    }
    img.setVisible(true).setScale(k)
      .setOrigin(facing === -1 ? 1 - f.anchor[0] / f.size[0] : f.anchor[0] / f.size[0], f.anchor[1] / f.size[1])
      .setFlipX(facing === -1).setPosition(sx, y).setAngle((fp.rotate ?? 0) * facing).setDepth(depth + 0.05 + this.depthBias);
    if (this.heldKind && f.grip && this.heldSprite) {
      const [gx, gy, deg] = f.grip;
      const a = (deg * Math.PI) / 180;
      const dx = Math.cos(a) * facing, dy = -Math.sin(a); // screen direction the weapon points
      this.heldSprite.setVisible(true)
        .setPosition(sx + facing * (gx - f.anchor[0]) * k, y + (gy - f.anchor[1]) * k)
        .setAngle((Math.atan2(-dx, dy) * 180) / Math.PI).setDepth(depth + 0.06 + this.depthBias);
    }
  }

  /** Screen point of `local` (part frame: x forward, y up, rig px) on solved part `t`. */
  private at(t: PartTransform, local: readonly [number, number], facing: 1 | -1, sx: number, sy: number): [number, number] {
    const a = (t.angle * facing * Math.PI) / 180; // t.angle already carries facing; undo it for the part frame
    const c = Math.cos(a), s = Math.sin(a);
    const dx = facing * (local[0] * c - local[1] * s) * this.scale;
    const dy = (local[0] * s + local[1] * c) * this.scale;
    return [sx + t.x + dx, sy - (t.y + dy)];
  }

  private drawExtras(solved: PartTransform[], facing: 1 | -1, sx: number, sy: number, depth: number): void {
    const now = this.scene.time.now;
    const dt = this.lastMs < 0 || now - this.lastMs > 100 ? 0 : (now - this.lastMs) / 1000;
    this.lastMs = now;
    const byName = new Map(solved.map((t) => [t.name, t]));
    const layerDepth = (layer: number) => depth + layer * 0.01 + this.depthBias;

    for (const { def, img } of this.gear) {
      const t = byName.get(def.part);
      if (!t) continue;
      const [x, y] = this.at(t, def.offset, facing, sx, sy);
      const ox = def.pivot[0] / img.width, oy = def.pivot[1] / img.height;
      const base = this.skin!.scale * this.scale;
      let kx = 1, ky = 1, a = this.alpha;
      if (def.flicker === 1) { ky = 1 + 0.1 * Math.sin(now / 70); kx = 1 - 0.05 * Math.sin(now / 70); }
      if (def.flicker === 2 && now % 1900 < 90) a *= 0.25;
      img.setPosition(x, y).setOrigin(facing === -1 ? 1 - ox : ox, oy).setFlipX(facing === -1)
        .setAngle(-t.angle + (def.spin ? facing * def.spin * (now / 1000) : 0)).setScale(base * kx, base * ky)
        .setDepth(layerDepth(def.layer)).setAlpha(a);
    }

    const aura = this.aura;
    if (!aura) return;
    const fists = (['armFrontLower', 'armBackLower'] as const).map((n) => {
      const t = byName.get(n)!;
      const len = this.rig.parts.find((p) => p.name === n)!.length;
      return { t, p: this.at(t, [0, -len * 0.55], facing, sx, sy) };
    });
    const pulse = glowPulse(now) * this.alpha;
    fists.forEach((f, i) => {
      this.glows[i]!.setPosition(f.p[0], f.p[1]).setDepth(layerDepth(f.t.layer) + 0.004).setAlpha(i === 0 ? pulse : pulse * 0.6);
    });

    // spawn
    const src = (): [number, number] => {
      const n = this.emitN++;
      if (aura.source === 'fists') return fists[n % 2]!.p;
      if (aura.source === 'feet') {
        const name = n % 2 ? 'legFrontLower' : 'legBackLower';
        const t = byName.get(name)!;
        return this.at(t, [0, -this.rig.parts.find((p) => p.name === name)!.length], facing, sx, sy);
      }
      const torso = this.rig.parts.find((p) => p.name === 'torso')!;
      return this.at(byName.get('torso')!, [0, torso.length * 0.45], facing, sx, sy);
    };
    const r = (lo: number, hi: number) => lo + Math.random() * (hi - lo); // cosmetic only, never the sim
    this.emitAcc += aura.rate * dt;
    while (this.emitAcc >= 1 && this.particles.length < AURA_POOL && this.alpha > 0.3) {
      this.emitAcc -= 1;
      const [px, py] = src();
      const sp = aura.spread * this.scale;
      this.particles.push({
        x: px + r(-sp, sp), y: py + r(-sp, sp), vx: r(aura.vx[0], aura.vx[1]) * facing, vy: r(aura.vy[0], aura.vy[1]),
        age: 0, color: aura.colors[Math.floor(Math.random() * aura.colors.length)]!, spin: r(0, 360),
      });
    }
    if (this.emitAcc > 1) this.emitAcc = 1;
    // move + draw
    for (const p of this.particles) { p.age += dt * 1000; p.x += p.vx * dt * this.scale; p.y += p.vy * dt * this.scale; }
    this.particles = this.particles.filter((p) => p.age < aura.life);
    this.pool.forEach((img, i) => {
      const p = this.particles[i];
      if (!p) { img.setVisible(false); return; }
      const k = 1 - p.age / aura.life;
      const fade = Math.min(1, k * 2.5) * Math.min(1, (p.age / aura.life) * 6 + 0.3);
      img.setVisible(true).setPosition(p.x, p.y).setTint(p.color).setAlpha(aura.alpha * fade * this.alpha)
        .setAngle(p.spin + aura.spin * (p.age / 1000)).setScale((aura.size * this.scale * (0.6 + 0.4 * k)) / img.width)
        .setDepth(depth + 0.06 + this.depthBias);
    });
  }

  destroy(): void {
    this.weaponGfx?.destroy();
    this.heldGfx.destroy();
    this.heldSprite?.destroy();
    for (const g of this.gear) g.img.destroy();
    for (const o of [...this.glows, ...this.pool]) o.destroy();
    for (const o of this.objs.values()) o.destroy();
    for (const o of this.frameImgs.values()) o.destroy();
    this.objs.clear();
    this.frameImgs.clear();
  }
}

/** White is the hit flash: a multiply tint of white is invisible on art, so it fills the silhouette instead. */
function applyTint(o: Phaser.GameObjects.Image, tint: number | null): void {
  if (tint === null) o.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  else o.setTint(tint).setTintMode(tint === 0xffffff ? Phaser.TintModes.FILL : Phaser.TintModes.MULTIPLY);
}

/** Weapon in forearm-local coordinates: +y runs along the forearm from the elbow; `l` is the forearm length. */
/** Picked-up weapons, in the forearm's frame like drawWeapon (y runs down the forearm, past the fist). */
function drawHeldWeapon(g: Phaser.GameObjects.Graphics, kind: 'sword' | 'spear' | 'boomerang', l: number, scale: number): void {
  const grip = l * 0.85;
  if (kind === 'sword') { drawWeapon(g, { kind: 'blade', length: 42 * scale }, l); return; }
  if (kind === 'spear') {
    const len = 74 * scale;
    g.fillStyle(0x8a6a3e, 1).fillRect(-2, grip - len * 0.4, 4, len);
    g.lineStyle(1, 0x4a3218, 1).strokeRect(-2, grip - len * 0.4, 4, len);
    const tip = grip + len * 0.6;
    g.fillStyle(0xdfe6ec, 1).fillTriangle(-5, tip, 5, tip, 0, tip + 14 * scale);
    g.lineStyle(1, 0x6a7580, 1).strokeTriangle(-5, tip, 5, tip, 0, tip + 14 * scale);
    return;
  }
  // boomerang: a bent wooden V held by one arm
  const a = 18 * scale;
  g.lineStyle(6 * scale, 0x3a2410, 1).beginPath().moveTo(0, grip).lineTo(a, grip + a * 0.6).lineTo(0, grip + a * 1.3).strokePath();
  g.lineStyle(4 * scale, 0xc98a3a, 1).beginPath().moveTo(0, grip).lineTo(a, grip + a * 0.6).lineTo(0, grip + a * 1.3).strokePath();
}

function drawWeapon(g: Phaser.GameObjects.Graphics, w: WeaponShape, l: number): void {
  const grip = l * 0.85;
  switch (w.kind) {
    case 'blade':
      g.fillStyle(0x6b4a2a, 1).fillRect(-3, grip - 4, 6, 8); // hilt
      g.fillStyle(0x3a2a18, 1).fillRect(-6, grip + 2, 12, 3); // guard
      g.fillStyle(0xe9eef2, 1).fillRect(-2.5, grip + 5, 5, w.length);
      g.lineStyle(1, 0x7a8590, 1).strokeRect(-2.5, grip + 5, 5, w.length);
      break;
    case 'staff':
      g.fillStyle(0x6b4a2a, 1).fillRect(-2, grip - w.length * 0.35, 4, w.length);
      g.fillStyle(0xd9ccff, 1).fillCircle(0, grip + w.length * 0.65, 5);
      g.lineStyle(1, 0x7b5cd6, 1).strokeCircle(0, grip + w.length * 0.65, 5);
      break;
    case 'wrench':
      g.fillStyle(0x7a7468, 1).fillRect(-2.5, grip - 2, 5, w.length);
      g.fillStyle(0xb5b0a0, 1).fillCircle(0, grip + w.length, 6);
      g.fillStyle(0x000000, 0.6).fillRect(-2, grip + w.length, 4, 6); // jaw notch
      break;
    case 'bow': {
      // arc held perpendicular to the forearm, bulging forward (along the forearm)
      const half = w.length / 2;
      const bulge = w.length * 0.3;
      g.lineStyle(3, 0x6b4a2a, 1).beginPath();
      for (let i = 0; i <= 12; i++) {
        const u = -1 + (2 * i) / 12;
        const px = u * half;
        const py = grip + bulge * (1 - u * u);
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.strokePath();
      g.lineStyle(1, 0xeeeeee, 1).lineBetween(-half, grip, half, grip); // string
      break;
    }
  }
}
