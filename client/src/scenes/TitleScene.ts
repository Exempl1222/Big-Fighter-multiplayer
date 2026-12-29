import Phaser from 'phaser';
import { NetClient, serverUrl } from '../net/NetClient';
import { menuBackdrop } from '../render/menuBackdrop';
import { onPadKeys } from '../input/padKeys';
import { onKeyDown } from '../ui';
import { CODE_LENGTH, isValidCode, padCode, typeCode } from '../net/lobby';
import { preloadArt } from '../render/art';
import { trackLoading } from '../loading';
import { AUDIO, preloadAudio } from '../audio/audio';
import { CAMPAIGN_MAX_SEATS } from '../campaignData';

/** long enough for a free-tier server to wake from sleep (about a minute) */
const CONNECT_TIMEOUT_MS = 90_000;
const ITEMS = ['Campaign', 'Local match', 'Tournament', 'Host online', 'Join', 'Moves', 'Controls'] as const;
type Item = (typeof ITEMS)[number];

declare global {
  /** debug: set once the title menu takes keys (its art has loaded) */
  interface Window { __bfTitle?: boolean }
}

/** First screen. With ?test=1 it steps aside so the local-match boot path (select -> versus) is exactly as before. */
export class TitleScene extends Phaser.Scene {
  private cursor = 0;
  private mode: 'menu' | 'join' = 'menu';
  private code = '';
  private busy = false;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private status = '';
  private labels: Phaser.GameObjects.Text[] = [];
  private codeText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;

  constructor() {
    super('title');
  }

  init(data: { message?: string }): void {
    this.status = data?.message ?? '';
  }

  preload(): void {
    trackLoading(this);
    preloadArt(this);
    preloadAudio(this);
  }

