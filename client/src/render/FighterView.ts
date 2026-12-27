import Phaser from 'phaser';
import { TICK_HZ, solveRig, type ItemKind, type PartTransform, type Pose, type RigDef } from '@bf/shared';
import { ITEM_GRIP, isHeldKind, isUpright, itemKey, itemScale, type HeldKind } from './itemArt';
import { fxKey, type FxSprite } from './art';
import { HAND_AURAS, glowPulse, type AuraStyle } from './aura';
import { carryHeight, cycleFrame, cyclePhase, frameTextureKey, handOffset, overlayFrame, posedIn, sideFrame, type FrameSet, type HandElement } from './frames';

const AURA_POOL = 24;
const FIST_GLOW_PX = 24;
/** The sprites stand on shorter legs than the rig the poses are written for: rig heights (hips, feet) shrink by this. */
const RIG_TO_ART = 0.59;
/** Middle of the drawn body above its hips, as a share of the rig's torso length. */
const BODY_MID = 0.83;
/** Hand jets (a frame that lights both hands): particle speed px/s, life ms, particles per second, and the flare when they ignite. */
const JET = { speed: 150, life: 260, rate: 70, burstMs: 260, burst: 1.7 };

/** Looks of one view: what tells it from another drawing of the same fighter. */
export interface ViewLook {
  /** Tiny depth offset (below the layer step) so overlapping fighters draw as units. */ depthBias?: number;
  /** Tint worn whenever no flash or status tint is (the Hollowed curse, same-character seats, afterimages); none keeps the art's colours. */ tint?: number | null;
  /** element aura; none for clones and afterimages */ aura?: AuraStyle | null;
}

interface AuraParticle { x: number; y: number; vx: number; vy: number; age: number; color: number; spin: number; life: number; size: number; tex: FxSprite }

/** Draws a fighter from its sprite frames (render/frames.ts), with the item in its hand, its hand fire and its element aura. */
export class FighterView {
  private readonly depthBias: number;
  private readonly restTint: number | null;
  /** a picked-up weapon or light item, drawn in the leading hand */
  private readonly heldImg: Phaser.GameObjects.Image;
  private heldKind: HeldKind | null = null;
  private alpha = 1;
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
  /** height of the leading hand above the ground point in the sprite last drawn (game px); null for a frame with no grip */
  handHeight: number | null = null;
  private readonly frameImgs: Map<string, Phaser.GameObjects.Image>;

