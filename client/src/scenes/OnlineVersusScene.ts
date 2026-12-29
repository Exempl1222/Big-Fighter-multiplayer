import Phaser from 'phaser';
import {
  DATA_MISMATCH_MESSAGE, FixedStepper, MAX_CATCHUP_STEPS, RollbackClient, TICK_MS, matchRegistry, type BoutId, type MatchResult, type SimEvent, type MatchStart, type StageDef, type World,
} from '@bf/shared';
import { EXTRA_DEFS, REGISTRY, STAGE_IDS, loadStage } from '../gameData';
import { CAMPAIGN } from '../campaignData';
import { CampaignHud, clearLine, waveCall } from '../campaignHud';
import { RIG } from '../roster';
import { Devices } from '../input/devices';
import type { MenuEvent } from '../input/padMenu';
import { seatTints } from '../render/copies';
import { MatchView } from '../render/MatchView';
import { announceOutcome, AUDIO, matchIntro } from '../audio/audio';
import { MatchSession, type NetMsg } from '../net/session';
import { ServerClock, TapAccumulator } from '../net/clock';
import { RECONNECT_GIVE_UP_MS, type NetClient } from '../net/NetClient';
import { seatTags } from '../net/lobby';
import { onKeyDown } from '../ui';
import { ONLINE_PAUSE_ITEMS, PauseMenu, type PauseAction } from '../pause';
import { getBindings } from '../input/bindings';
import { PauseOverlay } from '../render/PauseOverlay';

const HUD_DEPTH = 100001;
const STATS_WINDOW_MS = 1000;
const TOAST_MS = 1500;
/** How long the win banner stays up before the results screen. */
const RESULTS_DELAY_MS = 2500;

declare global {
  interface Window { __bfOnline?: { readonly world: World; readonly confirmedTick: number; readonly rtt: number; readonly rollbacks: number; readonly seat: number;
    readonly stats: { rollbacks: number; maxDepth: number; mismatches: number }; readonly stalls: number; readonly needsSnapshot: boolean; readonly counters: { rebuilds: number; resimTicks: number } };
    /** debug: the confirmed world's result, kept after the scene ends (netload compares it with the server's) */
    __bfConfirmedResult?: MatchResult | null }
}

const sameBout = (a: BoutId, b: BoutId | undefined): boolean => a.round === b?.round && a.bout === b.bout;

/**
 * One or two local players per browser (couch co-op online), server-authoritative with rollback prediction. Every fighter is predicted by a
 * RollbackClient; this scene only paces it, feeds it messages and draws its world.
 *
 * Side-effect rule: cosmetic fx (spark, flash, shake) may come from predicted events, de-duplicated across rollbacks.
 * The KO toast and the win/draw banner are read from the CONFIRMED world only, so a mispredicted KO never shows.
 */
export class OnlineVersusScene extends Phaser.Scene {
  private net!: NetClient;
  private stage!: StageDef;
  private session!: MatchSession<RollbackClient>;
  private view!: MatchView;
  private devices!: Devices;
  private stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
  private clock = new ServerClock();
  /** One per local player (two when a second player shares this machine). */
  private taps: TapAccumulator[] = [];
  private status!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private toastUntil = 0;
  private overlay!: Phaser.GameObjects.Text;
  private resyncStart: MatchStart | null = null;
  private dropTimer: ReturnType<typeof setTimeout> | null = null;
  private lost = false;
  private statsAt = 0;
  private statsRollbacks = 0;
  private rbPerSec = 0;
  /** tickLocal calls that did not advance because the present was maxRollback ahead of confirmed (netload reads it). */
  private stalls = 0;
  private tags: string[] = [];
  /** performance.now() when the confirmed world ended (0 = still running); the results scene follows RESULTS_DELAY_MS later. */
  private endedAt = 0;
  /** Esc menu. The match does not stop (it is everyone's); while it is open this player's fighter gets no input. */
  private menu = new PauseMenu(ONLINE_PAUSE_ITEMS);
  private menuView: PauseOverlay | null = null;
  private off: (() => void)[] = [];
  /** Co-op campaign overlay (null in an arena match). */
  private campaignHud: CampaignHud | null = null;

  constructor() {
    super('online');
  }

  init(data: { net: NetClient }): void {
    this.net = data.net;
  }

