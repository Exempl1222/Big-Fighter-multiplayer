import { ITEM_GRIP, isHeldKind, isUpright, itemKey, itemScale, type HeldKind } from './itemArt';
import Phaser from 'phaser';
import { TICK_HZ, skinnedRig, skinPose, solveRig, type CharacterDef, type ItemKind, type GearDef, type PartTransform, type Pose, type RigDef, type RigPart, type SkinDef } from '@bf/shared';
import { weaponShape, type WeaponShape } from './visuals';
import { fxKey, skinTextureKey, type FxSprite } from './skins';
import { HAND_AURAS, glowPulse, type AuraStyle } from './aura';
import { carryHeight, cycleFrame, cyclePhase, frameTextureKey, handOffset, overlayFrame, sideFrame, type FrameSet, type HandElement } from './frames';

type PartGfx = Phaser.GameObjects.Graphics | Phaser.GameObjects.Image;

/** Skin images behind the torso (back arm/leg) are shaded so the two limbs of a pair read apart. */
const BACK_SHADE = 0xc4c4cc;
const AURA_POOL = 24;
const FIST_GLOW_PX = 24;
/** Hand jets (a frame that lights both hands): particle speed px/s, life ms, particles per second, and the flare when they ignite. */
const JET = { speed: 150, life: 260, rate: 70, burstMs: 260, burst: 1.7 };

/** Cosmetic extras for one view: the skin's signature gear and/or an element aura. */
export interface ViewExtras { gear: boolean; aura: AuraStyle | null }

