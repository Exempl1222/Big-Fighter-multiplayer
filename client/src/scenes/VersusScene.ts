import Phaser from 'phaser';
import {
  addFighter, createWorld, CRATE_SIZE, FixedStepper, lerpPose, MAX_CATCHUP_STEPS, step, TICK_MS,
  validateStage,
  type CharacterDef, type Fighter, type Pose, type RigDef, type StageDef, type World,
} from '@bf/shared';
import stageJson from '../../../data/stages/training-yard.json';
import { RIG } from '../roster';
import { resolveDefs } from '../select';
import { Devices } from '../input/devices';
import { Hud } from '../hud';
import { RigView } from '../render/RigView';
import { ProjectileViews } from '../render/ProjectileView';
import { HelperViews } from '../render/HelperView';
import { StatusView } from '../render/StatusView';
import { statusVisual } from '../render/visuals';
import { effectsFor, fxHash, particleVelocity, type Effect, type FxContext, type ParticleStyle } from '../fx';

const SCREEN_W = 960;
const SCREEN_H = 540;
const CAMERA_MARGIN = 240; // screen px kept free around the outermost fighters
const PARTICLE_LIFE_MS = 420;

interface Particle { style: ParticleStyle; x: number; y: number; z: number; vx: number; vy: number; age: number; color: number }

const LOCOMOTION = new Set(['idle', 'walk', 'run', 'jump', 'defend', 'hurt', 'fall', 'lying', 'getUp']);

declare global {
  interface Window { __bf?: { world: World; place(id: number, x: number, z: number): void; setChars(a: CharacterDef, b: CharacterDef): void } }
}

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
    if (!LOCOMOTION.has(f.state)) return poseOf('idle');
    moveId = f.state;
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

function load<T>(res: { ok: true; value: T } | { ok: false; errors: string[] }, what: string): T {
  if (!res.ok) throw new Error(`invalid ${what}: ${res.errors.join('; ')}`);
  return res.value;
}

export class VersusScene extends Phaser.Scene {
  private rig!: RigDef;
  private stage!: StageDef;
  private chars!: [CharacterDef, CharacterDef];
  private world!: World;
  private devices!: Devices;
  private stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
  private views: RigView[] = [];
  private shadows!: Phaser.GameObjects.Graphics;
  private crates: Phaser.GameObjects.Graphics[] = [];
  private statusViews: StatusView[] = [];
  private projViews: ProjectileViews | null = null;
  private helperViews: HelperViews | null = null;
  private flash: number[] = [];
  private particles: Particle[] = [];
  private fxGfx!: Phaser.GameObjects.Graphics;
  private fxSeq = 0;
  private hud!: Hud;
  private hudCam!: Phaser.Cameras.Scene2D.Camera;
  private worldObjs: Phaser.GameObjects.GameObject[] = [];

  private picks: [number, number] = [0, 1];

  constructor() {
    super('versus');
  }

  init(data: { picks?: [number, number] }): void {
    this.picks = data.picks ?? [0, 1];
  }

  create(): void {
    this.rig = RIG;
    this.stage = load(validateStage(stageJson), 'stage');
    this.chars = resolveDefs(this.picks);
    this.views = []; this.crates = []; this.statusViews = [];
    this.projViews = null; this.helperViews = null;
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.devices.destroy());

    // World is drawn in world coordinates; the main camera pans/zooms over it. A second, fixed camera shows only the HUD.
    this.hudCam = this.cameras.add(0, 0, SCREEN_W, SCREEN_H);
    const g = this.add.graphics().setDepth(-2);
    const pad = 3000; // far beyond the stage so zoomed-out views never show the void
    g.fillStyle(this.stage.colors.sky, 1).fillRect(-pad, -pad, this.stage.width + 2 * pad, pad + this.stage.horizonY);
    g.fillStyle(this.stage.colors.ground, 1).fillRect(-pad, this.stage.horizonY, this.stage.width + 2 * pad, pad);
    this.shadows = this.add.graphics().setDepth(-1);
    this.worldObjs = [g, this.shadows];

    this.input.keyboard?.on('keydown-ENTER', () => { if (this.world.over) this.restart(); });
    this.input.keyboard?.on('keydown-ESC', () => { if (this.world.over) this.scene.start('select', { fromMatch: true }); });
    this.startMatch();

