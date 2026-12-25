import Phaser from 'phaser';
import { nearestEnemy, type Fighter, type Helper, type Pose, type RigDef, type World } from '@bf/shared';
import { RigView } from './RigView';
import { framesFor } from './frames';
import { fighterPoseRef, spritePose } from './pose';
import { skinFor } from './skins';
import { fxAnimKey, hasFxAnim, placeFxAnim } from './fxAnim';
import { afterimageEntry } from './visuals';

type Project = (x: number, y: number, z: number) => [number, number];
type PoseFn = (rig: RigDef, f: Fighter) => Pose;
/** Drawn height of a turret, game px. */
const TURRET_H = 46;
const AFTERIMAGE_ALPHA = 0.4;
/** A clone is solid enough to read as a fighter, but see-through and accent-tinted so it is never mistaken for the real one. */
const CLONE_ALPHA = 0.7;

/** The sprite pose for a clone or afterimage, so it wears its owner's frames like the real fighter; the rig pose name when there are none. */
function spriteName(f: Fighter): string {
  const cur = fighterPoseRef(f).cur, set = framesFor(f.def.id);
  return set ? spritePose(f, cur, (p) => p in set.poses) : cur;
}

/** Per-helper views keyed by helper id: turrets are drawn shapes, afterimages are a ghost rig built from the tape. */
export class HelperViews {
  private readonly turrets = new Map<number, Phaser.GameObjects.Graphics>();
  /** pixel-art turrets by helper id */
  private readonly turretArt = new Map<number, Phaser.GameObjects.Image>();
  private readonly ghosts = new Map<number, RigView>();
  private readonly clones = new Map<number, RigView>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly rig: RigDef,
    private readonly poseOf: PoseFn,
    private readonly onCreate: (o: Phaser.GameObjects.GameObject) => void,
  ) {}

  update(w: World, project: Project, shadows: Phaser.GameObjects.Graphics): void {
    const live = new Set<number>();
    for (const h of w.helpers) {
      live.add(h.id);
      if (h.kind === 'turret') this.drawTurret(w, h, project, shadows);
      else if (h.kind === 'clone') this.drawClone(w, h, project, shadows);
      else this.drawGhost(w, h, project, shadows);
    }
    for (const [id, v] of this.clones) if (!live.has(id)) { v.destroy(); this.clones.delete(id); }
    for (const [id, g] of this.turrets) if (!live.has(id)) { g.destroy(); this.turrets.delete(id); }
    for (const [id, o] of this.turretArt) if (!live.has(id)) { o.destroy(); this.turretArt.delete(id); }
    for (const [id, v] of this.ghosts) if (!live.has(id)) { v.destroy(); this.ghosts.delete(id); }
  }

  private drawTurret(w: World, t: Extract<Helper, { kind: 'turret' }>, project: Project, shadows: Phaser.GameObjects.Graphics): void {
    if (hasFxAnim(this.scene, 'turret')) { this.drawTurretArt(w, t, project, shadows); return; }
    let g = this.turrets.get(t.id);
    if (!g) { g = this.scene.add.graphics(); this.turrets.set(t.id, g); this.onCreate(g); }
    const [sx, sy] = project(t.x, 0, t.z);
    shadows.fillEllipse(sx, sy, 44, 10);
    const target = nearestEnemy(w, t);
    const dx = target ? target.x - t.x : 1;
    const dir = dx < 0 ? -1 : 1;
    const dz = target ? (target.z - t.z) * 0.25 : 0;
    const ang = Math.atan2(Math.max(-12, Math.min(12, dz)), 40) * dir;
    const oc = t.overclockLeft > 0;
    g.clear().setPosition(sx, sy).setDepth(t.z + 0.2);
    // legs
    g.lineStyle(3, 0x4a3d2a, 1);
    g.lineBetween(-10, -14, -16, 0).lineBetween(10, -14, 16, 0).lineBetween(0, -14, 0, 0);
    // box body
    g.fillStyle(0x7a6a55, 1).fillRect(-14, -34, 28, 22);
    g.lineStyle(2, 0x3d3223, 1).strokeRect(-14, -34, 28, 22);
    g.fillStyle(oc ? 0xffd23a : 0x5e4a2a, 1).fillCircle(0, -23, 5);
    // barrel pointing at the target
    const bx = Math.cos(ang) * dir, by = Math.sin(ang);
    g.lineStyle(7, 0x4a4a4a, 1).lineBetween(0, -26, bx * 28, -26 + by * 28 * dir);
    g.lineStyle(3, 0x8a8a8a, 1).lineBetween(0, -26, bx * 26, -26 + by * 26 * dir);
    if (oc) g.lineStyle(2, 0xffd23a, 0.6 + 0.3 * Math.sin(t.age)).strokeRect(-17, -37, 34, 28);
  }

  /** The turret sprite: turns to its target, unfolds as it lands, kicks back on each shot and glows while overclocked. */
  private drawTurretArt(w: World, t: Extract<Helper, { kind: 'turret' }>, project: Project, shadows: Phaser.GameObjects.Graphics): void {
    let o = this.turretArt.get(t.id);
    if (!o) { o = this.scene.add.image(0, 0, fxAnimKey('turret')); this.turretArt.set(t.id, o); this.onCreate(o); }
    const [sx, sy] = project(t.x, 0, t.z), target = nearestEnemy(w, t), flip = !!target && target.x < t.x;
    shadows.fillEllipse(sx, sy, 44, 10);
    const shot = w.projectiles.some((p) => p.ownerId === t.ownerId && p.defKey === 'bolt' && p.age < 3 && Math.abs(p.x - t.x) < 45);
    placeFxAnim(o, 'turret', t.age, sx + (shot ? (flip ? 3 : -3) : 0), sy + 2, TURRET_H * Math.min(1, 0.3 + t.age * 0.12), flip).setDepth(t.z + 0.2);
    if (t.overclockLeft > 0 && t.age % 6 < 3) o.setTint(0xffd98a); else o.clearTint();
  }

  private drawGhost(w: World, h: Extract<Helper, { kind: 'afterimage' }>, project: Project, shadows: Phaser.GameObjects.Graphics): void {
    const owner = w.fighters[h.ownerId];
    const e = afterimageEntry(h.tape, h.age);
    let v = this.ghosts.get(h.id);
    if (!owner || !e) {
      // nothing to replay: never leave a frozen ghost on screen
      if (v) { v.destroy(); this.ghosts.delete(h.id); }
      return;
    }
    if (!v) {
      v = new RigView(this.scene, this.rig, owner.def.theme.accent, owner.def.rigScale, 0.00005, owner.def.weapon, skinFor(owner.def.id), owner.def.theme.accent, undefined, framesFor(owner.def.id));
      v.setLook(null, AFTERIMAGE_ALPHA);
      this.ghosts.set(h.id, v);
      for (const o of v.objects()) this.onCreate(o);
    }
    const [sx, sy] = project(e.x, e.y, e.z);
    const [, gy] = project(e.x, 0, e.z);
    shadows.fillEllipse(sx, gy, 60 * owner.def.rigScale * 0.7, 10);
    // tape entries carry the move/frame but not the in-frame tick: show the frame's own pose
    const ghost = { ...owner, ...e, frameTick: 0, stateTick: 0 } as Fighter;
    v.draw(this.poseOf(this.rig, ghost), e.facing, sx, sy, e.z, spriteName(ghost));
  }

  private drawClone(w: World, h: Extract<Helper, { kind: 'clone' }>, project: Project, shadows: Phaser.GameObjects.Graphics): void {
    const owner = w.fighters[h.ownerId];
    if (!owner) return;
    let v = this.clones.get(h.id);
    if (!v) {
      v = new RigView(this.scene, this.rig, owner.def.theme.accent, owner.def.rigScale, 0.00005, owner.def.weapon, skinFor(owner.def.id), owner.def.theme.accent, undefined, framesFor(owner.def.id));
      this.clones.set(h.id, v);
      for (const o of v.objects()) this.onCreate(o);
    }
    const b = h.body;
    // glitch flicker: a dip in alpha every few ticks, and a faster one in its last second
    const flick = (h.age % 9 === 0) || (h.ttl - h.age < 30 && h.age % 3 === 0);
    v.setLook(owner.def.theme.accent, flick ? CLONE_ALPHA * 0.45 : CLONE_ALPHA);
    const [sx, sy] = project(b.x, b.y, b.z);
    const [, gy] = project(b.x, 0, b.z);
    shadows.fillEllipse(sx, gy, 60 * owner.def.rigScale * 0.7, 10);
    const body = { ...owner, ...b } as unknown as Fighter;
    v.draw(this.poseOf(this.rig, body), b.facing, sx, sy, b.z, spriteName(body), body.stateTick);
  }

  destroy(): void {
    for (const g of this.turrets.values()) g.destroy();
    for (const o of this.turretArt.values()) o.destroy();
    this.turretArt.clear();
    for (const v of this.ghosts.values()) v.destroy();
    for (const v of this.clones.values()) v.destroy();
    this.turrets.clear();
    this.ghosts.clear();
    this.clones.clear();
  }
}
