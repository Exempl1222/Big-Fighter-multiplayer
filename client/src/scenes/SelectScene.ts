import Phaser from 'phaser';
import { Button } from '@bf/shared';
import { Devices } from '../input/devices';
import { getBindings, keyLabel } from '../input/bindings';
import { RigView } from '../render/RigView';
import { skinFor } from '../render/skins';
import { viewExtras } from '../render/aura';
import { AUDIO } from '../audio/audio';
import { ARCHETYPES, BOSSES, RIG, ROSTER } from '../roster';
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

/** Character select, then stage select. With ?test=1&p1=<id>&p2=<id> (both valid) it skips straight to the match (stage from
 *  ?stage=<id>, default Training Yard); otherwise it shows the grid. */
export class SelectScene extends Phaser.Scene {
  private devices!: Devices;
  private state = newSelect();
  private prev: [number, number] = [0, 0];
  private cursors!: Phaser.GameObjects.Graphics;
  private info: Phaser.GameObjects.Text[] = [];
  private tileDraws: (() => void)[] = [];
  private startIn = 0;

  private fromMatch = false;

  constructor() {
    super('select');
  }

  init(data: { fromMatch?: boolean }): void {
    this.fromMatch = data?.fromMatch === true;
  }

  create(): void {
    this.tileDraws = [];
    const testMode = new URLSearchParams(location.search).get('test') === '1';
    const picks = testMode ? bootPicks(location.search, this.fromMatch) : null;
    if (picks) {
      this.scene.start('versus', { picks, stageId: new URLSearchParams(location.search).get('stage') ?? undefined });
      return;
    }
    AUDIO.attach(this);
    AUDIO.music('menu');
    if (!this.fromMatch) AUDIO.play({ key: 'vo_choose' });
    this.state = newSelect();
    this.prev = [0, 0];
    this.startIn = 0;
    this.devices = new Devices();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.devices.destroy());
    this.input.keyboard?.on('keydown-ESC', () => { AUDIO.play({ key: 'ui_back' }); this.scene.start('title'); });
    if (import.meta.env.DEV || testMode) {
      window.__bfSelect = { state: this.state };
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { delete window.__bfSelect; });
    }

    this.add.text(480, 14, 'CHOOSE YOUR FIGHTER', { fontSize: '26px', color: '#ffffff' }).setOrigin(0.5, 0);
    const g = this.add.graphics();
    ROSTER.forEach((def, i) => {
      const r = tileRect(i);
      g.fillStyle(0x34344a, 1).fillRect(r.x, r.y, r.w, r.h);
      const view = new RigView(this, RIG, def.theme.tint, def.rigScale, 0, def.weapon, skinFor(def.id), null, viewExtras(def.theme.element));
      const drawTile = () => view.draw(RIG.poses['idle']!, 1, r.x + r.w / 2, r.y + 112, 1);
      drawTile();
      this.tileDraws.push(drawTile); // redrawn each frame so auras and gear animate
      this.add.text(r.x + r.w / 2, r.y + 114, def.name.toUpperCase(), { fontSize: '16px', color: '#ffffff' }).setOrigin(0.5, 0);
      this.add.text(r.x + r.w / 2, r.y + 132, ARCHETYPES[i]!, { fontSize: '12px', color: '#b8b8d0' }).setOrigin(0.5, 0);
    });
    // bosses (testing): a small figure and the name on a dark red tile beside Random
    BOSSES.forEach((def, k) => {
      const r = tileRect(BOSS_TILE0 + k);
      g.fillStyle(0x4a2230, 1).fillRect(r.x, r.y, r.w, r.h);
      const view = new RigView(this, RIG, def.theme.tint, def.rigScale * 0.5, 0, def.weapon, skinFor(def.id), null, viewExtras(def.theme.element));
      const drawTile = () => view.draw(RIG.poses['idle']!, 1, r.x + 30, r.y + r.h - 4, 1);
      drawTile();
      this.tileDraws.push(drawTile);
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
    const [b1, b2] = getBindings();
    const hint = (m: typeof b1) => `${keyLabel(m.up)}${keyLabel(m.left)}${keyLabel(m.down)}${keyLabel(m.right)} + ${keyLabel(m.attack)} lock / ${keyLabel(m.jump)} back`;
    this.add.text(480, 520, `P1: ${hint(b1)}     P2: ${hint(b2)}     Esc: title     M: mute`, { fontSize: '12px', color: '#9a9ab8' }).setOrigin(0.5, 1);
  }

  update(_t: number, dt: number): void {
    if (!this.devices) return;
    for (const d of this.tileDraws) d();
    for (const p of [0, 1] as const) {
      const cur = this.devices.read(p);
      let pressed = pressedBits(this.prev[p], cur);
      this.prev[p] = cur;
      // keep only the buttons select cares about (directions, lock, unlock); other bits are ignored
      pressed &= MOVE_BITS | Button.Attack | Button.Jump;
      const [cur0, lock0] = [this.state.cursor[p], this.state.locked[p]];
      applyInput(this.state, p, pressed, Math.random);
      if (this.state.locked[p] !== lock0) AUDIO.play({ key: this.state.locked[p] !== null ? 'ui_select' : 'ui_back' });
      else if (this.state.cursor[p] !== cur0) AUDIO.play({ key: 'ui_move' });
    }
    if (selectionComplete(this.state)) {
      this.startIn += dt;
      if (this.startIn >= START_DELAY_MS) {
        this.scene.start('stage', { picks: [this.state.locked[0]!, this.state.locked[1]!] });
        return;
      }
    } else {
      this.startIn = 0;
    }
    this.draw();
  }

  private draw(): void {
    const g = this.cursors.clear();
    for (const p of [0, 1] as const) {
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