    if (import.meta.env.DEV || new URLSearchParams(location.search).get('test') === '1') {
      const scene = this;
      window.__bf = {
        get world() { return scene.world; },
        place(id: number, x: number, z: number) {
          const f = scene.world.fighters[id]!;
          f.x = x; f.z = z;
        },
        /** Test hook: restart the match with other (already validated) characters. */
        setChars(a: CharacterDef, b: CharacterDef) { scene.chars = [a, b]; scene.startMatch(); },
      } as Window['__bf'];
    }
  }

  private startMatch(): void {
    for (const v of this.views) v.destroy();
    for (const c of this.crates) c.destroy();
    for (const v of this.statusViews) v.destroy();
    this.projViews?.destroy();
    this.helperViews?.destroy();
    this.hud?.destroy();
    this.fxGfx?.destroy();
    this.particles = [];
    this.flash = [];
    this.world = createWorld(this.stage, 1);
    const fighters = [addFighter(this.world, this.chars[0], 0, 0), addFighter(this.world, this.chars[1], 1, 1)];
    this.views = fighters.map((f) => new RigView(this, this.rig, f.def.theme.tint, f.def.rigScale, f.id * 0.0001, f.def.weapon));
    this.crates = this.world.items.map(() => this.add.graphics());
    this.statusViews = fighters.map(() => new StatusView(this));
    // objects created later (projectiles, helpers) are hidden from the HUD camera as they appear
    const hideFromHud = (o: Phaser.GameObjects.GameObject) => this.hudCam.ignore(o);
    this.projViews = new ProjectileViews(this, hideFromHud);
    this.helperViews = new HelperViews(this, this.rig, fighterPose, hideFromHud);
    this.fxGfx = this.add.graphics().setDepth(100000);
    this.hud = new Hud(this, fighters);
    this.cameras.main.ignore(this.hud.objects());
    this.hudCam.ignore([...this.worldObjs, ...this.views.flatMap((v) => v.objects()), ...this.crates, ...this.statusViews.map((v) => v.gfx), this.fxGfx]);
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
  }

  private restart(): void {
    this.startMatch();
  }

  update(_t: number, dt: number): void {
    this.stepper.advance(dt, () => {
      step(this.world, { 0: this.devices.read(0), 1: this.devices.read(1) });
      for (const e of this.world.events) {
        if (e.type === 'win') this.hud.showBanner(`${this.world.fighters.find((f) => f.team === e.team)!.def.name.toUpperCase()} WINS`);
        else if (e.type === 'draw') this.hud.showBanner('DRAW');
        for (const fx of effectsFor(e, this.fxContext())) this.applyEffect(fx);
      }
    });
    this.updateParticles(dt);
    this.render();
  }

  private fxContext(): FxContext {
    const fs = this.world.fighters;
    return { accentOf: (id) => fs[id]?.def.theme.accent, position: (id) => fs[id]!, bodyHeight: (id) => fs[id]!.def.stats.hurtbox.h };
  }

  private applyEffect(fx: Effect): void {
    if (fx.kind === 'flash') this.flash[fx.fighter] = fx.frames;
    else if (fx.kind === 'shake') this.cameras.main.shake(fx.ms, fx.px / SCREEN_W);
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
  private updateParticles(dtMs: number): void {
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
  private frameCamera(): void {
    const xs = this.world.fighters.map((f) => f.x);
    const spread = Math.max(...xs) - Math.min(...xs);
    const zoom = Math.min(1, (SCREEN_W - CAMERA_MARGIN) / Math.max(spread, 1));
    const half = SCREEN_W / 2 / zoom;
    const mid = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cx = this.stage.width <= 2 * half ? this.stage.width / 2 : Math.min(Math.max(mid, half), this.stage.width - half);
    const cam = this.cameras.main;
    cam.setZoom(zoom);
    cam.centerOn(cx, SCREEN_H / 2);
  }

  private render(): void {
    const w = this.world;
    this.frameCamera();

    this.shadows.clear().fillStyle(0x000000, 0.35);
    for (const f of w.fighters) {
      const [sx, sy] = this.project(f.x, f.y, f.z);
      const [, gy] = this.project(f.x, 0, f.z);
      const look = statusVisual(f.statuses, w.tick);
      this.shadows.fillStyle(0x000000, 0.35 * look.alpha).fillEllipse(sx, gy, 60 * f.def.rigScale, 14);
      this.shadows.fillStyle(0x000000, 0.35);
      const view = this.views[f.id]!;
      const flashing = (this.flash[f.id] ?? 0) > 0;
      if (flashing) this.flash[f.id]!--;
      view.setLook(flashing ? 0xffffff : look.tint, look.alpha); // flash overrides the status tint for its frames only
      view.draw(fighterPose(this.rig, f), f.facing, sx, sy, f.z);
      this.statusViews[f.id]!.draw(f, w.tick, sx, gy, look.alpha);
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
    this.helperViews!.update(w, (x, y, z) => this.project(x, y, z), this.shadows);
    this.projViews!.update(w.projectiles, (x, y, z) => this.project(x, y, z), this.shadows);
    this.drawParticles();
    this.hud.update();
  }
}
