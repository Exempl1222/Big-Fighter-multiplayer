import Phaser from 'phaser';
import { Button } from '@bf/shared';
import { AUDIO } from '../audio/audio';
import { Devices } from '../input/devices';
import {
  changeSetup, commonKind, LOCAL_SETUP, rowCells, seatOfRow, setupProblem, setupRows, setupSummary, setupTeams, teamsInUse, tileName,
  type BotKind, type LocalTeams, type SetupCell, type SetupRow,
} from '../localSetup';
import { pressedBits } from '../select';
import { cssColor, teamColor, teamName } from '../teams';
import { menuBackdrop } from '../render/menuBackdrop';
import { onKeyDown } from '../ui';

const TOP = 116;
const ROW_H = 26;
const MAX_ROWS = 15; // 6 options, 8 fighters, next
/** x of the row name and of each cell; a cell sits in the same column on every fighter row */
const NAME_X = 230;
const CELL_X: Record<SetupCell, number> = { value: 370, fighter: 370, kind: 510, team: 690 };
const CELLS: readonly SetupCell[] = ['value', 'fighter', 'kind', 'team'];
const TEAM_LABEL: Record<LocalTeams, string> = { ffa: 'Free for all', coop: 'Players vs bots', two: '2 teams', three: '3 teams', four: '4 teams', custom: 'Custom' };
const KIND_LABEL: Record<BotKind, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard', stand: 'Dummy: stands', block: 'Dummy: blocks' };
const ON = '#ffe08a';

declare global {
  interface Window { __bfSetup?: { setup: typeof LOCAL_SETUP } }
}

/** First step of a local match: options on top, then a row per fighter (who, how it plays, team). Then character select, stage select and the match. */
export class LocalSetupScene extends Phaser.Scene {
  private devices!: Devices;
  private prev: [number, number] = [0, 0];
  private row = 0;
  /** the cell being changed on fighter rows; kept while moving up and down, so a whole column is quick to set */
  private cell: SetupCell = 'fighter';
  private names: Phaser.GameObjects.Text[] = [];
  private cells: Record<SetupCell, Phaser.GameObjects.Text>[] = [];
  private summary!: Phaser.GameObjects.Text;

  constructor() {
    super('localSetup');
  }

