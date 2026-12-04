import Phaser from 'phaser';
import { CRATE_SIZE, lerpPose, type Fighter, type Pose, type RigDef, type StageDef, type World } from '@bf/shared';
import { Hud } from '../hud';
import { effectsFor, fxHash, particleVelocity, type Effect, type FxContext, type ParticleStyle } from '../fx';
import { RigView } from './RigView';
import { ProjectileViews } from './ProjectileView';
import { HelperViews } from './HelperView';
import { StatusView } from './StatusView';
import { statusVisual } from './visuals';
import { teamColor } from '../teams';

export const SCREEN_W = 960;
export const SCREEN_H = 540;
const CAMERA_MARGIN = 240; // screen px kept free around the outermost fighters
const PARTICLE_LIFE_MS = 420;

interface Particle { style: ParticleStyle; x: number; y: number; z: number; vx: number; vy: number; age: number; color: number }

export interface Offset { dx: number; dy: number; dz: number }

const LOCOMOTION = new Set(['idle', 'walk', 'run', 'jump', 'defend', 'hurt', 'fall', 'lying', 'getUp']);

/** Pose for the fighter's current animation frame, lerped toward the next frame by frameTick/ticks. */
export function fighterPose(rig: RigDef, f: Fighter): Pose {
  const poseOf = (name: string): Pose => rig.poses[name] ?? rig.poses['idle']!;
  if (f.state === 'ko') {
    const frames = f.def.moves['lying']!.frames;
    return poseOf(frames[frames.length - 1]!.pose);
  }
  let moveId: string | null = f.moveId;
  let frame = f.frameIndex;
  let tick = f.frameTick;
  if (moveId === null || !(f.state === 'move' || f.state === 'getUp')) {
    const state = f.state === 'held' ? 'hurt' : f.state; // held fighters dangle in their hurt pose
    if (!LOCOMOTION.has(state)) return poseOf('idle');
    moveId = state;
    // locomotion cycles by stateTick across the frames of the move
    const frames = f.def.moves[moveId]!.frames;
    const total = frames.reduce((n, fr) => n + fr.ticks, 0);
    let t = f.def.moves[moveId]!.loop ? f.stateTick % total : Math.min(f.stateTick, total - 1);
    frame = 0;
    while (frame < frames.length - 1 && t >= frames[frame]!.ticks) { t -= frames[frame]!.ticks; frame++; }
    tick = t;
  }
  const def = f.def.moves[moveId];
  if (!def) return poseOf('idle');
  const cur = def.frames[frame];
  if (!cur) return poseOf('idle');
  const last = frame === def.frames.length - 1;
  const next = last ? (def.loop ? def.frames[0] : undefined) : def.frames[frame + 1];
  if (!next) return poseOf(cur.pose);
  return lerpPose(poseOf(cur.pose), poseOf(next.pose), tick / cur.ticks);
}

/**
 * Everything drawn for a match: stage, fighters, crates, projectiles, helpers, particles, camera and HUD.
 * Shared by the local and online versus scenes; it only reads the World it is handed each frame (a World may be
 * replaced between frames, as after a rollback), so the owner decides how that world is produced.
 */
export class MatchView {
  readonly hud: Hud;
  private readonly hudCam: Phaser.Cameras.Scene2D.Camera;
  private readonly views: RigView[];
  private readonly shadows: Phaser.GameObjects.Graphics;
  private readonly crates: Phaser.GameObjects.Graphics[];
  private readonly statusViews: StatusView[];
  private readonly projViews: ProjectileViews;
  private readonly helperViews: HelperViews;
  private readonly fxGfx: Phaser.GameObjects.Graphics;
  private tagTexts: Phaser.GameObjects.Text[] = [];
  private readonly backdrop: Phaser.GameObjects.Graphics;
  private flash: number[] = [];
  private particles: Particle[] = [];
  private fxSeq = 0;

