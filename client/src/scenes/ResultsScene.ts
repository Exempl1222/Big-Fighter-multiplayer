import Phaser from 'phaser';
import { CLASSIC_RULES, type MatchResult } from '@bf/shared';
import { LOCAL_REGISTRY } from '../gameData';
import { RECONNECT_GIVE_UP_MS, type NetClient } from '../net/NetClient';
import { resultText } from '../net/outcome';
import { ordinal, resultRows } from '../results';
import { cssColor, teamColor, teamName } from '../teams';
import { menuBackdrop } from '../render/menuBackdrop';
import { onPadKeys } from '../input/padKeys';
import { onKeyDown, textButton } from '../ui';
import { AUDIO } from '../audio/audio';

const ROW_Y = 150;
const ROW_H = 38;
const COLS = { place: 60, name: 130, fighter: 330, team: 470, kos: 640, falls: 730, damage: 840 } as const;

declare global {
  /** debug: the server's result as this scene received it (netload) */
  interface Window { __bfResults?: MatchResult }
}

/** End of an online match: placings and stats from the server's result; Rematch takes the whole room back to the lobby. */
export class ResultsScene extends Phaser.Scene {
  private net!: NetClient;
  private off: (() => void)[] = [];
  private status!: Phaser.GameObjects.Text;
  private dropTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super('results');
  }

  init(data: { net: NetClient }): void {
    this.net = data.net;
  }

  create(): void {
    const net = this.net;
    const result: MatchResult | undefined = net.results?.result;
    if (!result) { this.scene.start('title', { message: 'Results missing' }); return; }
    AUDIO.attach(this);
    AUDIO.music('menu');
    if (import.meta.env.DEV || new URLSearchParams(location.search).get('debug') === '1') window.__bfResults = result;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const f of this.off) f();
      this.off = [];
      if (this.dropTimer) clearTimeout(this.dropTimer);
      this.dropTimer = null;
    });

    const mode = net.started?.rules?.mode ?? net.lobby?.rules.mode ?? CLASSIC_RULES.mode;
    const defName = (defId: string) => LOCAL_REGISTRY[defId]?.name ?? defId;
    const coop = net.results?.campaign;
    const title = coop
      ? (coop.cleared ? 'CAMPAIGN CLEAR!' : `GAME OVER (stage ${coop.stage + 1} / ${coop.of})`)
      : resultText(result, mode, (team) => {
        const f = result.fighters.find((x) => x.team === team);
        return f && defName(f.defId);
      });
    const best = resultRows(result, [], (id) => id).slice(0, 2); // `fighter` is the id here
    menuBackdrop(this, 'old-market', 0.7, best.map((r, i) => ({ id: r.fighter, x: i === 0 ? 95 : 865, y: 120, facing: i === 0 ? 1 : -1, scale: 1.05 })));
    this.add.text(480, 40, title, { fontSize: '48px', color: '#ffe08a', stroke: '#000000', strokeThickness: 8 }).setOrigin(0.5);
    const secs = Math.round(result.endTick / 30);
    this.add.text(480, 84, `Match time ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, { fontSize: '14px', color: '#c8c8e0' }).setOrigin(0.5);

    const head = { fontSize: '13px', color: '#c8c8e0' };
    this.add.text(COLS.place, ROW_Y - 28, 'PLACE', head);
    this.add.text(COLS.name, ROW_Y - 28, 'PLAYER', head);
    this.add.text(COLS.fighter, ROW_Y - 28, 'FIGHTER', head);
    if (mode === 'teams') this.add.text(COLS.team, ROW_Y - 28, 'TEAM', head);
    this.add.text(COLS.kos, ROW_Y - 28, 'KOs', head);
    this.add.text(COLS.falls, ROW_Y - 28, 'FALLS', head);
    this.add.text(COLS.damage, ROW_Y - 28, 'DAMAGE', head);

    const names = (net.lobby?.seats ?? []).reduce<string[]>((a, s) => { a[s.seat] = s.name; return a; }, []);
    const g = this.add.graphics();
    resultRows(result, names, defName).forEach((r, i) => {
      const y = ROW_Y + i * ROW_H;
      const mine = r.seat === net.seat || net.seats.includes(r.seat);
      g.fillStyle(r.winner ? 0xffe08a : 0xffffff, r.winner ? 0.14 : mine ? 0.08 : 0.03).fillRect(40, y - 4, 880, ROW_H - 6);
      const style = { fontSize: '18px', color: r.winner ? '#ffe08a' : '#ffffff' };
      this.add.text(COLS.place, y, ordinal(r.place), style);
      this.add.text(COLS.name, y, `${r.name}${mine ? ' (you)' : ''}`, style);
      this.add.text(COLS.fighter, y, r.fighter, style);
      if (mode === 'teams') {
        g.fillStyle(teamColor(r.team), 1).fillRect(COLS.team, y + 3, 14, 14);
        this.add.text(COLS.team + 20, y, teamName(r.team).toLowerCase(), { ...style, color: cssColor(teamColor(r.team)) });
      }
      this.add.text(COLS.kos, y, String(r.kos), style);
      this.add.text(COLS.falls, y, String(r.falls), style);
      this.add.text(COLS.damage, y, String(r.damage), style);
    });

    textButton(this, 380, 500, 'Rematch (Enter)', () => this.rematch(), 20);
    textButton(this, 600, 500, 'Leave (Esc)', () => this.leave(), 20);
    this.status = this.add.text(480, 462, '', { fontSize: '14px', color: '#c8c8e0' }).setOrigin(0.5);
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      if (e.code === 'Enter') this.rematch();
      else if (e.code === 'Escape') this.leave();
    };
    onKeyDown(this, onKey);
    onPadKeys(this, onKey);

    // anyone's Rematch returns the room to the lobby; everyone follows
    this.off.push(net.on('lobby', (l) => { if (l.phase === 'lobby' && this.scene.isActive()) this.scene.start('lobby', { net }); }));
    this.off.push(net.onConnection(() => this.onConnection()));
  }

  private rematch(): void {
    this.net.send('rematch');
    this.status.setText('Back to the lobby...');
  }

  private leave(): void {
    this.net.leave();
    this.scene.start('title');
  }

  private onConnection(): void {
    const net = this.net;
    if (!this.scene.isActive()) return;
    if (net.closed) { this.scene.start('title', { message: 'Connection lost' }); return; }
    if (!net.connected) {
      this.status.setText('Reconnecting...');
      if (!this.dropTimer) this.dropTimer = setTimeout(() => { net.leave(); if (this.scene.isActive()) this.scene.start('title', { message: 'Connection lost' }); }, RECONNECT_GIVE_UP_MS);
    } else {
      this.status.setText('');
      if (this.dropTimer) clearTimeout(this.dropTimer);
      this.dropTimer = null;
    }
  }
}
