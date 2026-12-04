import Phaser from 'phaser';
import {
  addFighter, createWorld, FixedStepper, MAX_CATCHUP_STEPS, step, TICK_MS,
  validateStage,
  type CharacterDef, type RigDef, type StageDef, type World,
} from '@bf/shared';
import stageJson from '../../../data/stages/training-yard.json';
import { RIG } from '../roster';
import { resolveDefs } from '../select';
import { Devices } from '../input/devices';
import { MatchView } from '../render/MatchView';
import { announceOutcome, AUDIO, matchIntro } from '../audio/audio';

declare global {
  interface Window { __bf?: { world: World; place(id: number, x: number, z: number): void; setChars(a: CharacterDef, b: CharacterDef): void } }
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
  private view: MatchView | null = null;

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
    this.view = null;
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.devices.destroy());
    AUDIO.attach(this);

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
    this.view?.destroy();
    this.world = createWorld(this.stage, 1);
    addFighter(this.world, this.chars[0], 0, 0);
    addFighter(this.world, this.chars[1], 1, 1);
    this.view = new MatchView(this, this.rig, this.stage, this.world);
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
    matchIntro();
  }

  private restart(): void {
    this.startMatch();
  }

  update(_t: number, dt: number): void {
    const view = this.view!;
    this.stepper.advance(dt, () => {
      step(this.world, { 0: this.devices.read(0), 1: this.devices.read(1) });
      for (const e of this.world.events) {
        if (e.type === 'win') view.hud.showBanner(`${this.world.fighters.find((f) => f.team === e.team)!.def.name.toUpperCase()} WINS`);
        else if (e.type === 'draw') view.hud.showBanner('DRAW');
        if (e.type === 'win' || e.type === 'draw') announceOutcome(e.type);
        view.applyEventFx(e, this.world);
      }
    });
    view.updateParticles(dt);
    view.render(this.world);
  }
}
