import Phaser from 'phaser';
import { Button, RANDOM_STAGE } from '@bf/shared';
import { Devices } from '../input/devices';
import { getBindings, keyLabel } from '../input/bindings';
import { menuBackdrop, type MenuFighter } from '../render/menuBackdrop';
import { AUDIO } from '../audio/audio';
import { pressedBits, tileDef } from '../select';
import { STAGE_IDS, homeFighters, stageName } from '../gameData';
import { thumbKey } from '../render/backdrop';
import { moveStageCursor, STAGE_COLS } from '../stageSelect';

const THUMB_W = 192;
const THUMB_H = 108;
const GAP = 24;
const TOP = 60;
const ROW_H = THUMB_H + 46;

declare global {
  interface Window { __bfStage?: { cursor: number } }
}

/** Remembered between visits (the cursor starts on the last stage played). */
let lastChoice: string = STAGE_IDS[0]!;

/** Local versus stage pick after character select: either player moves (directions), Attack confirms, Jump goes back. */
export class StageSelectScene extends Phaser.Scene {
  private devices!: Devices;
  private picks: number[] = [0, 1];
  private cursor = 0;
  private prev: [number, number] = [0, 0];
  private gfx!: Phaser.GameObjects.Graphics;
  private choices: string[] = [];
  /** stage drawn behind the grid */
  private shown = '';
  private clearArt = (): void => {};

  constructor() {
    super('stage');
  }

  init(data: { picks: number[] }): void {
    this.picks = data.picks;
  }

  create(): void {
    AUDIO.attach(this);
    this.choices = [...STAGE_IDS, RANDOM_STAGE];
    this.cursor = Math.max(0, this.choices.indexOf(lastChoice));
    this.prev = [~0, ~0]; // ignore buttons still held from the character select
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.devices.destroy(); delete window.__bfStage; });
    if (import.meta.env.DEV || new URLSearchParams(location.search).get('test') === '1') {
      const scene = this;
      window.__bfStage = { get cursor() { return scene.cursor; } };
    }

    this.shown = '';
    this.clearArt = () => {};
    this.add.text(480, 14, 'CHOOSE THE STAGE', { fontSize: '26px', color: '#ffffff' }).setOrigin(0.5, 0);
    const g = this.add.graphics();
    this.choices.forEach((id, i) => {
      const { x, y } = this.cell(i);
      g.fillStyle(0x34344a, 1).fillRect(x, y, THUMB_W, THUMB_H);
      if (id === RANDOM_STAGE) this.add.text(x + THUMB_W / 2, y + THUMB_H / 2, '?', { fontSize: '48px', color: '#ffffff' }).setOrigin(0.5);
      else if (this.textures.exists(thumbKey(id))) this.add.image(x, y, thumbKey(id)).setOrigin(0).setDisplaySize(THUMB_W, THUMB_H);
      this.add.text(x + THUMB_W / 2, y + THUMB_H + 6, stageName(id).toUpperCase(), { fontSize: '15px', color: '#ffffff' }).setOrigin(0.5, 0);
      const home = homeFighters(id).join(' & ');
      const sub = id === RANDOM_STAGE ? 'surprise me' : home ? `home of ${home}` : '';
      this.add.text(x + THUMB_W / 2, y + THUMB_H + 25, sub, { fontSize: '11px', color: '#b8b8d0' }).setOrigin(0.5, 0);
      this.add.zone(x + THUMB_W / 2, y + THUMB_H / 2, THUMB_W, THUMB_H).setInteractive().on('pointerdown', () => { this.cursor = i; this.confirm(); });
    });
    this.gfx = this.add.graphics().setDepth(10);
    this.input.keyboard?.on('keydown-ESC', () => { AUDIO.play({ key: 'ui_back' }); this.scene.start('select', { fromMatch: true }); });
    const [p1, p2] = getBindings(), either = (k: 'attack' | 'jump') => `${keyLabel(p1[k])} or ${keyLabel(p2[k])}`;
    this.add.text(480, 534, `Either player: move to choose    ${either('attack')}: fight    ${either('jump')}, or Esc: back`, { fontSize: '12px', color: '#c8c8e0' }).setOrigin(0.5, 1);
    this.draw();
  }

  private cell(i: number): { x: number; y: number } {
    const rowCount = Math.ceil(this.choices.length / STAGE_COLS);
    const row = Math.floor(i / STAGE_COLS);
    const inRow = row === rowCount - 1 ? this.choices.length - row * STAGE_COLS : STAGE_COLS;
    const left = (960 - (inRow * THUMB_W + (inRow - 1) * GAP)) / 2;
    return { x: left + (i % STAGE_COLS) * (THUMB_W + GAP), y: TOP + row * ROW_H };
  }

  private confirm(): void {
    lastChoice = this.choices[this.cursor]!;
    AUDIO.play({ key: 'ui_select' });
    this.scene.start('versus', { picks: this.picks, stageId: lastChoice });
  }

  override update(): void {
    for (const p of [0, 1] as const) {
      const cur = this.devices.readMenu(p);
      const pressed = pressedBits(this.prev[p], cur);
      this.prev[p] = cur;
      const before = this.cursor;
      for (const [bit, dir] of [[Button.Left, 'left'], [Button.Right, 'right'], [Button.Up, 'up'], [Button.Down, 'down']] as const) {
        if (pressed & bit) this.cursor = moveStageCursor(this.cursor, dir, this.choices.length);
      }
      if (this.cursor !== before) AUDIO.play({ key: 'ui_move' });
      if (pressed & Button.Attack) { this.confirm(); return; }
      if (pressed & Button.Jump) { AUDIO.play({ key: 'ui_back' }); this.scene.start('select', { fromMatch: true }); return; }
    }
    this.draw();
  }

  private draw(): void {
    const id = this.choices[this.cursor]!;
    if (id !== this.shown) {
      this.shown = id;
      this.clearArt();
      const sides = this.picks.slice(0, 2).flatMap((p, i): MenuFighter[] => { const def = tileDef(p); return def ? [{ id: def.id, x: i === 0 ? 75 : 885, y: 440, facing: i === 0 ? 1 : -1, scale: 1.5 }] : []; });
      this.clearArt = menuBackdrop(this, id === RANDOM_STAGE ? STAGE_IDS[0]! : id, 0.6, sides);
    }
    const { x, y } = this.cell(this.cursor);
    this.gfx.clear().lineStyle(4, 0xffe08a, 1).strokeRect(x - 3, y - 3, THUMB_W + 6, THUMB_H + 6);
  }
}