  create(): void {
    const net = this.net;
    const start = net.started;
    if (!start || net.seat === null) { this.scene.start('title', { message: 'Match data missing' }); return; }
    if (start.seats.some((s) => !REGISTRY[s.defId]) || !STAGE_IDS.includes(start.stageId)) { this.net.leave(); this.scene.start('title', { message: DATA_MISMATCH_MESSAGE }); return; }
    this.stage = loadStage(start.stageId);
    // seats this machine plays, in local order (P1 keys / pad 1 drive the first, P2 keys / pad 2 the second); none = watching someone else's tournament bout
    const locals = (net.seats.length > 0 ? net.seats : [net.seat]).map((s) => (start.bout ? start.bout.from.indexOf(s) : s)).filter((s) => s >= 0 && s < start.seats.length).slice(0, 2);
    this.tags = seatTags(locals, start.seats.length);
    if (start.bout) this.tags = this.tags.map((t, i) => (locals.includes(i) ? t : net.lobby?.seats.find((s) => s.seat === start.bout!.from[i])?.name ?? t));
    const registry = matchRegistry(start, REGISTRY, EXTRA_DEFS, CAMPAIGN);
    this.session = new MatchSession(() => new RollbackClient(this.resyncStart ?? start, locals, this.stage, registry, { campaign: CAMPAIGN }));
    this.view = new MatchView(this, RIG, this.stage, this.rb.world, seatTints(start.seats.map((s) => s.defId)));
    this.view.focusIds = locals.length > 0 ? locals : start.seats.map((s) => s.seat);
    this.devices = new Devices();
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
    this.clock = new ServerClock();
    this.clock.anchor(performance.now());
    this.taps = locals.map(() => new TapAccumulator());
    this.lost = false; this.resyncStart = null; this.toastUntil = 0; this.endedAt = 0;
    this.statsAt = performance.now(); this.statsRollbacks = 0; this.rbPerSec = 0; this.stalls = 0;

    this.status = this.hudText(480, 534, '', 13, 0.5, 1);
    this.toast = this.hudText(480, 150, '', 40, 0.5, 0.5);
    this.overlay = this.hudText(480, 270, '', 48, 0.5, 0.5);
    this.campaignHud = start.campaign ? new CampaignHud(this) : null;
    if (start.campaign) this.campaignHud!.flash(CAMPAIGN.stages[start.campaign.stage]!.name, 2000);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
    AUDIO.attach(this);
    matchIntro();
    if (locals.length === 0) { this.toast.setText('WATCHING'); this.toastUntil = performance.now() + TOAST_MS; }
    this.menu = new PauseMenu(ONLINE_PAUSE_ITEMS, locals.length);
    this.menuView = new PauseOverlay(this, this.menu, 'MENU', 'The match keeps running for everyone else', (i) => { const a = this.menu.choose(i); if (a) this.onMenu(a); },
      (i) => {
        const f = this.rb.world.fighters[locals[i]!];
        return f ? { def: f.def, keys: getBindings()[i as 0 | 1]!, label: locals.length > 1 ? `Player ${i + 1}` : '' } : null;
      });
    onKeyDown(this, (e) => {
      if (e.repeat) return;
      if (this.session.isEnded || this.lost) { if (e.code === 'Escape') this.leave(); return; }
      if (e.code === 'Escape') { this.menu.toggle(); this.devices.reset(); this.menuView?.draw(); return; }
      const a = this.menu.key(e.code);
      if (a) this.onMenu(a);
      else this.menuView?.draw();
    });

    // anything that arrived between the lobby's `start` and this scene existing
    this.handle(net.drainBacklog() as NetMsg[]);

    this.off.push(net.on('tick', (m) => this.handle([{ type: 'tick', payload: m }])));
    this.off.push(net.on('checksum', (m) => this.handle([{ type: 'checksum', payload: m }])));
    this.off.push(net.on('snapshot', (m) => this.handle([{ type: 'snapshot', payload: m }])));
    // the server resends start, then snapshot, after a reconnect: rebuild the client from them
    this.off.push(net.on('start', (m) => {
      // the next campaign stage or tournament bout is a new match; stop listening (later messages wait in the backlog) and rebuild
      if ((m.campaign && start.campaign && m.campaign.stage !== start.campaign.stage) || (m.bout && !sameBout(m.bout, start.bout))) {
        for (const f of this.off) f();
        this.off = [];
        this.scene.restart({ net });
        return;
      }
      this.resyncStart = m; this.session.beginResync();
    }));
    // back from a dropped connection to find this bout over: straight to the bracket (after an ordinary end, update() goes there)
    this.off.push(net.on('bracket', (b) => { if (!b.live && !this.session.isEnded && this.scene.isActive()) this.scene.start('online-bracket', { net }); }));
    this.off.push(net.onConnection(() => this.onConnection()));
    // someone already chose Rematch from their results screen: follow the room back to the lobby
    this.off.push(net.on('lobby', (l) => { if (l.phase === 'lobby' && this.scene.isActive()) this.scene.start('lobby', { net }); }));

    if (import.meta.env.DEV || new URLSearchParams(location.search).get('debug') === '1') {
      const scene = this;
      window.__bfOnline = {
        get world() { return scene.rb.world; },
        get confirmedTick() { return scene.rb.confirmedTick; },
        get rtt() { return scene.net.rtt; },
        get rollbacks() { return scene.rb.stats.rollbacks; },
        get seat() { return scene.net.seat ?? -1; },
        get stats() { return scene.rb.stats; },
        get stalls() { return scene.stalls; },
        get needsSnapshot() { return scene.rb.needsSnapshot; },
        get counters() { return scene.session.counters; },
      };
    }
  }

