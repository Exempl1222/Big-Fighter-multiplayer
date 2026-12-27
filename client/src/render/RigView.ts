import Phaser from 'phaser';
import { solveRig, type Pose, type RigDef, type RigPart } from '@bf/shared';

/** Draws a solved rig as plain shapes: for the pose tools (?scene=rig, ?scene=sheet) only. In game a fighter is a FighterView. */
export class RigView {
  private readonly parts = new Map<string, Phaser.GameObjects.Graphics>();

  constructor(scene: Phaser.Scene, private readonly rig: RigDef, tint: number, private readonly scale: number) {
    for (const part of rig.parts) this.parts.set(part.name, this.shape(scene.add.graphics(), part, tint));
  }

  /** Part shapes extend from the pivot (rig px, origin top-left, y down). */
  private shape(g: Phaser.GameObjects.Graphics, part: RigPart, tint: number): Phaser.GameObjects.Graphics {
    const s = this.scale, w = part.width * s, l = part.length * s, px = part.pivot[0] * s, py = part.pivot[1] * s;
    const dark = Phaser.Display.Color.IntegerToColor(tint).darken(40).color;
    g.fillStyle(tint, 1).lineStyle(2, dark, 1);
    if (part.shape === 'circle') return g.fillCircle(w / 2 - px, l / 2 - py, w / 2).strokeCircle(w / 2 - px, l / 2 - py, w / 2);
    const r = Math.min(w, l) / 2;
    g.fillRoundedRect(-px, -py, w, l, r).strokeRoundedRect(-px, -py, w, l, r);
    return g.fillCircle(0, 0, w / 2).strokeCircle(0, 0, w / 2); // joint disc at the pivot, so limbs read as connected
  }

  draw(pose: Pose, facing: 1 | -1, screenX: number, screenY: number, depth: number): void {
    // solved: y up, CCW-positive degrees; Phaser: y down, clockwise-positive
    for (const t of solveRig(this.rig, pose, facing, this.scale)) this.parts.get(t.name)!.setPosition(screenX + t.x, screenY - t.y).setAngle(-t.angle).setDepth(depth + t.layer * 0.01);
  }
}
