import Phaser from 'phaser';
import {
  addFighter, blockingDummyInput, botInput, createBotMind, createRng, createWorld, FixedStepper, MAX_CATCHUP_STEPS, step, TICK_MS,
  resolveStage, CLASSIC_RULES, newItem, type BotMind, type ItemKind,
  type CharacterDef, type RigDef, type StageDef, type World,
} from '@bf/shared';
import { LOCAL_REGISTRY, STAGE_IDS, loadStage } from '../gameData';
import { RIG } from '../roster';
import { LOCAL_SETUP, matchPicks, seatNames, setupMode, setupTeams } from '../localSetup';
import { outcomeOf } from '../net/outcome';
import { resolveDefs } from '../select';
import { Devices } from '../input/devices';
import type { MenuEvent } from '../input/padMenu';
import { MatchView } from '../render/MatchView';
import { getBindings } from '../input/bindings';
import { PauseOverlay } from '../render/PauseOverlay';
import { LOCAL_PAUSE_ITEMS, PauseMenu, type PauseAction } from '../pause';
import { onKeyDown } from '../ui';
import { announceOutcome, AUDIO, matchIntro } from '../audio/audio';

declare global {
  interface Window { __bf?: { world: World; place(id: number, x: number, z: number): void; setChars(a: CharacterDef, b: CharacterDef): void; item(kind: ItemKind, x: number, z: number): void } }
}

/** A local match: the players on this machine plus any bots, as chosen in LOCAL_SETUP. Seats: players first, then bots. */
export class VersusScene extends Phaser.Scene {
  private rig!: RigDef;
  private stage!: StageDef;
  private chars!: CharacterDef[];
  /** one bot brain per bot seat (index = seat), null for the players and the training dummies */
  private minds: (BotMind | null)[] = [];
  /** floating names over the fighters; none in a plain two-player match */
  private tags: string[] = [];
  private world!: World;
  private devices!: Devices;
  private stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
  private view: MatchView | null = null;
  private pause = new PauseMenu(LOCAL_PAUSE_ITEMS);
  /** set once a scene change is queued, so update() stops stepping this match */
  private leaving = false;
  private pauseView: PauseOverlay | null = null;

  private picks: number[] = [0, 1];
  private stageId = STAGE_IDS[0]!;

  constructor() {
    super('versus');
  }

  /** `picks`: the players' tiles. Random bots and a RANDOM_STAGE are drawn once here, so Restart replays the same line-up. */
  init(data: { picks?: number[]; stageId?: string }): void {
    this.picks = matchPicks(LOCAL_SETUP, data.picks ?? [0, 1], Math.random);
    this.stageId = resolveStage(data.stageId ?? STAGE_IDS[0]!, STAGE_IDS, Math.random());
  }

  create(): void {
    this.rig = RIG;
    this.stage = loadStage(this.stageId);
    this.chars = resolveDefs(this.picks);
    this.view = null;
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.devices.destroy());
    AUDIO.attach(this);

