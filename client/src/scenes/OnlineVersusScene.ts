import Phaser from 'phaser';
import {
  FixedStepper, MAX_CATCHUP_STEPS, RollbackClient, TICK_MS, validateStage, type CharacterRegistry, type ChecksumMsg, type MatchStart, type SnapshotMsg, type StageDef, type TickInputs, type World,
} from '@bf/shared';
import stageJson from '../../../data/stages/training-yard.json';
import { RIG, ROSTER } from '../roster';
import { Devices } from '../input/devices';
import { MatchView } from '../render/MatchView';
import { ServerClock, TapAccumulator } from '../net/clock';
import { RECONNECT_GIVE_UP_MS, type NetClient } from '../net/NetClient';
import { KoAnnouncer, outcomeOf } from '../net/outcome';
import { onKeyDown } from '../ui';
import { EventDedupe, Smoother } from '../net/smooth';

const HUD_DEPTH = 100001;
const STATS_WINDOW_MS = 1000;
const TOAST_MS = 1500;

declare global {
  interface Window { __bfOnline?: { readonly world: World; readonly confirmedTick: number; readonly rtt: number; readonly rollbacks: number; readonly seat: number } }
}

const REGISTRY: CharacterRegistry = Object.fromEntries(ROSTER.map((c) => [c.id, c]));

function loadStage(): StageDef {
  const r = validateStage(stageJson);
  if (!r.ok) throw new Error(`invalid stage: ${r.errors.join('; ')}`);
  return r.value;
}

/** Same-character fighters get their accent colour as tint so they can be told apart (the local mirror-match rule). */
export function seatTints(start: MatchStart): number[] {
  const seen = new Set<string>();
  return start.seats.map((s) => {
    const def = REGISTRY[s.defId]!;
    const dup = seen.has(s.defId);
    seen.add(s.defId);
    return dup ? def.theme.accent : def.theme.tint;
  });
}

/**
 * One local player per browser, server-authoritative with rollback prediction. Every fighter is predicted by a
 * RollbackClient; this scene only paces it, feeds it messages and draws its world.
 *
 * Side-effect rule: cosmetic fx (spark, flash, shake) may come from predicted events, de-duplicated across rollbacks.
 * The KO toast and the win/draw banner are read from the CONFIRMED world only, so a mispredicted KO never shows.
 */
export class OnlineVersusScene extends Phaser.Scene {
  private net!: NetClient;
  private stage!: StageDef;
  private rb!: RollbackClient;
  private view!: MatchView;
  private devices!: Devices;
  private stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
  private clock = new ServerClock();
  private taps = new TapAccumulator();
  private smoother = new Smoother();
  private dedupe = new EventDedupe();
  private kos = new KoAnnouncer();
  private status!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private toastUntil = 0;
  private overlay!: Phaser.GameObjects.Text;
  private ended = false;
  private resync: MatchStart | null = null;
  private dropTimer: ReturnType<typeof setTimeout> | null = null;
  private lost = false;
  private statsAt = 0;
  private statsRollbacks = 0;
  private rbPerSec = 0;
  private off: (() => void)[] = [];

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
    this.stage = loadStage();
    this.rb = new RollbackClient(start, net.seat, this.stage, REGISTRY);
    this.view = new MatchView(this, RIG, this.stage, this.rb.world, seatTints(start));
    this.devices = new Devices();
    this.stepper = new FixedStepper(TICK_MS, MAX_CATCHUP_STEPS);
    this.clock = new ServerClock();
    this.clock.anchor(performance.now());
    this.taps = new TapAccumulator();
    this.smoother = new Smoother();
    this.dedupe = new EventDedupe();
    this.kos = new KoAnnouncer();
    this.ended = false; this.lost = false; this.resync = null; this.toastUntil = 0;
    this.statsAt = performance.now(); this.statsRollbacks = 0; this.rbPerSec = 0;

    const many = start.seats.length > 2;
    this.status = this.hudText(480, many ? 84 : 10, '', 13, 0.5, 0);
    this.toast = this.hudText(480, 150, '', 40, 0.5, 0.5);
    this.overlay = this.hudText(480, 270, '', 48, 0.5, 0.5);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
    onKeyDown(this, (e) => { if (e.code === 'Escape' && (this.ended || this.lost)) this.leave(); });

    // anything that arrived between the lobby's `start` and this scene existing
    const buffered = net.drainBacklog();
    for (const m of buffered) {
      if (m.type === 'tick') this.onTick(m.payload as TickInputs);
      else if (m.type === 'checksum') this.rb.onChecksum(m.payload as ChecksumMsg);
      else this.onSnapshot(m.payload as SnapshotMsg);
    }
    this.reconcile();
    this.afterMessages();