  private hudText(x: number, y: number, text: string, size: number, ox: number, oy: number): Phaser.GameObjects.Text {
    const t = this.add
      .text(x, y, text, { fontSize: `${size}px`, color: '#ffffff', stroke: '#000000', strokeThickness: Math.max(2, size / 8), align: 'center' })
      .setOrigin(ox, oy).setScrollFactor(0).setDepth(HUD_DEPTH);
    this.cameras.main.ignore(t); // drawn by the fixed HUD camera only
    return t;
  }

  private teardown(): void {
    for (const f of this.off) f();
    this.off = [];
    if (this.dropTimer) clearTimeout(this.dropTimer);
    this.dropTimer = null;
    this.devices.destroy();
    this.menuView?.destroy();
    this.menuView = null;
    this.campaignHud?.destroy();
    this.campaignHud = null;
    this.view.destroy();
    delete window.__bfOnline;
  }

  /** Gamepad menu events mirror the keyboard. After the match ends or the connection drops, Start is ignored. */
  private onPadMenu(events: MenuEvent[]): boolean {
    if (this.session.isEnded || this.lost) return false;
    for (const ev of events) {
      if (ev === 'start' || (ev === 'back' && this.menu.open)) { this.menu.toggle(); this.devices.reset(); this.menuView?.draw(); continue; }
      if (!this.menu.open) continue;
      if (ev === 'up') this.menu.move(-1);
      else if (ev === 'down') this.menu.move(1);
      else if (this.menu.guide && (ev === 'left' || ev === 'right')) this.menu.key(ev === 'left' ? 'ArrowLeft' : 'ArrowRight');
      else if (ev === 'confirm') { const a = this.menu.choose(); if (a) { this.onMenu(a); if (a === 'leave') return true; continue; } }
      this.menuView?.draw();
    }
    return false;
  }

  private onMenu(a: PauseAction): void {
    this.devices.reset();
    this.menuView?.draw();
    if (a === 'leave') this.leave();
  }

  private leave(): void {
    this.net.leave();
    this.scene.start('title');
  }

  // ---- messages -----------------------------------------------------------------------------------------------

  private get rb() { return this.session.rb; }

  private handle(msgs: NetMsg[]): void {
    const out = this.session.process(msgs);
    const now = performance.now();
    for (const t of out.seenTicks) this.clock.seen(t, now);
    if (out.seenTicks.length > 0 && !this.session.isResyncing) this.resyncStart = null;
    for (const f of out.fx) this.fx(f.event, f.world);
    for (const text of out.kos) {
      this.toast.setText(text);
      this.toastUntil = now + TOAST_MS;
    }
    if (out.outcome) {
      if (this.menu.open) { this.menu.guide = false; this.menu.toggle(); this.menuView?.draw(); }
      const c = this.rb.confirmedWorld.campaign;
      if (c) {
        const last = c.stage + 1 >= CAMPAIGN.stages.length;
        if (c.outcome === 'clear' && !last) this.view.hud.showBanner('STAGE CLEAR', `${clearLine(c)}    next stage soon`);
        else this.view.hud.showBanner(c.outcome === 'clear' ? 'CAMPAIGN CLEAR!' : 'GAME OVER', 'Results next    Esc: back to title');
        if (c.outcome === 'clear') announceOutcome('win');
      } else {
        this.view.hud.showBanner(out.outcome.text, this.net.started?.bout ? 'Back to the bracket...' : 'Esc: back to title');
        announceOutcome(out.outcome.kind);
      }
      this.endedAt = now;
      if (window.__bfOnline) window.__bfConfirmedResult = this.rb.confirmedWorld.result;
    }
  }

