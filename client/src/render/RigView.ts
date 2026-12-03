import Phaser from 'phaser';
import { solveRig, type CharacterDef, type Pose, type RigDef, type RigPart } from '@bf/shared';
import { weaponShape, type WeaponShape } from './visuals';

type PartGfx = Phaser.GameObjects.Graphics | Phaser.GameObjects.Image;

/** Draws a solved cutout rig. Part shapes extend from the pivot (sprite px, origin top-left, y down). */
export class RigView {
  private readonly objs = new Map<string, PartGfx>();
  private readonly weapon: WeaponShape | null;
  private weaponGfx: Phaser.GameObjects.Graphics | null = null;
  private curTint: number;

  constructor(
    scene: Phaser.Scene,
    private readonly rig: RigDef,
    private readonly baseTint: number,
    private readonly scale: number,
    /** Tiny per-fighter depth offset (below the layer step) so overlapping rigs draw as units. */
    private readonly depthBias = 0,
    weapon?: CharacterDef['weapon'],
  ) {
    this.curTint = baseTint;
    for (const part of rig.parts) {
      this.objs.set(part.name, this.make(scene, part, baseTint));
    }
    this.weapon = weaponShape(weapon, scale);
    if (this.weapon && rig.parts.some((p) => p.name === 'armFrontLower')) {
      this.weaponGfx = scene.add.graphics();
      drawWeapon(this.weaponGfx, this.weapon, rig.parts.find((p) => p.name === 'armFrontLower')!.length * scale);
    }
  }

  /** Status tint (null = natural colour) and overall alpha. Graphics parts are redrawn only when the tint changes. */
  setLook(tint: number | null, alpha: number): void {
    const t = tint ?? this.baseTint;
    if (t !== this.curTint) {
      this.curTint = t;
      for (const part of this.rig.parts) {
        const o = this.objs.get(part.name)!;
        if (o instanceof Phaser.GameObjects.Image) { if (tint === null) o.clearTint(); else o.setTint(t); }
        else { o.clear(); this.paint(o, part, t); }
      }
    }
    for (const o of this.objs.values()) o.setAlpha(alpha);
    this.weaponGfx?.setAlpha(alpha);
  }

  private make(scene: Phaser.Scene, part: RigPart, tint: number): PartGfx {
    const s = this.scale;
    const w = part.width * s;
    const l = part.length * s;
    if (part.sprite && scene.textures.exists(part.sprite)) {
      return scene.add.image(0, 0, part.sprite).setOrigin(part.pivot[0] / part.width, part.pivot[1] / part.length).setDisplaySize(w, l);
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

  objects(): PartGfx[] {
    return this.weaponGfx ? [...this.objs.values(), this.weaponGfx] : [...this.objs.values()];
  }

  draw(pose: Pose, facing: 1 | -1, screenX: number, screenY: number, depth: number): void {
    for (const t of solveRig(this.rig, pose, facing, this.scale)) {
      const o = this.objs.get(t.name);
      if (!o) continue;
      // solved: y up, CCW-positive degrees; Phaser: y down, clockwise-positive
      o.setPosition(screenX + t.x, screenY - t.y);
      o.setAngle(-t.angle);
      o.setDepth(depth + t.layer * 0.01 + this.depthBias);
      if (t.name === 'armFrontLower' && this.weaponGfx) {
        this.weaponGfx.setPosition(screenX + t.x, screenY - t.y).setAngle(-t.angle).setDepth(depth + t.layer * 0.01 + this.depthBias + 0.005);
      }
      if (o instanceof Phaser.GameObjects.Image) {
        // sprites: mirror and flip the pivot x so the limb hangs from the same joint
        const part = this.rig.parts.find((p) => p.name === t.name)!;
        o.setFlipX(facing === -1);
        o.setOrigin(facing === -1 ? 1 - part.pivot[0] / part.width : part.pivot[0] / part.width, part.pivot[1] / part.length);
      }
    }
  }

  destroy(): void {
    this.weaponGfx?.destroy();
    for (const o of this.objs.values()) o.destroy();
    this.objs.clear();
  }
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
