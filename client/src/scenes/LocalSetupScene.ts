import Phaser from 'phaser';
import { Button } from '@bf/shared';
import { AUDIO } from '../audio/audio';
import { DIFFICULTY_LABEL } from '../campaignData';
import { Devices } from '../input/devices';
import { changeSetup, LOCAL_SETUP, setupRows, setupSummary, teamsInUse, tileName, type LocalTeams, type SetupRow } from '../localSetup';
import { pressedBits } from '../select';
import { onKeyDown } from '../ui';

const TOP = 122;
const ROW_H = 28;
const MAX_ROWS = 13; // 5 options, 7 bots, next
const TEAM_LABEL: Record<LocalTeams, string> = { ffa: 'Free for all', coop: 'Players vs bots', two: '2 teams', three: '3 teams', four: '4 teams' };

declare global {
  interface Window { __bfSetup?: { setup: typeof LOCAL_SETUP } }
}

/** First step of a local match: players, bots, teams and lives. Then character select, stage select and the match. */
export class LocalSetupScene extends Phaser.Scene {
  private devices!: Devices;
  private prev: [number, number] = [0, 0];
  private row = 0;
  private texts: Phaser.GameObjects.Text[] = [];
  private summary!: Phaser.GameObjects.Text;

  constructor() {
    super('localSetup');
  }

  create(): void {
    AUDIO.attach(this);
    AUDIO.music('menu');
    this.row = 0;
    this.prev = [~0, ~0]; // ignore buttons still held from the last screen
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.devices.destroy(); delete window.__bfSetup; });
    if (import.meta.env.DEV || new URLSearchParams(location.search).get('test') === '1') window.__bfSetup = { setup: LOCAL_SETUP };
    this.add.text(480, 40, 'LOCAL MATCH', { fontSize: '40px', color: '#ffffff', stroke: '#000000', strokeThickness: 7 }).setOrigin(0.5);
    this.summary = this.add.text(480, 82, '', { fontSize: '16px', color: '#c8c8e0' }).setOrigin(0.5);
    this.texts = Array.from({ length: MAX_ROWS }, (_, i) =>
      this.add.text(320, TOP + i * ROW_H, '', { fontSize: '20px', color: '#ffffff' }).setOrigin(0, 0.5).setInteractive({ useHandCursor: true })
        .on('pointerover', () => { this.row = i; this.draw(); })
        .on('pointerdown', () => { this.row = i; this.activate(); }));
    this.add.text(480, 526, 'Up/Down: choose   Left/Right or click: change   Enter or attack: next   Esc or jump: back', { fontSize: '13px', color: '#9a9ab8' }).setOrigin(0.5, 1);
    onKeyDown(this, (e) => {
      if (e.repeat) return;
      if (e.code === 'Escape') this.back();
      else if (e.code === 'Enter' || e.code === 'Space') this.next();
    });
    this.draw();
  }

  /** Either player steers, by keyboard or gamepad. */
  update(): void {
    for (const p of [0, 1] as const) {
      const cur = this.devices.read(p);
      const pressed = pressedBits(this.prev[p], cur);
      this.prev[p] = cur;
      const n = setupRows(LOCAL_SETUP).length;
      if (pressed & Button.Up) this.move((this.row + n - 1) % n);
      if (pressed & Button.Down) this.move((this.row + 1) % n);
      if (pressed & Button.Left) this.change(-1);
      if (pressed & Button.Right) this.change(1);
      if (pressed & Button.Attack) { this.next(); return; }
      if (pressed & Button.Jump) { this.back(); return; }
    }
  }

  private move(row: number): void {
    this.row = row;
    AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  private change(dir: 1 | -1): void {
    const row = setupRows(LOCAL_SETUP)[this.row]!;
    if (row === 'next') return;
    changeSetup(LOCAL_SETUP, row, dir);
    this.row = setupRows(LOCAL_SETUP).indexOf(row); // rows above may have come or gone
    AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  private activate(): void {
    if (setupRows(LOCAL_SETUP)[this.row] === 'next') this.next();
    else this.change(1);
  }

  private next(): void {
    AUDIO.play({ key: 'ui_select' });
    this.scene.start('select');
  }

  private back(): void {
    AUDIO.play({ key: 'ui_back' });
    this.scene.start('title');
  }

  private label(r: SetupRow): string {
    const s = LOCAL_SETUP;
    if (r === 'next') return 'CHOOSE FIGHTERS';
    const [name, value] = r === 'players' ? ['Players', s.players]
      : r === 'bots' ? ['Bots', s.bots]
      : r === 'level' ? ['Bot level', DIFFICULTY_LABEL[s.level]]
      : r === 'teams' ? ['Teams', TEAM_LABEL[teamsInUse(s)]]
      : r === 'lives' ? ['Lives', s.lives]
      : [`  Bot ${Number(r.slice(3)) + 1}`, tileName(s.botPicks[Number(r.slice(3))]!)];
    return `${String(name).padEnd(11)}< ${value} >`;
  }

  private draw(): void {
    const rows = setupRows(LOCAL_SETUP);
    this.texts.forEach((t, i) => {
      const r = rows[i];
      t.setVisible(r !== undefined);
      if (r) t.setText((i === this.row ? '> ' : '  ') + this.label(r)).setColor(i === this.row ? '#ffe08a' : '#ffffff');
    });
    this.summary.setText(setupSummary(LOCAL_SETUP));
  }
}