  constructor(private readonly scene: Phaser.Scene, private readonly rig: RigDef, private readonly frames: FrameSet, private readonly scale: number, look: ViewLook = {}) {
    this.depthBias = look.depthBias ?? 0;
    this.restTint = look.tint ?? null;
    this.carryHeight = carryHeight(frames)! * scale; // every set has the arms-up frame (client/test/carry.test.ts)
    this.heldImg = scene.add.image(0, 0, itemKey('sword')).setVisible(false);
    this.frameImgs = new Map([...Object.values(frames.frames), ...Object.values(frames.fx ?? {})].map((f) => [f.image, scene.add.image(0, 0, frameTextureKey(frames, f.image)).setVisible(false)]));
    for (const img of this.frameImgs.values()) applyTint(img, this.restTint);
    if (frames.fx?.flame1) for (let i = 0; i < 2; i++) this.flames.push(scene.add.image(0, 0, frameTextureKey(frames, 'flame1')).setVisible(false));
    this.aura = look.aura ?? null;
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

  /** Flash or status tint (null = none) and overall alpha. `copyTint`: a light shade that tells copies of one enemy apart; a flash or status tint wins over it. */
  setLook(tint: number | null, alpha: number, copyTint: number | null = null): void {
    for (const img of this.frameImgs.values()) { applyTint(img, tint ?? copyTint ?? this.restTint); img.setAlpha(alpha); }
    this.heldImg.setAlpha(alpha);
    this.alpha = alpha;
  }

  objects(): Phaser.GameObjects.GameObject[] {
    return [...this.frameImgs.values(), ...this.glows, ...this.pool, ...this.flames, this.heldImg];
  }

  /** Show a held weapon or light thrown item in the front hand; null hides it. `crack`: wear shown on it (crackLevel). */
  setHeld(kind: ItemKind | null, crack: 0 | 1 | 2 = 0): void {
    this.heldKind = isHeldKind(kind) ? kind : null;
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
   * `poseName`: the pose the fighter is in (see fighterPoseRef and spritePose), `pose` its rig angles (hip height in the air,
   * and where the aura comes from). Ground frames stand on the feet anchor; air frames hang from the hip at the pose's height.
   * `cycleTick`: ticks in the current state; `travel`: game px moved in it (walk and run cycles with a `step` play by this).
   */
  draw(pose: Pose, facing: 1 | -1, screenX: number, screenY: number, depth: number, poseName: string, cycleTick = 0, travel?: number): void {
    const fp = this.frames.poses[posedIn(this.frames, poseName)]!;
    const phase = fp.cycle ? cyclePhase(fp.cycle, cycleTick, travel) : 0;
    const frame = sideFrame(this.frames, fp.cycle ? cycleFrame(fp.cycle, phase) : fp.frame, facing)!;
    this.heldImg.setVisible(false);
    const hand = this.drawSprite(frame, fp, pose, facing, screenX, screenY, depth, phase);
    if (poseName !== this.lastPose) {
      this.overSkip = this.lastPose === 'defend:hit' && poseName === 'defend'; // a blocked hit is over: the shield is already up
      this.lastPose = poseName;
      this.poseMs = this.scene.time.now;
    }
    this.drawOverlay(fp, facing, screenX, screenY, depth);
    this.drawFlames(depth);
    if (this.aura) this.drawAura(this.aura, pose, facing, screenX, screenY, depth, hand);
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
      const h = this.fire[i], set = this.frames;
      // the grip hand (first) is busy while it holds an item
      if (!h || h.el === 'ice' || (i === 0 && this.heldKind)) { img.setVisible(false); return; }
      const f = set.fx![`${jets ? 'jet' : 'flame'}${(Math.floor(now / 70) + i * 2) % 4 + 1}`]!;
      const k = set.scale * this.scale * (age < 1 ? 1 + (JET.burst - 1) * (1 - age) : 1);
      img.setTexture(frameTextureKey(set, f.image)).setOrigin(f.anchor[0] / f.size[0], f.anchor[1] / f.size[1]).setScale(k).setPosition(h.x, h.y)
        .setAngle((Math.atan2(h.dx, -h.dy) * 180) / Math.PI).setAlpha(this.alpha).setDepth(depth + (i === 0 || h.el ? 0.056 : 0.046) + this.depthBias).setVisible(true);
    });
  }

  /** The effect sprite laid over the pose (a shield), timed from the moment the pose began. */
  private drawOverlay(fp: FrameSet['poses'][string], facing: 1 | -1, sx: number, sy: number, depth: number): void {
    const o = fp.over;
    if (!o) return;
    const ticks = ((this.scene.time.now - this.poseMs) / 1000) * TICK_HZ + (this.overSkip ? o.intro.length * o.ticks : 0);
    const f = this.frames.fx?.[overlayFrame(o, ticks)];
    const img = f && this.frameImgs.get(f.image);
    if (!f || !img) return;
    img.setVisible(true).setScale(this.frames.scale * this.scale).setAlpha(this.alpha)
      .setOrigin(facing === -1 ? 1 - f.anchor[0] / f.size[0] : f.anchor[0] / f.size[0], f.anchor[1] / f.size[1])
      .setFlipX(facing === -1).setPosition(sx, sy).setDepth(depth + 0.07 + this.depthBias);
  }

