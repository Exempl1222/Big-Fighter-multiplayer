import Phaser from 'phaser';
import {
  botInput, botLivesLeft, createBotMind, createCampaignWorld, createRng, FixedStepper, MAX_CATCHUP_STEPS, step, TICK_MS, type BotMind, type World,
} from '@bf/shared';
import { AUDIO, fightTrack, matchIntro } from '../audio/audio';
import { CampaignHud, clearLine } from '../campaignHud';
import { bestRush, runDef, runRegistry, type CampaignRun } from '../campaignData';
import { clockText } from '../results';
import { loadStage } from '../gameData';
import { Devices } from '../input/devices';
import type { MenuEvent } from '../input/padMenu';
import { LOCAL_PAUSE_ITEMS, PauseMenu, type PauseAction } from '../pause';
import { MatchView } from '../render/MatchView';
import { getBindings } from '../input/bindings';
import { PauseOverlay } from '../render/PauseOverlay';
import { RIG, ROSTER } from '../roster';
import { onKeyDown } from '../ui';

declare global {
  interface Window { __bfCampaign?: { world: World; run: CampaignRun } }
}

const NEXT_STAGE_MS = 3500;
const pauseItems = (rush = false) => LOCAL_PAUSE_ITEMS.map((i) => (i.action === 'restart' ? { ...i, label: rush ? 'Restart Boss Rush' : 'Restart stage' } : i.action === 'select' ? { ...i, label: 'Campaign setup' } : i));

/**
 * One campaign stage, played locally by 1 or 2 players plus any bot friends; a clear moves on to the next stage with the
 * lives left. Bot friends are player seats driven by the arena bot at the campaign's difficulty: each has its own lives
 * (a solo player's count, carried from stage to stage) and never spends the shared ones; they count toward the co-op
 * enemy scaling, and the stage fails once every human is out.
 */