  /** `tints[i]` overrides fighter i's rig tint (used to tell same-character fighters apart). */
  constructor(private readonly scene: Phaser.Scene, private readonly rig: RigDef, private readonly stage: StageDef, world: World, tints?: readonly number[]) {
    const fighters = world.fighters;
    // World is drawn in world coordinates; the main camera pans/zooms over it. A second, fixed camera shows only the HUD.
    this.hudCam = scene.cameras.add(0, 0, SCREEN_W, SCREEN_H);
    const g = scene.add.graphics().setDepth(-2);
    const pad = 3000; // far beyond the stage so zoomed-out views never show the void
    g.fillStyle(stage.colors.sky, 1).fillRect(-pad, -pad, stage.width + 2 * pad, pad + stage.horizonY);
    g.fillStyle(stage.colors.ground, 1).fillRect(-pad, stage.horizonY, stage.width + 2 * pad, pad);
    this.backdrop = g;
    this.shadows = scene.add.graphics().setDepth(-1);
    this.views = fighters.map((f) => new RigView(scene, rig, tints?.[f.id] ?? f.def.theme.tint, f.def.rigScale, f.id * 0.0001, f.def.weapon));
    this.crates = world.items.map(() => scene.add.graphics());
    this.statusViews = fighters.map(() => new StatusView(scene));
    // objects created later (projectiles, helpers) are hidden from the HUD camera as they appear
    const hideFromHud = (o: Phaser.GameObjects.GameObject) => this.hudCam.ignore(o);
    this.projViews = new ProjectileViews(scene, hideFromHud);
    this.helperViews = new HelperViews(scene, rig, fighterPose, hideFromHud);
    this.fxGfx = scene.add.graphics().setDepth(100000);
    this.hud = new Hud(scene, world);
    scene.cameras.main.ignore(this.hud.objects());
    this.hudCam.ignore([this.backdrop, this.shadows, ...this.views.flatMap((v) => v.objects()), ...this.crates, ...this.statusViews.map((v) => v.gfx), this.fxGfx]);
  }

  destroy(): void {
    for (const v of this.views) v.destroy();
    for (const c of this.crates) c.destroy();
    for (const v of this.statusViews) v.destroy();
    this.projViews.destroy();
    this.helperViews.destroy();
    this.hud.destroy();
    for (const t of this.tagTexts) t.destroy();
    this.fxGfx.destroy();
    this.backdrop.destroy();
    this.shadows.destroy();
    this.scene.cameras.remove(this.hudCam);
  }

  /** Spawns fx for one sim event. Cosmetic only: it must be safe to call for predicted events. */
  applyEventFx(e: Parameters<typeof effectsFor>[0], world: World): void {
    const fs = world.fighters;
    const ctx: FxContext = { accentOf: (id) => fs[id]?.def.theme.accent, position: (id) => fs[id]!, bodyHeight: (id) => fs[id]!.def.stats.hurtbox.h };
    for (const fx of effectsFor(e, ctx)) this.applyEffect(fx);
  }

  private applyEffect(fx: Effect): void {
    if (fx.kind === 'flash') this.flash[fx.fighter] = fx.frames;
    else if (fx.kind === 'shake') this.scene.cameras.main.shake(fx.ms, fx.px / SCREEN_W);
    else {
      for (let i = 0; i < fx.count; i++) {
        const v = particleVelocity(fx.style, fxHash(this.fxSeq++), fxHash(this.fxSeq++));
        this.particles.push({
          style: fx.style, x: fx.x, y: fx.y, z: fx.z, color: fx.color, age: 0,
          vx: v.vx, vy: v.vy,
        });
      }
    }
  }