  /** Draws the frame and returns the screen point of its leading hand, null when the frame has none marked. */
  private drawSprite(f: FrameSet['frames'][string], fp: FrameSet['poses'][string], pose: Pose, facing: 1 | -1, sx: number, sy: number, depth: number, phase: number): [number, number] | null {
    for (const [name, img] of this.frameImgs) {
      if (name !== f.image) img.setVisible(false);
    }
    this.fire = [];
    this.handHeight = null;
    const img = this.frameImgs.get(f.image)!;
    const k = this.frames.scale * this.scale;
    let y = sy;
    if (fp.lift !== undefined) {
      y = sy - fp.lift * k;
    } else if (f.air || fp.air) {
      // hang the hips (the anchor) at the standing hip height plus the pose's rootY
      const rootY = (pose['rootY'] ?? 0) * RIG_TO_ART;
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
    // a frame with no grip point (kicks, rolls) is drawn without the held item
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

  /** Where the body (its middle) or a foot is, screen px, read off the solved rig. */
  private bodyPoint(solved: ReadonlyMap<string, PartTransform>, part: 'torso' | 'legFrontLower' | 'legBackLower', facing: 1 | -1, sx: number, sy: number): [number, number] {
    const t = solved.get(part)!, length = this.rig.parts.find((p) => p.name === part)!.length * RIG_TO_ART * this.scale;
    const along = part === 'torso' ? length * BODY_MID : -length, a = (t.angle * facing * Math.PI) / 180; // t.angle already carries facing
    return [sx + t.x - facing * along * Math.sin(a), sy - t.y - along * Math.cos(a)];
  }

  /** The element aura. `hand`: the drawn leading hand, or null when the frame has none marked (rolls, kicks): then it does not glow. */
  private drawAura(aura: AuraStyle, pose: Pose, facing: 1 | -1, sx: number, sy: number, depth: number, hand: [number, number] | null): void {
    const now = this.scene.time.now;
    const dt = this.lastMs < 0 || now - this.lastMs > 100 ? 0 : (now - this.lastMs) / 1000;
    this.lastMs = now;
    const solved = new Map(solveRig(this.rig, pose, facing, this.scale * RIG_TO_ART).map((t) => [t.name, t]));
    const pulse = glowPulse(now) * this.alpha;
    const jets = this.jets();
    const flare = jets && now - this.jetMs < JET.burstMs ? JET.burst : 1;
    const lit = this.fire.slice(this.heldKind ? 1 : 0); // the grip hand is busy while it holds an item
    this.glows.forEach((g, i) => g.setVisible(this.fire.length > 0 || (hand !== null && i === 0)));
    if (this.fire.length) this.glows.forEach((g, i) => {
      const h = this.fire[i];
      g.setTint(h?.el ? HAND_AURAS[h.el].glow : aura.glow).setPosition(h?.x ?? 0, h?.y ?? 0).setDepth(depth + (i === 0 || h?.el ? 0.055 : 0.045) + this.depthBias).setAlpha(h && lit.includes(h) ? Math.min(1, pulse * flare) : 0);
    });
    else if (hand) this.glows[0]!.setPosition(hand[0], hand[1]).setDepth(depth + 0.055 + this.depthBias).setAlpha(pulse);

    // spawn
    const src = (): [number, number] => {
      const n = this.emitN++;
      if (aura.source === 'fists' && hand) return hand;
      return this.bodyPoint(solved, aura.source !== 'feet' ? 'torso' : n % 2 ? 'legFrontLower' : 'legBackLower', facing, sx, sy);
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
    this.heldImg.destroy();
    for (const o of [...this.glows, ...this.pool, ...this.flames]) o.destroy();
    for (const o of this.frameImgs.values()) o.destroy();
    this.frameImgs.clear();
  }
}

/** White is the hit flash: a multiply tint of white is invisible on art, so it fills the silhouette instead. */
function applyTint(o: Phaser.GameObjects.Image, tint: number | null): void {
  if (tint === null) o.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  else o.setTint(tint).setTintMode(tint === 0xffffff ? Phaser.TintModes.FILL : Phaser.TintModes.MULTIPLY);
}