  // ---- connection ---------------------------------------------------------------------------------------------

  private onConnection(): void {
    if (this.net.closed) { this.giveUp(); return; }
    if (!this.net.connected) {
      this.overlay.setText('Reconnecting...');
      if (!this.dropTimer) this.dropTimer = setTimeout(() => { this.net.leave(); this.giveUp(); }, RECONNECT_GIVE_UP_MS);
    } else {
      this.overlay.setText('');
      if (this.dropTimer) clearTimeout(this.dropTimer);
      this.dropTimer = null;
    }
  }

  private giveUp(): void {
    if (this.lost || this.session.isEnded) return;
    this.lost = true;
    if (this.dropTimer) clearTimeout(this.dropTimer);
    this.dropTimer = null;
    this.overlay.setText('Connection lost\nEsc: back to title');
    this.time.delayedCall(3000, () => { if (this.scene.isActive()) this.scene.start('title', { message: 'Connection lost' }); });
  }

  // ---- frame --------------------------------------------------------------------------------------------------

  override update(_t: number, dt: number): void {
    if (this.onPadMenu(this.devices.pollMenu())) return; // left the match
    const now = performance.now();
    if (this.endedAt && this.net.started?.bout && this.net.bracketAt > this.endedAt && now - this.endedAt >= RESULTS_DELAY_MS) { this.scene.start('online-bracket', { net: this.net }); return; }
    if (this.endedAt && this.net.results && now - this.endedAt >= RESULTS_DELAY_MS) { this.scene.start('results', { net: this.net }); return; }
    if (!this.lost && !this.session.isEnded && this.net.connected && !this.session.isResyncing) {
      this.stepper.advance(dt, () => this.fixedStep(now));
    }
    this.view.updateParticles(dt);
    this.session.smoother.tick();
    this.view.render(this.rb.world, (id) => this.session.smoother.offset(String(id)), this.rb.confirmedWorld, this.tags);
    this.campaignHud?.update(this.rb.world);
    this.drawStatus(now);
  }

  /** Cosmetic fx, plus the campaign's wave call-outs. */
  private fx(e: SimEvent, w: World): void {
    this.view.applyEventFx(e, w);
    const call = this.campaignHud && waveCall(w, e);
    if (call) this.campaignHud!.flash(...call);
  }

  private fixedStep(now: number): void {
    const n = this.rb.stepsFor(this.clock.estimate(now, this.net.rtt), this.net.rtt);
    for (let k = 0; k < n; k++) {
      const before = this.rb.world.tick;
      const frames = this.taps.map((tap, i) => tap.frame(this.menu.open ? 0 : this.devices.read(i as 0 | 1)));
      const msgs = this.rb.tickLocals(frames);
      const advanced = this.rb.world.tick > before;
      for (const tap of this.taps) tap.commit(advanced);
      if (!advanced) this.stalls++;
      msgs.forEach((m, i) => this.net.sendInput(m, i));
      if (advanced) for (const f of this.session.predicted()) this.fx(f.event, f.world);
    }
  }

  private drawStatus(now: number): void {
    if (now - this.statsAt >= STATS_WINDOW_MS) {
      this.rbPerSec = ((this.rb.stats.rollbacks - this.statsRollbacks) * 1000) / (now - this.statsAt);
      this.statsRollbacks = this.rb.stats.rollbacks;
      this.statsAt = now;
    }
    this.status.setText(`ROOM ${this.net.code}   ping ${Math.round(this.net.rtt)} ms   rollbacks ${this.rbPerSec.toFixed(1)}/s`);
    if (this.toastUntil && now > this.toastUntil) { this.toast.setText(''); this.toastUntil = 0; }
  }
}
