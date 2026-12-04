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
import { PauseOverlay } from '../render/PauseOverlay';
import { LOCAL_PAUSE_ITEMS, PauseMenu, type PauseAction } from '../pause';
import { onKeyDown } from '../ui';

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
  private pause = new PauseMenu(LOCAL_PAUSE_ITEMS);
  private pauseView: PauseOverlay | null = null;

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

    this.pause = new PauseMenu(LOCAL_PAUSE_ITEMS);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.pauseView?.destroy(); this.pauseView = null; });
    onKeyDown(this, (e) => this.onKey(e));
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
    // created after the view so it draws over the HUD
    this.pauseView?.destroy();
    this.pauseView = new PauseOverlay(this, this.pause, 'PAUSED', 'The match is frozen', (i) => { const a = this.pause.choose(i); if (a) this.doPause(a); });
  }

  private restart(): void {
    this.startMatch();
  }

  /** Esc pauses a running match (the sim freezes) or, after the KO, goes back to character select. */
  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.world.over && !this.pause.open) {
      if (e.code === 'Enter') this.restart();
      else if (e.code === 'Escape') this.scene.start('select', { fromMatch: true });
      return;
    }
    if (e.code === 'Escape') { this.pause.toggle(); this.onPauseChange(); return; }
    const action = this.pause.key(e.code);
    if (action) this.doPause(action);
    else this.pauseView?.draw();
  }

  private onPauseChange(): void {
    this.devices.reset(); // keys pressed in the menu must not reach the fighters
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS); // no catch-up burst for the paused time
    this.pauseView?.draw();
  }

  private doPause(action: PauseAction): void {
    this.onPauseChange();
    if (action === 'restart') this.restart();
    else if (action === 'select') this.scene.start('select', { fromMatch: true });
    else if (action === 'title') this.scene.start('title');
  }

  update(_t: number, dt: number): void {
    const view = this.view!;
    if (this.pause.open) { view.render(this.world); return; } // frozen: no steps, no particle ageing
    this.stepper.advance(dt, () => {
      step(this.world, { 0: this.devices.read(0), 1: this.devices.read(1) });
      for (const e of this.world.events) {
        if (e.type === 'win') view.hud.showBanner(`${this.world.fighters.find((f) => f.team === e.team)!.def.name.toUpperCase()} WINS`);
        else if (e.type === 'draw') view.hud.showBanner('DRAW');
        view.applyEventFx(e, this.world);
      }
    });
    view.updateParticles(dt);
    view.render(this.world);
  }
}