  /** Particles live in world space (x, height y, depth z); y is height so +vy moves up. */
  updateParticles(dtMs: number): void {
    const dt = Math.min(dtMs, 50) / 1000;
    for (const p of this.particles) {
      p.age += dt * 1000;
      p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt);
      if (p.style === 'spark') p.vy -= 260 * dt; // gravity
    }
    this.particles = this.particles.filter((p) => p.age < PARTICLE_LIFE_MS);
  }

  private drawParticles(): void {
    const g = this.fxGfx.clear();
    for (const p of this.particles) {
      const k = 1 - p.age / PARTICLE_LIFE_MS;
      const [sx, sy] = this.project(p.x, p.y, p.z);
      g.fillStyle(p.color, k);
      if (p.style === 'puff') g.fillCircle(sx, sy, 5 + (1 - k) * 8);
      else if (p.style === 'spark') g.fillRect(sx - 2, sy - 2, 4, 4);
      else g.fillCircle(sx, sy, 2 + k * 2);
    }
  }

  private project(x: number, y: number, z: number): [number, number] {
    return [x, this.stage.horizonY + z - y];
  }

  /** Keep every fighter in view: centre on their midpoint, zoom out when they are far apart, stay inside the stage. */
  private frameCamera(xs: number[]): void {
    const spread = Math.max(...xs) - Math.min(...xs);
    const zoom = Math.min(1, (SCREEN_W - CAMERA_MARGIN) / Math.max(spread, 1));
    const half = SCREEN_W / 2 / zoom;
    const mid = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cx = this.stage.width <= 2 * half ? this.stage.width / 2 : Math.min(Math.max(mid, half), this.stage.width - half);
    const cam = this.scene.cameras.main;
    cam.setZoom(zoom);
    cam.centerOn(cx, SCREEN_H / 2);
  }

  /** Small label above a fighter (online "YOU" / seat number). Created on first use; hidden when the tag is empty. */
  private drawTag(f: Fighter, tag: string | undefined, sx: number, sy: number, z: number): void {
    let t = this.tagTexts[f.id];
    if (!tag) { t?.setVisible(false); return; }
    if (!t) {
      t = this.scene.add.text(0, 0, tag, { fontSize: '14px', color: '#ffffff', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5, 1);
      this.hudCam.ignore(t);
      this.tagTexts[f.id] = t;
    }
    t.setText(tag).setPosition(sx, sy).setDepth(z + 1000).setVisible(true);
  }

  /** Draw `w`. `offsetOf` (optional) shifts a fighter's drawn position, e.g. rollback smoothing. `confirmed` (online) is the
   *  server-confirmed world: HP bars come from `w` but only empty for fighters KO'd in `confirmed`. `tags` (online) are
   *  small labels floated above each fighter, indexed by fighter id. */
  render(w: World, offsetOf?: (id: number) => Offset, confirmed?: World, tags?: readonly string[]): void {
    const off = (f: Fighter): Offset => offsetOf?.(f.id) ?? { dx: 0, dy: 0, dz: 0 };
    this.frameCamera(w.fighters.map((f) => f.x + off(f).dx));

    this.shadows.clear().fillStyle(0x000000, 0.35);
    for (const f of w.fighters) {
      const o = off(f);
      const x = f.x + o.dx, y = f.y + o.dy, z = f.z + o.dz;
      const [sx, sy] = this.project(x, y, z);
      const [, gy] = this.project(x, 0, z);
      const look = statusVisual(f.statuses, w.tick);
      this.shadows.fillStyle(0x000000, 0.35 * look.alpha).fillEllipse(sx, gy, 60 * f.def.rigScale, 14);
      this.shadows.fillStyle(0x000000, 0.35);
      if (w.rules.mode === 'teams' && f.state !== 'ko') {
        this.shadows.lineStyle(3, teamColor(f.team), 0.9).strokeEllipse(sx, gy, 66 * f.def.rigScale, 18);
      }
      // respawn invulnerability blinks: 4 ticks faint, 4 ticks normal
      const blink = f.respawnInvuln > 0 && Math.floor(f.respawnInvuln / 4) % 2 === 0 ? 0.35 : 1;
      const view = this.views[f.id]!;
      const flashing = (this.flash[f.id] ?? 0) > 0;
      if (flashing) this.flash[f.id]!--;
      view.setLook(flashing ? 0xffffff : look.tint, look.alpha * blink); // flash overrides the status tint for its frames only
      view.draw(fighterPose(this.rig, f), f.facing, sx, sy, z);
      this.statusViews[f.id]!.draw(f, w.tick, sx, gy, look.alpha);
      this.drawTag(f, tags?.[f.id], sx, sy - f.def.stats.hurtbox.h * f.def.rigScale - 16, z);
    }
    for (const c of w.items) {
      const [sx, sy] = this.project(c.x, c.y, c.z);
      const [, gy] = this.project(c.x, 0, c.z);
      this.shadows.fillEllipse(sx, gy, CRATE_SIZE * 1.4, 8);
      const g = this.crates[c.id]!;
      g.clear().setDepth(c.heldBy !== null ? c.z + 0.5 : c.z);
      g.fillStyle(0x8b5a2b, 1).fillRect(sx - CRATE_SIZE / 2, sy - CRATE_SIZE, CRATE_SIZE, CRATE_SIZE);
      g.lineStyle(2, 0x4a2e12, 1).strokeRect(sx - CRATE_SIZE / 2, sy - CRATE_SIZE, CRATE_SIZE, CRATE_SIZE);
    }
    this.helperViews.update(w, (x, y, z) => this.project(x, y, z), this.shadows);
    this.projViews.update(w.projectiles, (x, y, z) => this.project(x, y, z), this.shadows);
    this.drawParticles();
    this.hud.update(w, confirmed?.fighters);
  }
}
