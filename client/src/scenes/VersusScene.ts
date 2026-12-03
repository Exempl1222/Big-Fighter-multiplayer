import Phaser from 'phaser';
import {
  addFighter, createWorld, CRATE_SIZE, FixedStepper, lerpPose, MAX_CATCHUP_STEPS, step, TICK_MS,
  validateCharacter, validateRig, validateStage,
  type CharacterDef, type Fighter, type Pose, type RigDef, type StageDef, type World,
} from '@bf/shared';
import rigJson from '../../../data/rigs/humanoid.json';
import kaelJson from '../../../data/characters/kael.json';
import brakkaJson from '../../../data/characters/brakka.json';
import stageJson from '../../../data/stages/training-yard.json';
import { Devices } from '../input/devices';
import { Hud } from '../hud';
import { RigView } from '../render/RigView';

const SCREEN_W = 960;
const SCREEN_H = 540;
const LOCOMOTION = new Set(['idle', 'walk', 'run', 'jump', 'defend', 'hurt', 'fall', 'lying', 'getUp']);

declare global {
  interface Window { __bf?: { world: World; place(id: number, x: number, z: number): void } }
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
  private hud!: Hud;
  private cameraX = 0;

  constructor() {
    super('versus');
  }

  create(): void {
    this.rig = load(validateRig(rigJson), 'rig');
    this.stage = load(validateStage(stageJson), 'stage');
    this.chars = [load(validateCharacter(kaelJson, this.rig), 'kael'), load(validateCharacter(brakkaJson, this.rig), 'brakka')];
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.devices.destroy());

    const g = this.add.graphics().setDepth(-2);
    g.fillStyle(this.stage.colors.sky, 1).fillRect(0, 0, SCREEN_W, this.stage.horizonY);
    g.fillStyle(this.stage.colors.ground, 1).fillRect(0, this.stage.horizonY, SCREEN_W, SCREEN_H - this.stage.horizonY);
    this.shadows = this.add.graphics().setDepth(-1);

    this.input.keyboard?.on('keydown-ENTER', () => { if (this.world.over) this.restart(); });
    this.startMatch();

    if (import.meta.env.DEV || new URLSearchParams(location.search).get('test') === '1') {
      const scene = this;
      window.__bf = {
        get world() { return scene.world; },
        place(id: number, x: number, z: number) {
          const f = scene.world.fighters[id]!;
          f.x = x; f.z = z;
        },
      } as Window['__bf'];
    }
  }

  private startMatch(): void {
    for (const v of this.views) v.destroy();
    for (const c of this.crates) c.destroy();
    this.hud?.destroy();
    this.world = createWorld(this.stage, 1);
    const fighters = [addFighter(this.world, this.chars[0], 0, 0), addFighter(this.world, this.chars[1], 1, 1)];
    this.views = fighters.map((f) => new RigView(this, this.rig, f.def.theme.tint, f.def.rigScale));
    this.crates = this.world.items.map(() => this.add.graphics());
    this.hud = new Hud(this, fighters);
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
      }
    });
    this.render();
  }

  private project(x: number, y: number, z: number): [number, number] {
    return [x - this.cameraX, this.stage.horizonY + z - y];
  }

  private render(): void {
    const w = this.world;
    const mid = w.fighters.reduce((s, f) => s + f.x, 0) / w.fighters.length;
    this.cameraX = Math.min(Math.max(mid - SCREEN_W / 2, 0), Math.max(0, w.stage.width - SCREEN_W));

    this.shadows.clear().fillStyle(0x000000, 0.35);
    for (const f of w.fighters) {
      const [sx, sy] = this.project(f.x, f.y, f.z);
      const [, gy] = this.project(f.x, 0, f.z);
      this.shadows.fillEllipse(sx, gy, 60 * f.def.rigScale, 14);
      this.views[f.id]!.draw(fighterPose(this.rig, f), f.facing, sx, sy, f.z);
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
    this.hud.update();
  }
}