  create(): void {
    AUDIO.attach(this);
    AUDIO.music('menu');
    this.row = 0;
    this.cell = 'fighter';
    this.prev = [~0, ~0]; // ignore buttons still held from the last screen
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.devices.destroy(); delete window.__bfSetup; });
    if (import.meta.env.DEV || new URLSearchParams(location.search).get('test') === '1') window.__bfSetup = { setup: LOCAL_SETUP };
    menuBackdrop(this, 'training-yard', 0.65, [{ id: 'kael', x: 115, y: 470, facing: 1, scale: 1.9 }, { id: 'echo', x: 865, y: 470, facing: -1, scale: 1.9 }]);
    this.add.text(480, 36, 'LOCAL MATCH', { fontSize: '40px', color: '#ffffff', stroke: '#000000', strokeThickness: 7 }).setOrigin(0.5);
    this.summary = this.add.text(480, 78, '', { fontSize: '15px', color: '#c8c8e0' }).setOrigin(0.5);
    const text = (x: number, i: number, onClick: () => void) =>
      this.add.text(x, TOP + i * ROW_H, '', { fontSize: '18px', color: '#ffffff' }).setOrigin(0, 0.5).setInteractive({ useHandCursor: true }).on('pointerdown', onClick);
    this.names = Array.from({ length: MAX_ROWS }, (_, i) => text(NAME_X, i, () => { this.row = i; if (this.rowAt() === 'next') this.next(); else this.draw(); }));
    this.cells = Array.from({ length: MAX_ROWS }, (_, i) =>
      Object.fromEntries(CELLS.map((c) => [c, text(CELL_X[c], i, () => { this.row = i; if (c !== 'value') this.cell = c; this.change(1); })])) as Record<SetupCell, Phaser.GameObjects.Text>);
    this.add.text(480, 530, 'Up/Down: row   Left/Right: change   Tab or defend: next column   Enter or attack: next   Esc or jump: back   (or click)\nGamepad: D-pad, Y: next column, A: next, B: back', { fontSize: '12px', color: '#c8c8e0', align: 'center' }).setOrigin(0.5, 1);
    onKeyDown(this, (e) => {
      if (e.code === 'Tab') e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Escape') this.back();
      else if (e.code === 'Enter' || e.code === 'Space') this.next();
      else if (e.code === 'Tab') this.nextCell();
    });
    this.draw();
  }

  /** Either player steers, by keyboard or gamepad. */
  override update(): void {
    for (const p of [0, 1] as const) {
      const cur = this.devices.readMenu(p);
      const pressed = pressedBits(this.prev[p], cur);
      this.prev[p] = cur;
      const n = setupRows(LOCAL_SETUP).length;
      if (pressed & Button.Up) this.move((this.row + n - 1) % n);
      if (pressed & Button.Down) this.move((this.row + 1) % n);
      if (pressed & Button.Left) this.change(-1);
      if (pressed & Button.Right) this.change(1);
      if (pressed & Button.Defend) this.nextCell();
      if (pressed & Button.Attack && this.next()) return;
      if (pressed & Button.Jump) { this.back(); return; }
    }
  }

  private rowAt(): SetupRow {
    return setupRows(LOCAL_SETUP)[this.row]!;
  }

  /** The cell Left / Right changes on `row`: the chosen column, or the first one the row has. */
  private activeCell(row: SetupRow): SetupCell | undefined {
    const cells = rowCells(LOCAL_SETUP, row);
    return cells.includes(this.cell) ? this.cell : cells[0];
  }

  private move(row: number): void {
    this.row = row;
    AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  private nextCell(): void {
    const cells = rowCells(LOCAL_SETUP, this.rowAt());
    if (cells.length < 2) return;
    this.cell = cells[(cells.indexOf(this.activeCell(this.rowAt())!) + 1) % cells.length]!;
    this.move(this.row);
  }

  private change(dir: 1 | -1): void {
    const row = this.rowAt(), cell = this.activeCell(row);
    if (!cell) return;
    changeSetup(LOCAL_SETUP, row, dir, cell);
    this.move(setupRows(LOCAL_SETUP).indexOf(row)); // rows above may have come or gone
  }

  /** Returns whether it left the screen. */
  private next(): boolean {
    if (setupProblem(LOCAL_SETUP)) { AUDIO.play({ key: 'ui_back' }); return false; } // the summary line says why
    AUDIO.play({ key: 'ui_select' });
    this.scene.start('select');
    return true;
  }

  private back(): void {
    AUDIO.play({ key: 'ui_back' });
    this.scene.start('title');
  }

  private rowName(r: SetupRow): string {
    if (r === 'p1' || r === 'p2') return `Player ${r[1]}`;
    const names: Partial<Record<SetupRow, string>> = {
      players: 'Players', bots: 'Bots', level: 'All bots', teams: 'Teams', practice: 'Practice', lives: 'Lives', next: 'CHOOSE FIGHTERS',
    };
    return names[r] ?? `Bot ${Number(r.slice(3)) + 1}`;
  }

  private cellText(r: SetupRow, c: SetupCell): string {
    const s = LOCAL_SETUP;
    if (c === 'team') return teamName(setupTeams(s)[seatOfRow(s, r)]!).toLowerCase();
    if (c === 'fighter') return tileName(s.botPicks[Number(r.slice(3))]!);
    if (c === 'kind') return KIND_LABEL[s.botKinds[Number(r.slice(3))]!];
    if (r === 'level') { const k = commonKind(s); return k ? KIND_LABEL[k] : 'Mixed'; }
    if (r === 'teams') return TEAM_LABEL[teamsInUse(s)];
    if (r === 'practice') return s.practice ? 'On: no KOs, health and MP refill' : 'Off';
    return String(r === 'players' ? s.players : r === 'bots' ? s.bots : s.lives);
  }

  private draw(): void {
    const rows = setupRows(LOCAL_SETUP), teams = setupTeams(LOCAL_SETUP);
    this.names.forEach((t, i) => {
      const r = rows[i], here = i === this.row;
      t.setVisible(r !== undefined);
      if (r) t.setText((here ? '> ' : '  ') + this.rowName(r)).setColor(here ? ON : '#ffffff');
      const has = r ? rowCells(LOCAL_SETUP, r) : [];
      for (const c of CELLS) {
        const ct = this.cells[i]![c].setVisible(has.includes(c));
        if (!r || !has.includes(c)) continue;
        const active = here && this.activeCell(r) === c;
        ct.setText(active ? `< ${this.cellText(r, c)} >` : `  ${this.cellText(r, c)}`)
          .setColor(c === 'team' ? cssColor(teamColor(teams[seatOfRow(LOCAL_SETUP, r)]!)) : active ? ON : '#ffffff');
      }
    });
    const problem = setupProblem(LOCAL_SETUP);
    this.summary.setText(problem ?? setupSummary(LOCAL_SETUP)).setColor(problem ? '#ff9a9a' : '#c8c8e0');
  }
}