export class CampaignScene extends Phaser.Scene {
  private run!: CampaignRun;
  private world!: World;
  private view: MatchView | null = null;
  private hud: CampaignHud | null = null;
  private devices!: Devices;
  private stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
  private pause = new PauseMenu(pauseItems());
  private pauseView: PauseOverlay | null = null;
  private leaving = false;
  private ended: 'clear' | 'failed' | 'complete' | null = null;
  /** one bot brain per bot-friend seat (index = seat), null for human seats */
  private minds: (BotMind | null)[] = [];
  /** floating labels (P1, P2, BOT) when there is more than one fighter on the players' side */
  private tags: string[] = [];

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
    if (import.meta.env.DEV || new URLSearchParams(location.search).get('test') === '1') {
      const scene = this;
      window.__bfCampaign = { get world() { return scene.world; }, get run() { return scene.run; } };
    }
  }

  private startStage(): void {
    this.view?.destroy();
    this.hud?.destroy();
    const def = runDef(this.run), st = def.stages[this.run.stage]!;
    const registry = runRegistry(this.run.difficulty, this.run.picks.length);
    this.world = createCampaignWorld({
      def, stage: this.run.stage, difficulty: this.run.difficulty, players: this.run.picks, registry,
      stageDef: loadStage(st.stage), seed: (Date.now() >>> 0) || 1, ...(this.run.lives === undefined ? {} : { lives: this.run.lives }),
      bots: this.run.bots ?? 0, ...(this.run.botLives === undefined ? {} : { botLives: this.run.botLives }),
    });
    const humans = this.humans();
    const seed = this.world.rng.state();
    this.minds = this.run.picks.map((_, i) => (i < humans ? null : createBotMind(createRng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0 || 1), this.run.difficulty)));
    this.tags = this.run.picks.length > 1 ? this.run.picks.map((_, i) => (i < humans ? `P${i + 1}` : 'BOT')) : [];
    this.view = new MatchView(this, RIG, this.world.stage, this.world);
    this.view.solo = humans === 1;
    this.hud = new CampaignHud(this);
    this.hud.flash(st.name, 2000);
    this.ended = null;
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
    this.pause = new PauseMenu(pauseItems(this.run.rush), humans);
    this.pauseView?.destroy();
    this.pauseView = new PauseOverlay(this, this.pause, 'PAUSED', st.name, (i) => { const a = this.pause.choose(i); if (a) this.doPause(a); },
      (i) => {
        const def = ROSTER.find((c) => c.id === this.run.picks[i]);
        return def ? { def, keys: getBindings()[i]!, label: `Player ${i + 1}` } : null;
      });
    matchIntro();
  }

  /** local human players: the picks before the bot friends */
  private humans(): number {
    return this.run.picks.length - (this.run.bots ?? 0);
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.ended && !this.pause.open) {
      if (e.code === 'Enter') this.afterEnd();
      else if (e.code === 'Escape') this.scene.start('title');
      return;
    }
    if (e.code === 'Escape') { this.pause.toggle(); this.onPauseChange(); return; }
    const action = this.pause.key(e.code);
    if (action) this.doPause(action);
    else this.pauseView?.draw();
  }

  /** Again from here: the stage, or the whole Boss Rush, which is one set of lives from first boss to last. */
  private restart(): void {
    if (!this.run.rush) { this.startStage(); return; }
    const { difficulty, picks, bots } = this.run;
    this.leaving = true;
    this.scene.start('campaign', { difficulty, picks, bots, rush: true, stage: 0, kos: [] } satisfies CampaignRun);
  }

  /** Enter (or Start on a pad) under the final banner: retry a failed stage, leave a finished campaign. */
  private afterEnd(): void {
    if (this.ended === 'failed') { this.run.lives = undefined; this.run.botLives = undefined; this.restart(); }
    else if (this.ended === 'complete') { this.leaving = true; this.scene.start('title'); }
  }

  /** Gamepad menu events mirror the keyboard, as in VersusScene: Start is Esc (or Enter once the stage has ended). */
  private onPadMenu(events: MenuEvent[]): void {
    for (const ev of events) {
      if (this.ended && !this.pause.open) { if (ev === 'start') { this.afterEnd(); if (this.leaving) return; } continue; }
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
    this.devices.reset();
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
    this.pauseView?.draw();
  }

  private doPause(action: PauseAction): void {
    this.onPauseChange();
    if (action === 'restart') this.restart();
    else if (action === 'select') { this.leaving = true; this.scene.start('campaignSelect'); }
    else if (action === 'title') { this.leaving = true; this.scene.start('title'); }
  }

  private onStageEnd(outcome: 'clear' | 'failed'): void {
    const view = this.view!;
    const c = this.world.campaign!;
    this.world.fighters.forEach((f, i) => { if (i < this.run.picks.length) this.run.kos[i] = (this.run.kos[i] ?? 0) + f.stats.kos; });
    const ticks = (this.run.ticks ?? 0) + this.world.tick;
    if (outcome === 'failed') {
      this.ended = 'failed';
      view.hud.showBanner('GAME OVER', `Enter: ${this.run.rush ? 'start again from the first boss' : 'retry stage'}    Esc: title`);
      return;
    }
    const last = this.run.stage + 1 >= runDef(this.run).stages.length;
    if (last) {
      this.ended = 'complete';
      const kos = this.run.kos.map((k, i) => `${i < this.humans() ? `P${i + 1}` : 'Bot'} ${k} KOs`).join('   ');
      if (this.run.rush) {
        const best = bestRush(this.run, ticks);
        view.hud.showBanner('BOSS RUSH CLEAR!', `Time ${clockText(ticks)}  ${best === null || ticks < best ? 'New best!' : `Best ${clockText(best)}`}    ${kos}    Enter: title`);
      } else view.hud.showBanner('CAMPAIGN CLEAR!', `${kos}    Enter: title`);
      return;
    }
    this.ended = 'clear';
    view.hud.showBanner(this.run.rush ? 'BOSS DOWN' : 'STAGE CLEAR', `${this.run.rush ? `Time ${clockText(ticks)}    ` : ''}${clearLine(c)}`);
    this.time.delayedCall(NEXT_STAGE_MS, () => {
      if (this.leaving || !this.scene.isActive()) return;
      this.scene.start('campaign', { ...this.run, stage: this.run.stage + 1, ticks, lives: c.lives, botLives: botLivesLeft(this.world) } satisfies CampaignRun);
    });
  }

  override update(_t: number, dt: number): void {
    if (this.leaving) return;
    this.onPadMenu(this.devices.pollMenu()); // may restart the stage (new view) or leave the scene
    if (this.leaving) return;
    const view = this.view!;
    if (this.pause.open || this.ended) { view.render(this.world, undefined, undefined, this.tags); this.hud!.update(this.world); return; }
    this.stepper.advance(dt, () => {
      if (this.world.over) return;
      const inputs: Record<number, number> = {};
      for (let i = 0; i < this.run.picks.length; i++) {
        const mind = this.minds[i];
        inputs[i] = mind ? botInput(this.world, i, mind) : this.devices.read(i as 0 | 1);
      }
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
    view.render(this.world, undefined, undefined, this.tags);
    this.hud!.update(this.world);
  }
}