  create(): void {
    AUDIO.attach(this);
    AUDIO.music('menu');
    const q0 = new URLSearchParams(location.search);
    if (q0.get('test') === '1') {
      // ?test=1&campaign=<easy|normal|hard>&p1=<id>[&p2=<id>][&cstage=<n>][&friends=<id,id>] boots straight into a campaign stage
      const diff = q0.get('campaign');
      if (diff === 'easy' || diff === 'normal' || diff === 'hard') {
        const friends = (q0.get('friends') ?? '').split(',').filter((s) => s !== '');
        const picks = [q0.get('p1') ?? 'kael', ...(q0.get('p2') ? [q0.get('p2')!] : []), ...friends].slice(0, CAMPAIGN_MAX_SEATS);
        this.scene.start('campaign', { difficulty: diff, picks, bots: picks.length - Math.min(picks.length, q0.get('p2') ? 2 : 1), stage: Number(q0.get('cstage') ?? 0), kos: [] });
        return;
      }
      this.scene.start('select');
      return;
    }
    this.cursor = 0; this.mode = 'menu'; this.code = ''; this.busy = false; this.timer = null;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.clearTimer());
    menuBackdrop(this, 'old-market', 0.55, [
      { id: 'sable', x: 255, y: 408, facing: 1, scale: 1.5 }, { id: 'brakka', x: 60, y: 418, facing: 1, scale: 1.5 }, { id: 'kael', x: 160, y: 470, facing: 1, scale: 2.2 },
      { id: 'npc-duelist', x: 705, y: 408, facing: -1, scale: 1.5 }, { id: 'npc-bruiser', x: 895, y: 418, facing: -1, scale: 1.5 }, { id: 'malcor', x: 800, y: 470, facing: -1, scale: 2.2 },
    ]);
    this.add.text(480, 70, 'BIG FIGHTER', { fontSize: '64px', color: '#ffffff', stroke: '#000000', strokeThickness: 8 }).setOrigin(0.5);
    this.labels = ITEMS.map((label, i) =>
      this.add.text(480, 155 + i * 40, label, { fontSize: '30px', color: '#ffffff' }).setOrigin(0.5).setInteractive({ useHandCursor: true })
        .on('pointerdown', () => { this.cursor = i; this.activate(); })
        .on('pointerover', () => { if (this.mode === 'menu') this.cursor = i; }),
    );
    this.codeText = this.add.text(480, 425, '', { fontSize: '40px', color: '#ffe08a' }).setOrigin(0.5);
    this.statusText = this.add.text(480, 475, '', { fontSize: '18px', color: '#ff9a9a' }).setOrigin(0.5);
    this.hintText = this.add.text(480, 515, '', { fontSize: '14px', color: '#c8c8e0' }).setOrigin(0.5, 1);
    onKeyDown(this, (e) => this.onKey(e));
    onPadKeys(this, (e) => (this.mode === 'join' && !this.busy ? this.onJoinPad(e) : this.onKey(e)));
    this.draw();
    // test-only hook for tools/netload.mjs: `?debug=1&join=ABCD` joins that room without typing
    const q = new URLSearchParams(location.search);
    if (q.get('debug') === '1') window.__bfTitle = true;
    const joinCode = q.get('debug') === '1' ? q.get('join') : null;
    if (joinCode && isValidCode(joinCode)) this.connect(() => NetClient.join(serverUrl(location.search), location.search, joinCode));
  }

  private onKey(e: KeyboardEvent): void {
    if (this.busy) {
      if (e.key === 'Escape') this.abort('Cancelled');
      return;
    }
    if (this.mode === 'join') {
      if (e.key === 'Escape') { this.mode = 'menu'; this.status = ''; AUDIO.play({ key: 'ui_back' }); }
      else if (e.key === 'Enter') this.submitJoin();
      else this.code = typeCode(this.code, e.key);
      this.draw();
      return;
    }
    const before = this.cursor;
    if (e.code === 'ArrowUp' || e.code === 'KeyW') this.cursor = (this.cursor + ITEMS.length - 1) % ITEMS.length;
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') this.cursor = (this.cursor + 1) % ITEMS.length;
    else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ') this.activate();
    if (this.cursor !== before) AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  /** Typing the room code on a gamepad: Up / Down changes the last letter, Right adds one, Left removes one. */
  private onJoinPad(e: KeyboardEvent): void {
    const next = padCode(this.code, e.code);
    if (next === null) { this.onKey(e); return; } // join or back
    this.code = next;
    AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  private activate(): void {
    if (this.busy || this.mode !== 'menu') return;
    const item: Item = ITEMS[this.cursor]!;
    this.status = '';
    AUDIO.play({ key: 'ui_select' });
    if (item === 'Campaign') this.scene.start('campaignSelect');
    else if (item === 'Local match') this.scene.start('localSetup');
    else if (item === 'Tournament') this.scene.start('tourney');
    else if (item === 'Host online') this.connect(() => NetClient.host(serverUrl(location.search), location.search));
    else if (item === 'Moves') this.scene.start('moves');
    else if (item === 'Controls') this.scene.start('controls', { from: 'title' });
    else { this.mode = 'join'; this.code = ''; this.draw(); }
  }

  private submitJoin(): void {
    if (!isValidCode(this.code)) { this.status = `Type the ${CODE_LENGTH}-letter room code`; return; }
    const code = this.code;
    this.connect(() => NetClient.join(serverUrl(location.search), location.search, code));
  }

  private connect(open: () => Promise<NetClient>): void {
    this.busy = true;
    this.status = 'Connecting... a sleeping server can take up to a minute to wake (Esc to cancel)';
    this.draw();
    const mine = ++this.attempt;
    this.timer = setTimeout(() => { if (this.attempt === mine) this.abort('Could not connect: timed out'); }, CONNECT_TIMEOUT_MS);
    open().then(
      (net) => {
        if (this.attempt !== mine || !this.scene.isActive()) { net.leave(); return; } // cancelled or timed out meanwhile
        this.clearTimer();
        this.scene.start('lobby', { net });
      },
      (err: unknown) => {
        if (this.attempt === mine) this.abort(`Could not connect: ${err instanceof Error ? err.message : String(err)}`);
      },
    );
  }

  /** Give up on the pending connection (a late success is discarded) and re-enable input. */
  private abort(message: string): void {
    this.attempt++;
    this.clearTimer();
    this.busy = false;
    this.status = message;
    if (this.scene.isActive()) this.draw();
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private draw(): void {
    this.labels.forEach((l, i) => l.setColor(this.mode === 'menu' && i === this.cursor ? '#ffe08a' : '#ffffff').setText((this.mode === 'menu' && i === this.cursor ? '> ' : '') + ITEMS[i]!));
    this.codeText.setText(this.mode === 'join' ? `Code: ${this.code.padEnd(CODE_LENGTH, '_').split('').join(' ')}` : '');
    this.statusText.setText(this.status);
    this.hintText.setText(this.mode === 'join' ? 'Type the room code, Enter to join, Esc to go back    Gamepad: Up / Down letter, Right next, A join, B back' : 'W/S or arrows to choose, Enter to select    Gamepad: D-pad and A');
  }
}