interface AuraParticle { x: number; y: number; vx: number; vy: number; age: number; color: number; spin: number; life: number; size: number; tex: FxSprite }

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
  private readonly heldImg: Phaser.GameObjects.Image;
  private heldKind: HeldKind | null = null;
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
  /** sprite overlay timing: the pose shown last, when it began, and whether to skip the overlay's intro */
  private lastPose: string | undefined;
  private poseMs = 0;
  private overSkip = false;
  /** lit hands of the frame on screen (FrameImage.fire), screen px and unit direction (y down) */
  private fire: { x: number; y: number; dx: number; dy: number; el?: HandElement }[] = [];
  private jetMs = -1;
  /** pixel flames on the lit hands (fx `flame1..4`, or `jet1..4` when both hands are lit) */
  private readonly flames: Phaser.GameObjects.Image[] = [];
  /** height of the raised hands above the feet while carrying something overhead (game px) */
  readonly carryHeight: number;
  /** height of the leading hand above the ground point in the sprite last drawn (game px); null for the rig or a frame with no grip */
  handHeight: number | null = null;
  private frameImgs = new Map<string, Phaser.GameObjects.Image>();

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
    const up = solveRig(this.rig, skinPose(rig.poses['holdOverhead'] ?? {}, skin), 1, scale).find((t) => t.name === 'armFrontLower');
    const set = frames ? carryHeight(frames) : null;
    this.carryHeight = set !== null ? set * scale : up ? -this.at(up, [0, -this.rig.parts.find((p) => p.name === 'armFrontLower')!.length], 1, 0, 0)[1] : 0;
    this.lowerArm = (this.rig.parts.find((p) => p.name === 'armFrontLower')?.length ?? 16) * scale;
    this.heldImg = scene.add.image(0, 0, itemKey('sword')).setVisible(false);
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
      this.frameImgs = new Map([...Object.values(frames.frames), ...Object.values(frames.fx ?? {})].map((f) => [f.image, scene.add.image(0, 0, frameTextureKey(frames, f.image)).setVisible(false)]));
      if (spriteTint !== null) for (const img of this.frameImgs.values()) img.setTint(spriteTint);
    }
    if (frames?.fx?.flame1) for (let i = 0; i < 2; i++) this.flames.push(scene.add.image(0, 0, frameTextureKey(frames, 'flame1')).setVisible(false));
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
  /** `copyTint`: a light shade that tells copies of one enemy apart (sprites only); a flash or status tint wins over it. */
  setLook(tint: number | null, alpha: number, copyTint: number | null = null): void {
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
    for (const img of this.frameImgs.values()) { applyTint(img, tint ?? copyTint); img.setAlpha(alpha); }
    this.weaponGfx?.setAlpha(alpha);
    this.heldImg.setAlpha(alpha);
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
    const out: Phaser.GameObjects.GameObject[] = [...this.objs.values(), ...this.frameImgs.values(), ...this.gear.map((g) => g.img), ...this.glows, ...this.pool, ...this.flames];
    if (this.weaponGfx) out.push(this.weaponGfx);
    out.push(this.heldImg);
    return out;
  }

  /** Show a held weapon or light thrown item in the front hand; null hides it. `crack`: wear shown on it (crackLevel). */
  setHeld(kind: ItemKind | null, crack: 0 | 1 | 2 = 0): void {
    this.heldKind = isHeldKind(kind) ? kind : null;
    this.weaponGfx?.setVisible(this.heldKind === null);
    if (this.heldKind) this.heldImg.setTexture(itemKey(this.heldKind, crack));
    else this.heldImg.setVisible(false);
  }

  /** Draw the held item gripped at (x, y), pointing `deg` (screen degrees, clockwise from right; ignored for one that stays upright); mirrored when facing left. */
  private placeHeld(kind: HeldKind, x: number, y: number, deg: number, facing: 1 | -1, depth: number): void {
    const [gx, gy] = ITEM_GRIP[kind], up = isUpright(kind);
    if (up) deg = facing === 1 ? 0 : 180;
    this.heldImg.setVisible(true).setScale(itemScale(this.heldImg, kind) * (up ? 1 : this.scale))
      .setFlipY(facing === -1).setOrigin(gx, facing === -1 ? 1 - gy : gy).setPosition(x, y).setAngle(deg).setDepth(depth);
  }

  /**
   * `poseName`: the rig pose the fighter is in (see fighterPoseRef); with a frame set that has art for it, the sprite is
   * drawn instead of the rig. Ground frames stand on the feet anchor; air frames hang from the hip at the rig's height.
   * `cycleTick`: ticks in the current state; `travel`: game px moved in it (walk and run cycles with a `step` play by this).
   */
  draw(pose: Pose, facing: 1 | -1, screenX: number, screenY: number, depth: number, poseName?: string, cycleTick = 0, travel?: number): void {
    const fp = poseName && this.frames ? this.frames.poses[poseName] : undefined;
    const phase = fp?.cycle ? cyclePhase(fp.cycle, cycleTick, travel) : 0;
    const fi = fp && this.frames ? sideFrame(this.frames, fp.cycle ? cycleFrame(fp.cycle, phase) : fp.frame, facing) : undefined;
    this.heldImg.setVisible(false);
    const hand = this.drawSprite(fi ?? null, fp, pose, facing, screenX, screenY, depth, phase);
    if (poseName !== this.lastPose) {
      this.overSkip = this.lastPose === 'defend:hit' && poseName === 'defend'; // a blocked hit is over: the shield is already up
      this.lastPose = poseName;
      this.poseMs = this.scene.time.now;
    }
    this.drawOverlay(fp, facing, screenX, screenY, depth);
    this.drawFlames(depth);
    const solved = solveRig(this.rig, skinPose(pose, this.skin), facing, this.scale);
    const spriteMode = fp !== undefined;
    for (const o of this.objs.values()) o.setVisible(!spriteMode);
    this.weaponGfx?.setVisible(!spriteMode && this.heldKind === null);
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
      if (!spriteMode && t.name === 'armFrontLower' && this.heldKind) {
        // in the fist, most of the way down the forearm and pointing along it
        const deg = 90 - t.angle, a = (deg * Math.PI) / 180, reach = this.lowerArm * 0.85;
        this.placeHeld(this.heldKind, screenX + t.x + Math.cos(a) * reach, screenY - t.y + Math.sin(a) * reach, deg, facing, depth + t.layer * 0.01 + this.depthBias + 0.006);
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
    if (this.gear.length || this.aura) this.drawExtras(solved, facing, screenX, screenY, depth, spriteMode ? hand : undefined);
  }

  /** Two hands lit with the same element blow jets; hands with an element of their own each burn quietly. */
  private jets(): boolean { return this.fire.length > 1 && !this.fire[0]!.el; }

  /** Hand fire of the frame on screen: a flame resting on one palm, or a jet from each hand that flares as it ignites. */
  private drawFlames(depth: number): void {
    const now = this.scene.time.now, jets = this.jets();
    if (!jets) this.jetMs = -1;
    else if (this.jetMs < 0) this.jetMs = now;
    const age = jets ? (now - this.jetMs) / JET.burstMs : 1;
    this.flames.forEach((img, i) => {
      const h = this.fire[i], set = this.frames!;
      // the grip hand (first) is busy while it holds an item
      if (!h || h.el === 'ice' || (i === 0 && this.heldKind)) { img.setVisible(false); return; }
      const f = set.fx![`${jets ? 'jet' : 'flame'}${(Math.floor(now / 70) + i * 2) % 4 + 1}`]!;
      const k = set.scale * this.scale * (age < 1 ? 1 + (JET.burst - 1) * (1 - age) : 1);
      img.setTexture(frameTextureKey(set, f.image)).setOrigin(f.anchor[0] / f.size[0], f.anchor[1] / f.size[1]).setScale(k).setPosition(h.x, h.y)
        .setAngle((Math.atan2(h.dx, -h.dy) * 180) / Math.PI).setAlpha(this.alpha).setDepth(depth + (i === 0 || h.el ? 0.056 : 0.046) + this.depthBias).setVisible(true);
    });
  }

  /** The effect sprite laid over the pose (a shield), timed from the moment the pose began. */
  private drawOverlay(fp: FrameSet['poses'][string] | undefined, facing: 1 | -1, sx: number, sy: number, depth: number): void {
    const o = fp?.over;
    if (!o || !this.frames) return;
    const ticks = ((this.scene.time.now - this.poseMs) / 1000) * TICK_HZ + (this.overSkip ? o.intro.length * o.ticks : 0);
    const f = this.frames.fx?.[overlayFrame(o, ticks)];
    const img = f && this.frameImgs.get(f.image);
    if (!f || !img) return;
    img.setVisible(true).setScale(this.frames.scale * this.scale).setAlpha(this.alpha)
      .setOrigin(facing === -1 ? 1 - f.anchor[0] / f.size[0] : f.anchor[0] / f.size[0], f.anchor[1] / f.size[1])
      .setFlipX(facing === -1).setPosition(sx, sy).setDepth(depth + 0.07 + this.depthBias);
  }

  /** Draws the frame (or hides them all) and returns the screen point of its leading hand, null when the frame has none marked. */
  private drawSprite(f: FrameSet['frames'][string] | null, fp: FrameSet['poses'][string] | undefined, pose: Pose, facing: 1 | -1, sx: number, sy: number, depth: number, phase: number): [number, number] | null {
    for (const [name, img] of this.frameImgs) {
      if (!f || name !== f.image) img.setVisible(false);
    }
    this.fire = [];
    this.handHeight = null;
    if (!f || !fp || !this.frames) return null;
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
    if (fp.cycle) { // a small hop per step (two steps per cycle): up at mid-step, down at contact
      const framesPerStep = Math.max(1, fp.cycle.frames.length / 2);
      y -= Math.abs(Math.sin((Math.PI * phase) / framesPerStep)) * fp.cycle.bob * this.scale;
    }
    img.setVisible(true).setScale(k)
      .setOrigin(facing === -1 ? 1 - f.anchor[0] / f.size[0] : f.anchor[0] / f.size[0], f.anchor[1] / f.size[1])
      .setFlipX(facing === -1).setPosition(sx, y).setAngle((fp.rotate ?? 0) * facing).setDepth(depth + 0.05 + this.depthBias);
    this.fire = (f.fire ?? []).map(([fx, fy, deg, el]) => {
      const a = (deg * Math.PI) / 180;
      return { x: sx + facing * (fx - f.anchor[0]) * k, y: y + (fy - f.anchor[1]) * k, dx: facing * Math.cos(a), dy: -Math.sin(a), el };
    });
    // a frame with no grip point (kicks, rolls) is drawn without the weapon: the sprite is never swapped for the rig
    const at = handOffset(f, fp.rotate);
    if (!at || !f.grip) return null;
    const hand: [number, number] = [sx + facing * at[0] * k, y + at[1] * k];
    this.handHeight = sy - hand[1];
    if (this.heldKind) {
      const deg = f.grip[2];
      this.placeHeld(this.heldKind, hand[0], hand[1], facing === 1 ? -deg : 180 + deg, facing, depth + (f.tucked ? 0.044 : 0.06) + this.depthBias);
    }
    return f.tucked || f.unlit ? null : hand;
  }

  /** Screen point of `local` (part frame: x forward, y up, rig px) on solved part `t`. */
  private at(t: PartTransform, local: readonly [number, number], facing: 1 | -1, sx: number, sy: number): [number, number] {
    const a = (t.angle * facing * Math.PI) / 180; // t.angle already carries facing; undo it for the part frame
    const c = Math.cos(a), s = Math.sin(a);
    const dx = facing * (local[0] * c - local[1] * s) * this.scale;
    const dy = (local[0] * s + local[1] * c) * this.scale;
    return [sx + t.x + dx, sy - (t.y + dy)];
  }

  /**
   * Costume gear and the element aura. `hand`: undefined on the rig (the glow sits on both of its fists); with a sprite, the
   * drawn leading hand, or null when the frame has none marked (rolls, kicks): then the fists do not glow. Frames mark one hand only.
   */
  private drawExtras(solved: PartTransform[], facing: 1 | -1, sx: number, sy: number, depth: number, hand?: [number, number] | null): void {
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
    const jets = this.jets();
    const flare = jets && now - this.jetMs < JET.burstMs ? JET.burst : 1;
    const lit = this.fire.slice(this.heldKind ? 1 : 0); // the grip hand is busy while it holds an item
    this.glows.forEach((g, i) => g.setVisible(this.fire.length > 0 || hand === undefined || (hand !== null && i === 0)));
    if (this.fire.length) this.glows.forEach((g, i) => {
      const h = this.fire[i];
      g.setTint(h?.el ? HAND_AURAS[h.el].glow : aura.glow).setPosition(h?.x ?? 0, h?.y ?? 0).setDepth(depth + (i === 0 || h?.el ? 0.055 : 0.045) + this.depthBias).setAlpha(h && lit.includes(h) ? Math.min(1, pulse * flare) : 0);
    });
    else if (hand) this.glows[0]!.setPosition(hand[0], hand[1]).setDepth(depth + 0.055 + this.depthBias).setAlpha(pulse);
    else fists.forEach((f, i) => {
      this.glows[i]!.setPosition(f.p[0], f.p[1]).setDepth(layerDepth(f.t.layer) + 0.004).setAlpha(i === 0 ? pulse : pulse * 0.6);
    });

    // spawn
    const src = (): [number, number] => {
      const n = this.emitN++;
      if (aura.source === 'fists') return hand ?? fists[n % 2]!.p;
      if (aura.source === 'feet') {
        const name = n % 2 ? 'legFrontLower' : 'legBackLower';
        const t = byName.get(name)!;
        return this.at(t, [0, -this.rig.parts.find((p) => p.name === name)!.length], facing, sx, sy);
      }
      const torso = this.rig.parts.find((p) => p.name === 'torso')!;
      return this.at(byName.get('torso')!, [0, torso.length * 0.45], facing, sx, sy);
    };
    const r = (lo: number, hi: number) => lo + Math.random() * (hi - lo); // cosmetic only, never the sim
    if (this.fire.length || aura.source !== 'fists' || hand !== null) this.emitAcc += (jets ? JET.rate * flare : aura.rate) * dt;
    while (this.emitAcc >= 1 && this.particles.length < AURA_POOL && this.alpha > 0.3) {
      this.emitAcc -= 1;
      if (this.fire.length) {
        const h = lit[this.emitN++ % Math.max(1, lit.length)];
        if (!h) continue;
        const style = h.el ? HAND_AURAS[h.el] : aura;
        const v = jets ? JET.speed * flare * r(0.7, 1.1) : r(35, 65), j = r(-0.18, 0.18);
        this.particles.push({
          x: h.x + r(-1.5, 1.5) * this.scale, y: h.y + r(-1.5, 1.5) * this.scale, vx: (h.dx - h.dy * j) * v, vy: (h.dy + h.dx * j) * v,
          age: 0, tex: style.tex, color: style.colors[Math.floor(Math.random() * style.colors.length)]!, spin: (Math.atan2(h.dx, -h.dy) * 180) / Math.PI,
          life: jets ? JET.life : style.life * 0.7, size: jets ? style.size * 1.1 * flare : style.size,
        });
        continue;
      }
      const [px, py] = src();
      const sp = aura.spread * this.scale;
      const vx = r(aura.vx[0], aura.vx[1]) * facing, vy = r(aura.vy[0], aura.vy[1]);
      this.particles.push({
        x: px + r(-sp, sp), y: py + r(-sp, sp), vx, vy,
        age: 0, tex: aura.tex, color: aura.colors[Math.floor(Math.random() * aura.colors.length)]!, spin: aura.points ? (Math.atan2(vy, vx) * 180) / Math.PI : aura.tex === 'rune' ? 0 : r(0, 360), life: aura.life, size: aura.size,
      });
    }
    if (this.emitAcc > 1) this.emitAcc = 1;
    // move + draw
    for (const p of this.particles) { p.age += dt * 1000; p.x += p.vx * dt * this.scale; p.y += p.vy * dt * this.scale; }
    this.particles = this.particles.filter((p) => p.age < p.life);
    this.pool.forEach((img, i) => {
      const p = this.particles[i];
      if (!p) { img.setVisible(false); return; }
      const k = 1 - p.age / p.life;
      const fade = Math.min(1, k * 2.5) * Math.min(1, (p.age / p.life) * 6 + 0.3);
      img.setTexture(fxKey(p.tex)).setVisible(true).setPosition(p.x, p.y).setTint(p.color).setAlpha(aura.alpha * fade * this.alpha)
        .setAngle(p.spin + aura.spin * (p.age / 1000)).setScale((p.size * this.scale * (0.6 + 0.4 * k)) / img.width)
        .setDepth(depth + 0.06 + this.depthBias);
    });
  }

  destroy(): void {
    this.weaponGfx?.destroy();
    this.heldImg.destroy();
    for (const g of this.gear) g.img.destroy();
    for (const o of [...this.glows, ...this.pool, ...this.flames]) o.destroy();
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
function drawWeapon(g: Phaser.GameObjects.Graphics, w: WeaponShape, l: number): void {
  const grip = l * 0.85;
  switch (w.kind) {
    case 'blade':
      g.fillStyle(0x6b4a2a, 1).fillRect(-3, grip - 4, 6, 8); // hilt
      g.fillStyle(0x3a2a18, 1).fillRect(-6, grip + 2, 12, 3); // guard
      g.fillStyle(0xe9eef2, 1).fillRect(-2.5, grip + 5, 5, w.length);
      g.lineStyle(1, 0x7a8590, 1).strokeRect(-2.5, grip + 5, 5, w.length);
      break;
    case 'spear':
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
