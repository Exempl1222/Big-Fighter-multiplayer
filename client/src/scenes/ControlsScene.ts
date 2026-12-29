import Phaser from 'phaser';
import { AUDIO } from '../audio/audio';
import { ACTIONS, DEFAULT_BINDINGS, RESERVED_CODES, getBindings, keyLabel, rebind, setBindings, type Action } from '../input/bindings';
import { menuBackdrop } from '../render/menuBackdrop';
import { onPadKeys } from '../input/padKeys';
import { onKeyDown, textButton } from '../ui';

const LABELS: Record<Action, string> = {
  up: 'Up', down: 'Down', left: 'Left', right: 'Right', attack: 'Attack', jump: 'Jump', defend: 'Defend',
};
const COL_X = [480, 720] as const;
const LABEL_X = 250;
const ROW_Y = 120;
const ROW_H = 40;
/** Rows below the actions. */
const EXTRA = ['Reset to defaults', 'Back'] as const;
const ROWS = ACTIONS.length + EXTRA.length;

/**
 * Keyboard bindings for P1 and P2. Arrows / Enter pick a slot, the next key pressed becomes its binding (Esc cancels).
 * A key already used elsewhere swaps into the slot's old key, so nothing is bound twice. Saved to localStorage at once.
 */
export class ControlsScene extends Phaser.Scene {
  private row = 0;
  private col: 0 | 1 = 0;
  private waiting = false;
  private cells: Phaser.GameObjects.Text[][] = [];
  private extras: Phaser.GameObjects.Text[] = [];
  private hint!: Phaser.GameObjects.Text;
  private from = 'title';

  constructor() {
    super('controls');
  }

  init(data: { from?: string }): void {
    this.from = data?.from ?? 'title';
  }

  create(): void {
    AUDIO.attach(this);
    this.row = 0; this.col = 0; this.waiting = false;
    menuBackdrop(this, 'watchtower-road', 0.7, [{ id: 'wren', x: 125, y: 440, facing: 1, scale: 1.9 }, { id: 'rook', x: 880, y: 440, facing: -1, scale: 1.7 }]);
    this.add.text(480, 16, 'CONTROLS', { fontSize: '40px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 }).setOrigin(0.5, 0);
    this.add.text(COL_X[0], ROW_Y - 36, 'PLAYER 1', { fontSize: '18px', color: '#ff8a8a' }).setOrigin(0.5);
    this.add.text(COL_X[1], ROW_Y - 36, 'PLAYER 2', { fontSize: '18px', color: '#8ac4ff' }).setOrigin(0.5);
    this.cells = ACTIONS.map((a, r) => {
      this.add.text(LABEL_X, ROW_Y + r * ROW_H, LABELS[a], { fontSize: '20px', color: '#b8b8d0' }).setOrigin(0, 0.5);
      return [0, 1].map((c) =>
        textButton(this, COL_X[c as 0 | 1], ROW_Y + r * ROW_H, '', () => { this.row = r; this.col = c as 0 | 1; this.startWait(); }, 20).setFixedSize(150, 0).setAlign('center'));
    });
    const extraY = ROW_Y + ACTIONS.length * ROW_H + 14;
    this.extras = [
      textButton(this, 380, extraY, EXTRA[0], () => { this.row = ACTIONS.length; this.activate(); }, 18),
      textButton(this, 600, extraY, EXTRA[1], () => { this.row = ACTIONS.length + 1; this.activate(); }, 18),
    ];
    this.add.text(480, 470, 'Gamepads: pad 1 is P1, pad 2 is P2. D-pad / left stick move, X attack, A jump, B defend, Start menu.\nIn menus: A choose, B back.', { fontSize: '13px', color: '#c8c8e0', align: 'center' }).setOrigin(0.5);
    this.hint = this.add.text(480, 515, '', { fontSize: '14px', color: '#ffe08a' }).setOrigin(0.5, 1);
    onKeyDown(this, (e) => this.onKey(e));
    onPadKeys(this, (e) => { if (!this.waiting || e.code === 'Escape') this.onKey(e); }); // a slot takes a keyboard key, so a gamepad can only cancel
    this.draw();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.waiting) {
      e.preventDefault();
      this.waiting = false;
      if (e.code === 'Escape') { AUDIO.play({ key: 'ui_back' }); this.draw(); return; }
      if (RESERVED_CODES.has(e.code)) { this.draw('That key is reserved'); return; }
      setBindings(rebind(getBindings(), this.col, ACTIONS[this.row]!, e.code));
      AUDIO.play({ key: 'ui_select' });
      this.draw();
      return;
    }
    const before = `${this.row},${this.col}`;
    if (e.code === 'Escape') { this.back(); return; }
    if (e.code === 'ArrowUp') this.row = (this.row + ROWS - 1) % ROWS;
    else if (e.code === 'ArrowDown') this.row = (this.row + 1) % ROWS;
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      if (this.row < ACTIONS.length) this.col = this.col === 0 ? 1 : 0;
      else this.row = this.row === ACTIONS.length ? ACTIONS.length + 1 : ACTIONS.length;
    } else if (e.code === 'Enter' || e.code === 'Space') { this.activate(); return; }
    if (`${this.row},${this.col}` !== before) AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  private activate(): void {
    if (this.row < ACTIONS.length) { this.startWait(); return; }
    if (this.row === ACTIONS.length) {
      setBindings([{ ...DEFAULT_BINDINGS[0] }, { ...DEFAULT_BINDINGS[1] }]);
      AUDIO.play({ key: 'ui_select' });
      this.draw('Defaults restored');
      return;
    }
    this.back();
  }

  private startWait(): void {
    this.waiting = true;
    AUDIO.play({ key: 'ui_select' });
    this.draw();
  }

  private back(): void {
    AUDIO.play({ key: 'ui_back' });
    this.scene.start(this.from);
  }

  private draw(message?: string): void {
    const b = getBindings();
    ACTIONS.forEach((a, r) => {
      for (const c of [0, 1] as const) {
        const on = this.row === r && this.col === c;
        const t = this.cells[r]![c]!;
        t.setText(on && this.waiting ? 'press a key' : keyLabel(b[c][a]));
        t.setColor(on ? '#ffe08a' : '#ffffff').setBackgroundColor(on ? (this.waiting ? '#6a4a2a' : '#4a4a6a') : '#34344a');
      }
    });
    this.extras.forEach((t, i) => t.setColor(this.row === ACTIONS.length + i ? '#ffe08a' : '#ffffff'));
    this.hint.setText(message ?? (this.waiting
      ? `Press the new key for P${this.col + 1} ${LABELS[ACTIONS[this.row]!]} (Esc cancels)`
      : 'Arrows choose, Enter rebinds, Esc goes back. A key already in use swaps places.'));
  }
}
