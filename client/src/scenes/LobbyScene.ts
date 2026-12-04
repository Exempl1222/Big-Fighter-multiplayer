import Phaser from 'phaser';
import { Button, MAX_SEATS, type LobbyMsg } from '@bf/shared';
import { Devices } from '../input/devices';
import { RigView } from '../render/RigView';
import { skinFor } from '../render/skins';
import { viewExtras } from '../render/aura';
import { AUDIO } from '../audio/audio';
import { ARCHETYPES, RIG, ROSTER, rosterIndex } from '../roster';
import { moveCursor, pressedBits } from '../select';
import { RECONNECT_GIVE_UP_MS, type NetClient } from '../net/NetClient';
import { canBegin, isHost, sortedSeats } from '../net/lobby';
import { onKeyDown, textButton } from '../ui';

declare global {
  interface Window { __bfLobby?: { code: string; seat: number | null } }
}

const TILE_W = 108;
const TILE_H = 124;
const TILE_GAP = 8;
const GRID_X = 16;
const GRID_Y = 150;
const COLS = 5;
const LIST_X = 610;
const ROW_H = 34;

/** Pre-match room: code, seats, fighter picker (P1 keys), Ready, and host-only Add bot / Begin. */
export class LobbyScene extends Phaser.Scene {
  private net!: NetClient;
  private devices!: Devices;
  private prev = 0;
  private cursor = 0;
  private cursorGfx!: Phaser.GameObjects.Graphics;
  private listGfx!: Phaser.GameObjects.Graphics;
  private rows: Phaser.GameObjects.Text[] = [];
  private codeText!: Phaser.GameObjects.Text;
  private infoText!: Phaser.GameObjects.Text;
  private readyBtn!: Phaser.GameObjects.Text;
  private botBtn!: Phaser.GameObjects.Text;
  private beginBtn!: Phaser.GameObjects.Text;
  private off: (() => void)[] = [];
  private dropTimer: ReturnType<typeof setTimeout> | null = null;
  private notice!: Phaser.GameObjects.Text;

  constructor() {
    super('lobby');
  }

  init(data: { net: NetClient }): void {
    this.net = data.net;
  }

