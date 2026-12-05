import Phaser from 'phaser';
import { Button, MAX_SEATS, RANDOM_STAGE, type LobbyMsg } from '@bf/shared';
import { Devices } from '../input/devices';
import { getBindings, keyLabel } from '../input/bindings';
import { RigView } from '../render/RigView';
import { skinFor } from '../render/skins';
import { viewExtras } from '../render/aura';
import { AUDIO } from '../audio/audio';
import { ARCHETYPES, RIG, ROSTER, rosterIndex } from '../roster';
import { moveCursor, pressedBits } from '../select';
import { RECONNECT_GIVE_UP_MS, type NetClient } from '../net/NetClient';
import { beginBlocker } from '@bf/shared';
import { canBegin, coopLabel, formatClock, isHost, modeLabel, nextCoop, nextDifficulty, nextPreset, nextStocks, nextTime, rulesSummary, sortedSeats } from '../net/lobby';
import { teamColor, teamName } from '../teams';
import { onKeyDown, textButton } from '../ui';
import { nextStageChoice, stageName } from '../gameData';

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
const ROW_H = 30;

/** Pre-match room: code, seats, fighter picker (P1 keys; P2 keys for an optional second player on this machine), Ready,
 *  and host-only Add bot / Begin. */
export class LobbyScene extends Phaser.Scene {
  private net!: NetClient;
  private devices!: Devices;
  /** Per local player (P1, P2 on this machine). */
  private prev = [0, 0];
  private cursor = [0, 0];
  private cursorGfx!: Phaser.GameObjects.Graphics;
  private listGfx!: Phaser.GameObjects.Graphics;
  private rows: Phaser.GameObjects.Text[] = [];
  private codeText!: Phaser.GameObjects.Text;
  private infoText!: Phaser.GameObjects.Text;
  private readyBtn!: Phaser.GameObjects.Text;
  private botBtn!: Phaser.GameObjects.Text;
  private beginBtn!: Phaser.GameObjects.Text;
  private teamBtn!: Phaser.GameObjects.Text;
  private localBtn!: Phaser.GameObjects.Text;
  private ruleBtns: Phaser.GameObjects.Text[] = [];
  private rulesText!: Phaser.GameObjects.Text;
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
    this.prev = [0, 0];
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
      this.add.zone(x + TILE_W / 2, y + TILE_H / 2, TILE_W, TILE_H).setInteractive().on('pointerdown', () => { this.cursor[0] = i; this.pick(0); });
    });
    this.cursorGfx = this.add.graphics().setDepth(10);
    this.listGfx = this.add.graphics();
    this.rows = Array.from({ length: MAX_SEATS }, (_, i) =>
      this.add.text(LIST_X, GRID_Y + 24 + i * ROW_H, '', { fontSize: '15px', color: '#ffffff' }).setOrigin(0, 0.5));
    this.add.text(LIST_X, GRID_Y + 8, 'SEATS', { fontSize: '14px', color: '#9a9ab8' }).setOrigin(0, 1);

    this.readyBtn = textButton(this, 660, 470, 'Ready (R)', () => this.toggleReady(0), 18);
    this.botBtn = textButton(this, 820, 430, 'Add bot (B)', () => net.send('addBot', {}), 16);
    this.beginBtn = textButton(this, 850, 470, 'Begin (Enter)', () => this.begin(), 18);
    this.teamBtn = textButton(this, 610, 430, 'Team (T)', () => this.cycleTeam(0), 16).setOrigin(0, 0.5);
    this.localBtn = textButton(this, 470, 470, '', () => this.toggleLocal(), 16);
    const [b1, b2] = getBindings();
    const dirs = (m: typeof b1) => `${keyLabel(m.up)}${keyLabel(m.left)}${keyLabel(m.down)}${keyLabel(m.right)}`;
    this.add.text(16, 506, `P1: ${dirs(b1)} move, ${keyLabel(b1.attack)} pick, R ready, T team, Esc leave. Host: 1 mode, 2 stocks, 3 time, 4 bot level, 5 stage, 6 campaign, F fill`, { fontSize: '12px', color: '#9a9ab8' }).setOrigin(0, 1);
    this.add.text(16, 524, `P2 on this machine: ${keyLabel(b2.attack)} to join / pick, ${dirs(b2)} move, ${keyLabel(b2.jump)} ready, ${keyLabel(b2.defend)} team, P add/remove`, { fontSize: '12px', color: '#8ac4ff' }).setOrigin(0, 1);
    this.ruleBtns = [
      textButton(this, 90, 128, '', () => this.cycleMode(), 13),
      textButton(this, 240, 128, '', () => this.cycleStocks(), 13),
      textButton(this, 365, 128, '', () => this.cycleTime(), 13),
      textButton(this, 530, 128, '', () => this.cycleStage(), 13),
      textButton(this, 705, 128, '', () => this.cycleDifficulty(), 13),
      textButton(this, 865, 128, 'Fill bots (F)', () => this.hostSend((n) => n.send('fill', {})), 13),
      textButton(this, 865, 100, '', () => this.cycleCoop(), 13),
    ];
    this.rulesText = this.add.text(480, 128, '', { fontSize: '14px', color: '#ffe08a' }).setOrigin(0.5);
    this.infoText = this.add.text(16, 430, '', { fontSize: '14px', color: '#ff9a9a' });

    onKeyDown(this, (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyR') this.toggleReady(0);
      else if (e.code === 'KeyB') net.send('addBot', {});
      else if (e.code === 'KeyT') this.cycleTeam(0);
      else if (e.code === 'KeyP') this.toggleLocal();
      else if (e.code === 'Digit1') this.cycleMode();
      else if (e.code === 'Digit2') this.cycleStocks();
      else if (e.code === 'Digit3') this.cycleTime();
      else if (e.code === 'Digit4') this.cycleDifficulty();
      else if (e.code === 'Digit5') this.cycleStage();
      else if (e.code === 'Digit6') this.cycleCoop();
      else if (e.code === 'KeyF') this.hostSend((n) => n.send('fill', {}));
      else if (e.code === 'Enter') this.begin();
      else if (e.code === 'Escape') this.leave();
    });

    this.off.push(net.on('lobby', () => this.refresh()));
    this.off.push(net.on('seat', () => this.refresh()));
    this.off.push(net.on('start', () => { if (this.scene.isActive()) this.scene.start('online', { net }); }));
    this.notice = this.add.text(480, 270, '', { fontSize: '48px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 }).setOrigin(0.5).setDepth(20);
    this.off.push(net.onConnection(() => this.onConnection()));

    this.cursor = [0, 1].map((k) => Math.max(0, rosterIndex(this.me(k)?.defId ?? null)));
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

  /** Seat of local player `local` (0 = P1 here, 1 = P2 here), if it has one. */
  private me(local = 0): LobbyMsg['seats'][number] | undefined {
    const seat = local === 0 ? this.net.seat : this.net.seats[local];
    return seat === undefined || seat === null ? undefined : this.net.lobby?.seats.find((s) => s.seat === seat);
  }

  private pick(local: number): void {
    this.net.send('pick', { defId: ROSTER[this.cursor[local]!]!.id, local });
  }

  private toggleReady(local: number): void {
    const me = this.me(local);
    if (me) this.net.send('ready', { ready: !me.ready, local });
  }

  private cycleTeam(local: number): void {
    const me = this.me(local);
    if (me && this.net.lobby?.rules.mode === 'teams') this.net.send('team', { team: (me.team + 1) % MAX_SEATS, local });
  }

  /** Add or remove a second player on this machine (their own seat, P2 keys / pad 2). */
  private toggleLocal(): void {
    if (this.net.lobby?.phase !== 'lobby') return;
    if (this.me(1)) this.net.send('removeLocal');
    else if ((this.net.lobby?.seats.length ?? MAX_SEATS) < MAX_SEATS) this.net.send('addLocal', { defId: ROSTER[this.cursor[1]!]!.id });
  }

  /** Lobby settings only the host may change (the server ignores anyone else; this just avoids sending). */
  private hostSend(send: (net: NetClient) => void): void {
    const l = this.net.lobby;
    if (l && l.phase === 'lobby' && isHost(this.net.seat, l.host)) send(this.net);
  }

  private cycleMode(): void {
    const l = this.net.lobby;
    if (l) this.hostSend((n) => n.send('preset', { preset: nextPreset(l) }));
  }

  private cycleStocks(): void {
    const l = this.net.lobby;
    if (l) this.hostSend((n) => n.send('rules', { rules: { stocks: nextStocks(l.rules.stocks) } }));
  }

  private cycleTime(): void {
    const l = this.net.lobby;
    if (l) this.hostSend((n) => n.send('rules', { rules: { timeLimitTicks: nextTime(l.rules.timeLimitTicks) } }));
  }

  private cycleStage(): void {
    const l = this.net.lobby;
    if (l) this.hostSend((n) => n.send('rules', { rules: { stageId: nextStageChoice(l.rules.stageId) } }));
  }

  private cycleDifficulty(): void {
    const l = this.net.lobby;
    if (l) this.hostSend((n) => n.send('botDifficulty', { difficulty: nextDifficulty(l.botDifficulty) }));
  }

  private cycleCoop(): void {
    const l = this.net.lobby;
    if (l) this.hostSend((n) => n.send('coop', { difficulty: nextCoop(l.coop) }));
  }

  private begin(): void {
    const l = this.net.lobby;
    if (l && canBegin(l, this.net.seat)) this.net.send('begin');
  }

  private leave(): void {
    this.net.leave();
    this.scene.start('title');
  }

  update(): void {
    for (const local of [0, 1] as const) {
      const cur = this.devices.read(local);
      const pressed = pressedBits(this.prev[local]!, cur);
      this.prev[local] = cur;
      const joined = local === 0 || !!this.me(1);
      if (!joined) {
        // P2's attack on this machine adds their seat (with the fighter under their cursor)
        if (pressed & Button.Attack) this.toggleLocal();
        continue;
      }
      let c = this.cursor[local]!;
      if (pressed & Button.Left) c = moveCursor(c, 'left');
      if (pressed & Button.Right) c = moveCursor(c, 'right');
      if (pressed & Button.Up) c = moveCursor(c, 'up');
      if (pressed & Button.Down) c = moveCursor(c, 'down');
      this.cursor[local] = c;
      if (pressed & Button.Attack) this.pick(local);
      if (local === 1 && pressed & Button.Jump) this.toggleReady(1);
      if (local === 1 && pressed & Button.Defend) this.cycleTeam(1);
    }
    this.drawCursor();
  }

  private drawCursor(): void {
    const g = this.cursorGfx.clear();
    const colors = [0xff5a5a, 0x5aa8ff];
    for (const local of [0, 1]) {
      if (local === 1 && !this.me(1)) continue;
      const inset = local * 5;
      const { x, y } = this.tile(this.cursor[local]!);
      g.lineStyle(3, colors[local]!, 1).strokeRect(x + inset, y + inset, TILE_W - 2 * inset, TILE_H - 2 * inset);
      const mine = this.me(local);
      const picked = mine ? rosterIndex(mine.defId) : -1;
      if (picked >= 0) {
        const p = this.tile(picked);
        g.fillStyle(colors[local]!, 0.18).fillRect(p.x + inset, p.y + inset, TILE_W - 2 * inset, TILE_H - 2 * inset);
      }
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
      const localIdx = this.net.seats.indexOf(s.seat);
      const mineRow = s.seat === this.net.seat || localIdx >= 0;
      const rowY = GRID_Y + 24 + i * ROW_H - ROW_H / 2;
      if (mineRow) g.fillStyle(0xffffff, 0.08).fillRect(LIST_X - 6, rowY, 340, ROW_H - 2);
      if (l?.rules.mode === 'teams') g.fillStyle(teamColor(s.team), 1).fillRect(LIST_X - 14, rowY + 2, 5, ROW_H - 6);
      const def = ROSTER[Math.max(0, rosterIndex(s.defId))]!;
      const tag = s.bot ? ' [bot]' : s.seat === l?.host ? ' [host]' : '';
      const state = s.bot || s.ready ? 'READY' : 'not ready';
      const link = s.connected ? '' : '  (disconnected)';
      const team = l?.rules.mode === 'teams' ? ` | ${teamName(s.team).toLowerCase()}` : '';
      const you = !mineRow ? '' : this.net.seats.length > 1 ? ` (you, P${localIdx + 1})` : ' (you)';
      row.setText(`${s.name}${you}${tag}\n${def.name}${team} | ${state}${link}`).setFontSize(12).setLineSpacing(0)
        .setColor(s.bot || s.ready ? '#9aff9a' : '#ffffff');
    });
    const me = this.me();
    const host = !!l && isHost(this.net.seat, l.host);
    this.readyBtn.setText(me?.ready ? 'Unready (R)' : 'Ready (R)');
    const p2 = this.me(1);
    this.localBtn.setText(p2 ? 'Remove P2 here (P)' : 'Add P2 here (P)')
      .setVisible(l?.phase === 'lobby' && (!!p2 || (l?.seats.length ?? MAX_SEATS) < MAX_SEATS));
    this.botBtn.setVisible(host);
    this.beginBtn.setVisible(host).setAlpha(l && canBegin(l, this.net.seat) ? 1 : 0.35);
    this.teamBtn.setVisible(l?.rules.mode === 'teams');
    for (const b of this.ruleBtns) b.setVisible(host);
    this.rulesText.setVisible(!host).setText(l ? rulesSummary(l) : '');
    if (l) {
      const r = l.rules;
      this.ruleBtns[0]!.setText(`Mode: ${modeLabel(l)} (1)`);
      this.ruleBtns[1]!.setText(`Stocks: ${r.stocks} (2)`);
      this.ruleBtns[2]!.setText(`Time: ${r.timeLimitTicks === 0 ? 'off' : formatClock(r.timeLimitTicks)} (3)`);
      this.ruleBtns[3]!.setText(`${r.stageId === RANDOM_STAGE ? 'Random stage' : stageName(r.stageId)} (5)`);
      this.ruleBtns[4]!.setText(`Bots: ${l.botDifficulty} (4)`);
      this.ruleBtns[6]!.setText(`${coopLabel(l.coop)} (6)`);
      // the arena rules do not apply to a co-op campaign
      for (const i of [0, 1, 2, 3]) this.ruleBtns[i]!.setAlpha(l.coop === null ? 1 : 0.35);
    }
    const blocker = l ? beginBlocker(l.seats, l.rules.mode, l.coop) : null;
    this.infoText.setText(host ? (blocker ?? 'Ready to begin.') : 'Waiting for the host to begin.');
  }
}
