import Phaser from 'phaser';
import { Button } from '@bf/shared';
import { Devices } from '../input/devices';
import { getBindings, keyLabel, moveKeys } from '../input/bindings';
import { addPortrait } from '../render/portrait';
import { menuBackdrop } from '../render/menuBackdrop';
import { AUDIO } from '../audio/audio';
import { bootSetup, LOCAL_SETUP, setupSummary } from '../localSetup';
import { ARCHETYPES, BOSSES, ROSTER } from '../roster';
import {
  applyInput, BOSS_TILE0, GRID_COLS, colOf, isBossTile, newSelect, bootPicks, pressedBits, RANDOM_TILE, selectionComplete, tileDef,
  type SelectState,
} from '../select';

const TILE_W = 140;
const GAP = 10;
const TILE_H = 150;
const ROW_Y = [52, 212, 372];
const GRID_X = (960 - (GRID_COLS * TILE_W + (GRID_COLS - 1) * GAP)) / 2;
const START_DELAY_MS = 500;
const P_COLORS = [0xff5a5a, 0x5aa8ff];
const MOVE_BITS = Button.Left | Button.Right | Button.Up | Button.Down;

declare global {
  interface Window { __bfSelect?: { state: SelectState } }
}

function tileRect(i: number): { x: number; y: number; w: number; h: number } {
  if (i >= RANDOM_TILE) return { x: GRID_X + colOf(i) * (TILE_W + GAP), y: ROW_Y[2]!, w: TILE_W, h: 64 };
  return { x: GRID_X + (i % GRID_COLS) * (TILE_W + GAP), y: ROW_Y[Math.floor(i / GRID_COLS)]!, w: TILE_W, h: TILE_H };
}

/** Character select for the local players (the bots' fighters come from the setup screen), then stage select. With
 *  ?test=1&p1=<id>&p2=<id> (both valid) it skips straight to the match (stage from ?stage=<id>, default Training Yard; bots
 *  from bootSetup's params); otherwise it shows the grid. */
export class SelectScene extends Phaser.Scene {
  private devices!: Devices;
  private state = newSelect();
  private prev: [number, number] = [0, 0];
  private cursors!: Phaser.GameObjects.Graphics;
  private info: Phaser.GameObjects.Text[] = [];
  private startIn = 0;
  /** the local players choosing here: [0] or [0, 1] */
  private seats: readonly (0 | 1)[] = [0, 1];

  private fromMatch = false;

  constructor() {
    super('select');
  }

  init(data: { fromMatch?: boolean }): void {
    this.fromMatch = data?.fromMatch === true;
  }