  create(): void {
    const net = this.net;
    if (net.started) { this.scene.start('online', { net }); return; }
    if (import.meta.env.DEV || new URLSearchParams(location.search).get('debug') === '1') window.__bfLobby = { get code() { return net.code; }, get seat() { return net.seat; } };
    AUDIO.attach(this);
    AUDIO.music('menu');
    this.devices = new Devices();
    this.prev = 0;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.devices.destroy(); for (const f of this.off) f(); this.off = []; if (this.dropTimer) clearTimeout(this.dropTimer); this.dropTimer = null; });

    this.codeText = this.add.text(480, 12, '', { fontSize: '72px', color: '#ffe08a', stroke: '#000000', strokeThickness: 8 }).setOrigin(0.5, 0);
    this.add.text(480, 100, 'Share this code. Friends choose Join on the title screen.', { fontSize: '14px', color: '#9a9ab8' }).setOrigin(0.5, 0);

    ROSTER.forEach((def, i) => {
      const { x, y } = this.tile(i);
      this.add.rectangle(x + TILE_W / 2, y + TILE_H / 2, TILE_W, TILE_H, 0x34344a);
      const view = new RigView(this, RIG, def.theme.tint, def.rigScale, 0, def.weapon, skinFor(def.id), null, viewExtras(def.theme.element));
      view.draw(RIG.poses['idle']!, 1, x + TILE_W / 2, y + 96, 1);
      this.add.text(x + TILE_W / 2, y + 100, def.name.toUpperCase(), { fontSize: '13px', color: '#ffffff' }).setOrigin(0.5, 0);
      this.add.text(x + TILE_W / 2, y + 114, ARCHETYPES[i]!, { fontSize: '10px', color: '#b8b8d0' }).setOrigin(0.5, 0);
      this.add.zone(x + TILE_W / 2, y + TILE_H / 2, TILE_W, TILE_H).setInteractive().on('pointerdown', () => { this.cursor = i; this.pick(); });
    });
    this.cursorGfx = this.add.graphics().setDepth(10);
    this.listGfx = this.add.graphics();
    this.rows = Array.from({ length: MAX_SEATS }, (_, i) =>
      this.add.text(LIST_X, GRID_Y + 24 + i * ROW_H, '', { fontSize: '15px', color: '#ffffff' }).setOrigin(0, 0.5));
    this.add.text(LIST_X, GRID_Y - 4, 'SEATS', { fontSize: '14px', color: '#9a9ab8' }).setOrigin(0, 1);

    this.readyBtn = textButton(this, 660, 470, 'Ready (R)', () => this.toggleReady(), 18);
    this.botBtn = textButton(this, 820, 430, 'Add bot (B)', () => net.send('addBot', {}), 16);
    this.beginBtn = textButton(this, 850, 470, 'Begin (Enter)', () => this.begin(), 18);
    textButton(this, 610, 430, 'Team (T)', () => this.cycleTeam(), 16).setOrigin(0, 0.5);
    this.add.text(16, 520, 'WASD move, J pick fighter, R ready, T team, Esc leave', { fontSize: '12px', color: '#9a9ab8' }).setOrigin(0, 1);
    this.infoText = this.add.text(16, 430, '', { fontSize: '14px', color: '#ff9a9a' });

    onKeyDown(this, (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyR') this.toggleReady();
      else if (e.code === 'KeyB') net.send('addBot', {});
      else if (e.code === 'KeyT') this.cycleTeam();
      else if (e.code === 'Enter') this.begin();
      else if (e.code === 'Escape') this.leave();
    });

    this.off.push(net.on('lobby', () => this.refresh()));
    this.off.push(net.on('seat', () => this.refresh()));
    this.off.push(net.on('start', () => { if (this.scene.isActive()) this.scene.start('online', { net }); }));
    this.notice = this.add.text(480, 270, '', { fontSize: '48px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 }).setOrigin(0.5).setDepth(20);
    this.off.push(net.onConnection(() => this.onConnection()));

    const mine = net.lobby?.seats.find((s) => s.seat === net.seat);
    this.cursor = Math.max(0, rosterIndex(mine?.defId ?? null));
    this.refresh();
  }

  /** A lobby client is removed by the server on drop, so a reconnect usually fails: show it, give up after 30 s. */
  private onConnection(): void {
    const net = this.net;
    if (!this.scene.isActive()) return;
    if (net.closed) { this.scene.start('title', { message: 'Connection lost' }); return; }
    if (!net.connected) {
      this.notice.setText('Reconnecting...');
      if (!this.dropTimer) this.dropTimer = setTimeout(() => { net.leave(); if (this.scene.isActive()) this.scene.start('title', { message: 'Connection lost' }); }, RECONNECT_GIVE_UP_MS);
    } else {
      this.notice.setText('');
      if (this.dropTimer) clearTimeout(this.dropTimer);
      this.dropTimer = null;
    }
  }

  private tile(i: number): { x: number; y: number } {
    return { x: GRID_X + (i % COLS) * (TILE_W + TILE_GAP), y: GRID_Y + Math.floor(i / COLS) * (TILE_H + TILE_GAP) };
  }

  private me(): LobbyMsg['seats'][number] | undefined {
    return this.net.lobby?.seats.find((s) => s.seat === this.net.seat);
  }

  private pick(): void {
    this.net.send('pick', { defId: ROSTER[this.cursor]!.id });
  }

  private toggleReady(): void {
    this.net.send('ready', { ready: !this.me()?.ready });
  }

  private cycleTeam(): void {
    const me = this.me();
    if (me) this.net.send('team', { team: (me.team + 1) % MAX_SEATS });
  }

  private begin(): void {
    const l = this.net.lobby;
    if (l && canBegin(l.seats, this.net.seat, l.host)) this.net.send('begin');
  }

  private leave(): void {
    this.net.leave();
    this.scene.start('title');
  }

  update(): void {
    const cur = this.devices.read(0);
    const pressed = pressedBits(this.prev, cur);
    this.prev = cur;
    if (pressed & Button.Left) this.cursor = moveCursor(this.cursor, 'left');
    if (pressed & Button.Right) this.cursor = moveCursor(this.cursor, 'right');
    if (pressed & Button.Up) this.cursor = moveCursor(this.cursor, 'up');
    if (pressed & Button.Down) this.cursor = moveCursor(this.cursor, 'down');
    if (pressed & Button.Attack) this.pick();
    this.drawCursor();
  }

  private drawCursor(): void {
    const g = this.cursorGfx.clear();
    const { x, y } = this.tile(this.cursor);
    g.lineStyle(3, 0xff5a5a, 1).strokeRect(x, y, TILE_W, TILE_H);
    const mine = this.me();
    const picked = mine ? rosterIndex(mine.defId) : -1;
    if (picked >= 0) {
      const p = this.tile(picked);
      g.fillStyle(0xff5a5a, 0.18).fillRect(p.x, p.y, TILE_W, TILE_H);
    }
  }

  private refresh(): void {
    const l = this.net.lobby;
    this.codeText.setText(l?.code ?? this.net.code);
    const seats = l ? sortedSeats(l.seats) : [];
    const g = this.listGfx.clear();
    this.rows.forEach((row, i) => {
      const s = seats[i];
      if (!s) { row.setText(''); return; }
      const mineRow = s.seat === this.net.seat;
      if (mineRow) g.fillStyle(0xffffff, 0.08).fillRect(LIST_X - 6, GRID_Y + 24 + i * ROW_H - ROW_H / 2, 340, ROW_H - 2);
      const def = ROSTER[Math.max(0, rosterIndex(s.defId))]!;
      const tag = s.bot ? ' [bot]' : s.seat === l?.host ? ' [host]' : '';
      const state = s.bot || s.ready ? 'READY' : 'not ready';
      const link = s.connected ? '' : '  (disconnected)';
      row.setText(`${s.name}${mineRow ? ' (you)' : ''}${tag}\n${def.name} | team ${s.team + 1} | ${state}${link}`).setFontSize(12).setLineSpacing(0)
        .setColor(s.bot || s.ready ? '#9aff9a' : '#ffffff');
    });
    const me = this.me();
    const host = !!l && isHost(this.net.seat, l.host);
    this.readyBtn.setText(me?.ready ? 'Unready (R)' : 'Ready (R)');
    this.botBtn.setVisible(host);
    this.beginBtn.setVisible(host).setAlpha(l && canBegin(l.seats, this.net.seat, l.host) ? 1 : 0.35);
    this.infoText.setText(host ? 'Begin needs 2+ seats, everyone ready.' : 'Waiting for the host to begin.');
  }
}