    this.off.push(net.on('tick', (m) => { this.onTick(m); this.reconcile(); this.afterMessages(); }));
    this.off.push(net.on('checksum', (m) => { this.rb.onChecksum(m); this.reconcile(); this.afterMessages(); }));
    this.off.push(net.on('snapshot', (m) => { this.onSnapshot(m); this.reconcile(); this.afterMessages(); }));
    // the server resends start, then snapshot, after a reconnect: rebuild the client from them
    this.off.push(net.on('start', (m) => { this.resync = m; }));
    this.off.push(net.onConnection(() => this.onConnection()));

    if (import.meta.env.DEV || new URLSearchParams(location.search).get('debug') === '1') {
      const scene = this;
      window.__bfOnline = {
        get world() { return scene.rb.world; },
        get confirmedTick() { return scene.rb.confirmedTick; },
        get rtt() { return scene.net.rtt; },
        get rollbacks() { return scene.rb.stats.rollbacks; },
        get seat() { return scene.net.seat ?? -1; },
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
    this.view.destroy();
    delete window.__bfOnline;
  }

  private leave(): void {
    this.net.leave();
    this.scene.start('title');
  }

  // ---- messages -----------------------------------------------------------------------------------------------

  private onTick(m: TickInputs): void {
    if (this.resync) return; // a rebuild is pending; the snapshot that follows replaces everything
    this.clock.seen(m.tick, performance.now());
    this.rb.onTickInputs(m);
  }

  private onSnapshot(m: SnapshotMsg): void {
    if (this.resync) {
      this.rb = new RollbackClient(this.resync, this.net.seat!, this.stage, REGISTRY);
      this.resync = null;
      this.smoother = new Smoother();
      this.taps = new TapAccumulator();
    }
    this.clock.seen(m.tick, performance.now());
    this.rb.onSnapshot(m);
  }

  /** Rebuild the present after messages. Smoothing records the sim position before and after, and the offset hides the jump. */
  private reconcile(): void {
    const old = this.rb.world;
    const before = old.fighters.map((f) => ({ x: f.x, y: f.y, z: f.z }));
    this.rb.reconcile();
    const now = this.rb.world;
    if (now === old) return;
    now.fighters.forEach((f, i) => {
      const b = before[i];
      if (b && (b.x !== f.x || b.y !== f.y || b.z !== f.z)) this.smoother.correct(String(f.id), b, f);
    });
    this.feedEvents(now.tick, now);
  }

  /** After any message: events of the newest confirmed tick (cosmetic, de-duplicated) and the confirmed-only banners. */
  private afterMessages(): void {
    const c = this.rb.confirmedWorld;
    this.feedEvents(c.tick, c, this.rb.world);
    for (const text of this.kos.fresh(c)) {
      this.toast.setText(text);
      this.toastUntil = performance.now() + TOAST_MS;
    }
    const out = outcomeOf(c);
    if (out && !this.ended) {
      this.ended = true;
      this.view.hud.showBanner(out.text, 'Esc: back to title');
    }
  }

  private feedEvents(tick: number, from: World, at: World = from): void {
    for (const e of this.dedupe.acceptTick(tick, from.events)) this.view.applyEventFx(e, at);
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
    if (this.lost || this.ended) return;
    this.lost = true;
    if (this.dropTimer) clearTimeout(this.dropTimer);
    this.dropTimer = null;
    this.overlay.setText('Connection lost\nEsc: back to title');
    this.time.delayedCall(3000, () => { if (this.scene.isActive()) this.scene.start('title', { message: 'Connection lost' }); });
  }

  // ---- frame --------------------------------------------------------------------------------------------------

  update(_t: number, dt: number): void {
    const now = performance.now();
    if (!this.lost && this.net.connected && !this.resync) {
      this.stepper.advance(dt, () => this.fixedStep(now));
    }
    this.view.updateParticles(dt);
    this.smoother.tick();
    this.view.render(this.rb.world, (id) => this.smoother.offset(String(id)));
    this.drawStatus(now);
  }

  private fixedStep(now: number): void {
    const n = this.rb.stepsFor(this.clock.estimate(now, this.net.rtt), this.net.rtt);
    for (let k = 0; k < n; k++) {
      const before = this.rb.world.tick;
      const msg = this.rb.tickLocal(this.taps.frame(this.devices.read(0)));
      const advanced = this.rb.world.tick > before;
      this.taps.commit(advanced);
      this.net.sendInput(msg);
      if (advanced) this.feedEvents(this.rb.world.tick, this.rb.world);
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