  create(): void {
    const testMode = new URLSearchParams(location.search).get('test') === '1';
    if (testMode && !this.fromMatch) Object.assign(LOCAL_SETUP, bootSetup(location.search));
    const picks = testMode ? bootPicks(location.search, this.fromMatch) : null;
    if (picks) {
      this.scene.start('versus', { picks, stageId: new URLSearchParams(location.search).get('stage') ?? undefined });
      return;
    }
    AUDIO.attach(this);
    AUDIO.music('menu');
    if (!this.fromMatch) AUDIO.play({ key: 'vo_choose' });
    this.seats = LOCAL_SETUP.players === 1 ? [0] : [0, 1];
    this.state = newSelect();
    this.prev = [~0, ~0]; // ignore buttons still held from the setup screen
    this.startIn = 0;
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.devices.destroy());
    this.input.keyboard?.on('keydown-ESC', () => { AUDIO.play({ key: 'ui_back' }); this.scene.start('localSetup'); });
    if (import.meta.env.DEV || testMode) {
      window.__bfSelect = { state: this.state };
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { delete window.__bfSelect; });
    }

    menuBackdrop(this, 'training-yard', 0.65);
    this.add.text(480, 14, 'CHOOSE YOUR FIGHTER', { fontSize: '26px', color: '#ffffff' }).setOrigin(0.5, 0);
    const g = this.add.graphics();
    // portraits start below the thickest cursor border (P2's, locked), so it never cuts across a head
    ROSTER.forEach((def, i) => {
      const r = tileRect(i);
      g.fillStyle(0x34344a, 1).fillRect(r.x, r.y, r.w, r.h);
      addPortrait(this, def.id, r.x, r.y + 10, r.w, 102);
      this.add.text(r.x + r.w / 2, r.y + 114, def.name.toUpperCase(), { fontSize: '16px', color: '#ffffff' }).setOrigin(0.5, 0);
      this.add.text(r.x + r.w / 2, r.y + 132, ARCHETYPES[i]!, { fontSize: '12px', color: '#b8b8d0' }).setOrigin(0.5, 0);
    });
    // bosses (testing): a head shot and the name on a dark red tile beside Random
    BOSSES.forEach((def, k) => {
      const r = tileRect(BOSS_TILE0 + k);
      g.fillStyle(0x4a2230, 1).fillRect(r.x, r.y, r.w, r.h);
      addPortrait(this, def.id, r.x + 2, r.y + 9, 54, 55, def.id === 'malcor' ? 13 : 0); // his raised mace, outside the crop, stands above his crown
      this.add.text(r.x + 58, r.y + 14, def.name.toUpperCase(), { fontSize: '15px', color: '#ffffff' });
      this.add.text(r.x + 58, r.y + 36, 'BOSS', { fontSize: '12px', color: '#ff9a9a' });
    });
    const rr = tileRect(RANDOM_TILE);
    g.fillStyle(0x34344a, 1).fillRect(rr.x, rr.y, rr.w, rr.h);
    this.add.text(rr.x + rr.w / 2, rr.y + rr.h / 2, '?', { fontSize: '44px', color: '#ffffff' }).setOrigin(0.5);
    this.cursors = this.add.graphics().setDepth(10);
    this.info = [0, 1].map((p) =>
      this.add.text(p === 0 ? 20 : 940, 456, '', { fontSize: '16px', color: '#ffffff', align: p === 0 ? 'left' : 'right' }).setOrigin(p === 0 ? 0 : 1, 0),
    );
    if (LOCAL_SETUP.bots > 0) this.add.text(480, 496, setupSummary(LOCAL_SETUP), { fontSize: '13px', color: '#c8c8e0' }).setOrigin(0.5, 1);
    const maps = getBindings();
    const hint = (m: (typeof maps)[number]) => `${moveKeys(m)} + ${keyLabel(m.attack)} lock / ${keyLabel(m.jump)} back`;
    this.add.text(480, 520, `${this.seats.map((p) => `P${p + 1}: ${hint(maps[p])}`).join('     ')}     Esc: match setup     M: mute`, { fontSize: '12px', color: '#c8c8e0' }).setOrigin(0.5, 1);
  }

  override update(_t: number, dt: number): void {
    if (!this.devices) return;
    for (const p of this.seats) {
      const cur = this.devices.readMenu(p);
      let pressed = pressedBits(this.prev[p], cur);
      this.prev[p] = cur;
      // keep only the buttons select cares about (directions, lock, unlock); other bits are ignored
      pressed &= MOVE_BITS | Button.Attack | Button.Jump;
      const [cur0, lock0] = [this.state.cursor[p], this.state.locked[p]];
      applyInput(this.state, p, pressed, Math.random);
      if (this.state.locked[p] !== lock0) AUDIO.play({ key: this.state.locked[p] !== null ? 'ui_select' : 'ui_back' });
      else if (this.state.cursor[p] !== cur0) AUDIO.play({ key: 'ui_move' });
    }
    if (selectionComplete(this.state, LOCAL_SETUP.players)) {
      this.startIn += dt;
      if (this.startIn >= START_DELAY_MS) {
        this.scene.start('stage', { picks: this.seats.map((p) => this.state.locked[p]!) });
        return;
      }
    } else {
      this.startIn = 0;
    }
    this.draw();
  }

  private draw(): void {
    const g = this.cursors.clear();
    for (const p of this.seats) {
      const r = tileRect(this.state.cursor[p]);
      const inset = p * 5;
      const locked = this.state.locked[p] !== null;
      g.lineStyle(locked ? 5 : 3, P_COLORS[p]!, 1).strokeRect(r.x + inset, r.y + inset, r.w - 2 * inset, r.h - 2 * inset);
      if (locked) g.fillStyle(P_COLORS[p]!, 0.18).fillRect(r.x + inset, r.y + inset, r.w - 2 * inset, r.h - 2 * inset);
      const lock = this.state.locked[p];
      const idx = lock ?? this.state.cursor[p];
      const label = idx === RANDOM_TILE ? 'RANDOM' : `${tileDef(idx)!.name.toUpperCase()} - ${isBossTile(idx) ? 'Boss (testing)' : ARCHETYPES[idx]}`;
      this.info[p]!.setText(`P${p + 1}${lock !== null ? ' LOCKED' : ''}\n${label}`).setColor(p === 0 ? '#ff8a8a' : '#8ac4ff');
    }
  }
}
