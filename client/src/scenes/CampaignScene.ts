import Phaser from 'phaser';
import {
  createCampaignWorld, FixedStepper, MAX_CATCHUP_STEPS, step, TICK_MS, type World,
} from '@bf/shared';
import { AUDIO, fightTrack, matchIntro } from '../audio/audio';
import { CampaignHud } from '../campaignHud';
import { CAMPAIGN, runRegistry, type CampaignRun } from '../campaignData';
import { loadStage } from '../gameData';
import { Devices } from '../input/devices';
import { LOCAL_PAUSE_ITEMS, PauseMenu, type PauseAction } from '../pause';
import { MatchView } from '../render/MatchView';
import { getBindings } from '../input/bindings';
import { ROSTER } from '../roster';
import { PauseOverlay } from '../render/PauseOverlay';
import { RIG } from '../roster';
import { onKeyDown } from '../ui';

declare global {
  interface Window { __bfCampaign?: { world: World; run: CampaignRun } }
}

const NEXT_STAGE_MS = 3500;
const PAUSE_ITEMS = LOCAL_PAUSE_ITEMS.map((i) => (i.action === 'restart' ? { ...i, label: 'Restart stage' } : i.action === 'select' ? { ...i, label: 'Campaign setup' } : i));

/** One campaign stage, played locally by 1 or 2 players; a clear moves on to the next stage with the lives left. */
export class CampaignScene extends Phaser.Scene {
  private run!: CampaignRun;
  private world!: World;
  private view: MatchView | null = null;
  private hud: CampaignHud | null = null;
  private devices!: Devices;
  private stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
  private pause = new PauseMenu(PAUSE_ITEMS);
  private pauseView: PauseOverlay | null = null;
  private leaving = false;
  private ended: 'clear' | 'failed' | 'complete' | null = null;

  constructor() {
    super('campaign');
  }

  init(run: CampaignRun): void {
    this.run = { ...run, kos: [...(run.kos ?? [])] };
  }

  create(): void {
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.devices.destroy(); this.pauseView?.destroy(); this.pauseView = null; this.hud?.destroy(); this.hud = null;
    });
    AUDIO.attach(this);
    AUDIO.music(fightTrack());
    this.leaving = false;
    onKeyDown(this, (e) => this.onKey(e));
    this.startStage();
    const scene = this;
    window.__bfCampaign = { get world() { return scene.world; }, get run() { return scene.run; } };
  }

  private startStage(): void {
    this.view?.destroy();
    this.hud?.destroy();
    const st = CAMPAIGN.stages[this.run.stage]!;
    const registry = runRegistry(this.run.difficulty, this.run.picks.length);
    this.world = createCampaignWorld({
      def: CAMPAIGN, stage: this.run.stage, difficulty: this.run.difficulty, players: this.run.picks, registry,
      stageDef: loadStage(st.stage), seed: (Date.now() >>> 0) || 1, ...(this.run.lives === undefined ? {} : { lives: this.run.lives }),
    });
    this.view = new MatchView(this, RIG, this.world.stage, this.world);
    this.hud = new CampaignHud(this);
    this.hud.flash(st.name, 2000);
    this.ended = null;
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
    this.pause = new PauseMenu(PAUSE_ITEMS, this.run.picks.length);
    this.pauseView?.destroy();
    this.pauseView = new PauseOverlay(this, this.pause, 'PAUSED', st.name, (i) => { const a = this.pause.choose(i); if (a) this.doPause(a); },
      (i) => {
        const def = ROSTER.find((c) => c.id === this.run.picks[i]);
        return def ? { def, keys: getBindings()[i]!, label: `Player ${i + 1}` } : null;
      });
    matchIntro();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.ended && !this.pause.open) {
      if (this.ended === 'failed' && e.code === 'Enter') { this.run.lives = undefined; this.startStage(); }
      else if (this.ended === 'complete' && e.code === 'Enter') this.scene.start('title');
      else if (e.code === 'Escape') this.scene.start('title');
      return;
    }
    if (e.code === 'Escape') { this.pause.toggle(); this.onPauseChange(); return; }
    const action = this.pause.key(e.code);
    if (action) this.doPause(action);
    else this.pauseView?.draw();
  }

  private onPauseChange(): void {
    this.devices.reset();
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
    this.pauseView?.draw();
  }

  private doPause(action: PauseAction): void {
    this.onPauseChange();
    if (action === 'restart') this.startStage();
    else if (action === 'select') { this.leaving = true; this.scene.start('campaignSelect'); }
    else if (action === 'title') { this.leaving = true; this.scene.start('title'); }
  }

  private onStageEnd(outcome: 'clear' | 'failed'): void {
    const view = this.view!;
    const c = this.world.campaign!;
    this.world.fighters.forEach((f, i) => { if (i < this.run.picks.length) this.run.kos[i] = (this.run.kos[i] ?? 0) + f.stats.kos; });
    if (outcome === 'failed') {
      this.ended = 'failed';
      view.hud.showBanner('GAME OVER', 'Enter: retry stage    Esc: title');
      return;
    }
    const last = this.run.stage + 1 >= CAMPAIGN.stages.length;
    if (last) {
      this.ended = 'complete';
      const kos = this.run.kos.map((k, i) => `P${i + 1} ${k} KOs`).join('   ');
      view.hud.showBanner('CAMPAIGN CLEAR!', `${kos}    Enter: title`);
      return;
    }
    this.ended = 'clear';
    view.hud.showBanner('STAGE CLEAR', `Lives left: ${c.lives}`);
    this.time.delayedCall(NEXT_STAGE_MS, () => {
      if (this.leaving || !this.scene.isActive()) return;
      this.scene.start('campaign', { ...this.run, stage: this.run.stage + 1, lives: c.lives } satisfies CampaignRun);
    });
  }

  update(_t: number, dt: number): void {
    if (this.leaving) return;
    const view = this.view!;
    if (this.pause.open || this.ended) { view.render(this.world); this.hud!.update(this.world); return; }
    this.stepper.advance(dt, () => {
      if (this.world.over) return;
      const inputs: Record<number, number> = {};
      for (let i = 0; i < this.run.picks.length; i++) inputs[i] = this.devices.read(i as 0 | 1);
      step(this.world, inputs);
      for (const e of this.world.events) {
        view.applyEventFx(e, this.world);
        if (e.type === 'wave') this.hud!.flash(e.wave === e.of && this.world.campaign!.waves[e.wave - 1]!.bosses.length ? 'BOSS' : `WAVE ${e.wave}`);
        else if (e.type === 'boss') this.hud!.flash(e.ids.map((id) => this.world.fighters[id]!.def.name.toUpperCase()).join(' & '), 2200);
        else if (e.type === 'stageClear') this.onStageEnd('clear');
        else if (e.type === 'campaignFailed') this.onStageEnd('failed');
      }
    });
    view.updateParticles(dt);
    view.render(this.world);
    this.hud!.update(this.world);
  }
}