    this.pause = new PauseMenu(LOCAL_PAUSE_ITEMS, LOCAL_SETUP.players);
    this.leaving = false;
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
        setChars(a: CharacterDef, b: CharacterDef) { scene.chars.splice(0, 2, a, b); scene.startMatch(); },
        /** Test hook: put an item on the floor. */
        item(kind: ItemKind, x: number, z: number) { newItem(scene.world, kind, x, z); },
      } as Window['__bf'];
    }
  }

  private startMatch(): void {
    this.view?.destroy();
    // local versus: items drop in (the arena rule); the registry lets a scroll summon a helper hero.
    // A fresh seed per match so drops and scroll summons vary; ?test=1 keeps seed 1 for repeatable runs.
    const seed = new URLSearchParams(location.search).get('test') === '1' ? 1 : (Date.now() >>> 0) || 1;
    const { players, bots, botKinds, practice, lives } = LOCAL_SETUP;
    this.world = createWorld(this.stage, seed, { ...CLASSIC_RULES, items: !practice, mode: setupMode(LOCAL_SETUP), stocks: practice ? 1 : lives, practice }, LOCAL_REGISTRY);
    const teams = setupTeams(LOCAL_SETUP);
    this.chars.forEach((def, i) => addFighter(this.world, def, teams[i]!, i));
    this.minds = this.chars.map((_, i) => {
      const kind = i < players ? 'stand' : botKinds[i - players]!;
      return kind === 'stand' || kind === 'block' ? null : createBotMind(createRng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0 || 1), kind);
    });
    this.tags = bots > 0 ? seatNames(LOCAL_SETUP) : [];
    this.view = new MatchView(this, this.rig, this.stage, this.world);
    this.view.focusIds = players === 1 ? [0] : [0, 1]; // the camera follows the players, not the bots
    this.view.solo = players === 1;
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
    // created after the view so it draws over the HUD
    this.pauseView?.destroy();
    this.pauseView = new PauseOverlay(this, this.pause, practice ? 'PRACTICE' : 'PAUSED', 'The match is frozen', (i) => { const a = this.pause.choose(i); if (a) this.doPause(a); },
      (i) => ({ def: this.chars[i]!, keys: getBindings()[i]!, label: `Player ${i + 1}` }));
    matchIntro();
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

  /** Gamepad menu events mirror the keyboard: Start is Esc (or Enter after the KO), then up/down/A/B drive the menu. */
  private onPadMenu(events: MenuEvent[]): void {
    for (const ev of events) {
      if (this.world.over && !this.pause.open) { if (ev === 'start') this.restart(); continue; }
      if (ev === 'start' || (ev === 'back' && this.pause.open)) { this.pause.toggle(); this.onPauseChange(); continue; }
      if (!this.pause.open) continue;
      if (ev === 'up') this.pause.move(-1);
      else if (ev === 'down') this.pause.move(1);
      else if (this.pause.guide && (ev === 'left' || ev === 'right')) this.pause.key(ev === 'left' ? 'ArrowLeft' : 'ArrowRight');
      else if (ev === 'confirm') { const a = this.pause.choose(); if (a) { this.doPause(a); if (this.leaving) return; continue; } }
      this.pauseView?.draw();
    }
  }

  private onPauseChange(): void {
    this.devices.reset(); // keys pressed in the menu must not reach the fighters
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS); // no catch-up burst for the paused time
    this.pauseView?.draw();
  }

  private doPause(action: PauseAction): void {
    this.onPauseChange();
    if (action === 'restart') this.restart();
    else if (action === 'select') { this.leaving = true; this.scene.start('select', { fromMatch: true }); }
    else if (action === 'title') { this.leaving = true; this.scene.start('title'); }
  }

  override update(_t: number, dt: number): void {
    this.onPadMenu(this.devices.pollMenu()); // may restart (new view) or leave the scene
    if (this.leaving) return;
    const view = this.view!;
    if (this.pause.open) { view.render(this.world, undefined, undefined, this.tags); return; } // frozen: no steps, no particle ageing
    this.stepper.advance(dt, () => {
      const inputs: Record<number, number> = {};
      const { players, botKinds } = LOCAL_SETUP;
      this.minds.forEach((mind, i) => {
        inputs[i] = i < players ? this.devices.read(i as 0 | 1) : mind ? botInput(this.world, i, mind)
          : botKinds[i - players] === 'block' ? blockingDummyInput(this.world, i) : 0;
      });
      step(this.world, inputs);
      for (const e of this.world.events) {
        if (e.type === 'win' || e.type === 'draw') { view.hud.showBanner(outcomeOf(this.world)!.text); announceOutcome(e.type); }
        view.applyEventFx(e, this.world);
      }
    });
    view.updateParticles(dt);
    view.render(this.world, undefined, undefined, this.tags);
  }
}
