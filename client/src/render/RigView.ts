import Phaser from 'phaser';
import { solveRig, type Pose, type RigDef, type RigPart } from '@bf/shared';

type PartGfx = Phaser.GameObjects.Graphics | Phaser.GameObjects.Image;

/** Draws a solved cutout rig. Part shapes extend from the pivot (sprite px, origin top-left, y down). */
export class RigView {
  private readonly objs = new Map<string, PartGfx>();

  constructor(
    scene: Phaser.Scene,
    private readonly rig: RigDef,
    tint: number,
    private readonly scale: number,
    /** Tiny per-fighter depth offset (below the layer step) so overlapping rigs draw as units. */
    private readonly depthBias = 0,
  ) {
    for (const part of rig.parts) {
      this.objs.set(part.name, this.make(scene, part, tint));
    }
  }

  private make(scene: Phaser.Scene, part: RigPart, tint: number): PartGfx {
    const s = this.scale;
    const w = part.width * s;
    const l = part.length * s;
    const px = part.pivot[0] * s;
    const py = part.pivot[1] * s;
    if (part.sprite && scene.textures.exists(part.sprite)) {
      return scene.add.image(0, 0, part.sprite).setOrigin(part.pivot[0] / part.width, part.pivot[1] / part.length).setDisplaySize(w, l);
    }
    const g = scene.add.graphics();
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
    return g;
  }

  objects(): PartGfx[] {
    return [...this.objs.values()];
  }

  draw(pose: Pose, facing: 1 | -1, screenX: number, screenY: number, depth: number): void {
    for (const t of solveRig(this.rig, pose, facing, this.scale)) {
      const o = this.objs.get(t.name);
      if (!o) continue;
      // solved: y up, CCW-positive degrees; Phaser: y down, clockwise-positive
      o.setPosition(screenX + t.x, screenY - t.y);
      o.setAngle(-t.angle);
      o.setDepth(depth + t.layer * 0.01 + this.depthBias);
      if (o instanceof Phaser.GameObjects.Image) {
        // sprites: mirror and flip the pivot x so the limb hangs from the same joint
        const part = this.rig.parts.find((p) => p.name === t.name)!;
        o.setFlipX(facing === -1);
        o.setOrigin(facing === -1 ? 1 - part.pivot[0] / part.width : part.pivot[0] / part.width, part.pivot[1] / part.length);
      }
    }
  }

  destroy(): void {
    for (const o of this.objs.values()) o.destroy();
    this.objs.clear();
  }
}
