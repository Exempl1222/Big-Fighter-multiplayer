import Phaser from 'phaser';
import type { PauseMenu } from '../pause';
import type { CharacterDef } from '@bf/shared';
import type { KeyMap } from '../input/mapping';
import { buildGuide } from './guideView';

const DEPTH = 200000; // above the HUD
const ITEM_H = 44;

/** What the Moves item shows: the fighter and key labels of player `i` (0-based). */
export interface GuideSource { def: CharacterDef; keys: KeyMap; label: string }

/** Dimmed screen with the pause menu, drawn by the fixed HUD camera only. Click an item to choose it. */
export class PauseOverlay {
  private readonly objs: Phaser.GameObjects.GameObject[] = [];
  private readonly items: Phaser.GameObjects.Text[];
  private readonly root: Phaser.GameObjects.GameObject[];
  private guideObjs: Phaser.GameObjects.GameObject[] = [];
  private guideKey = '';
  private readonly dim: Phaser.GameObjects.Rectangle;

  constructor(
    private readonly scene: Phaser.Scene, private readonly menu: PauseMenu, title: string, note: string, onClick: (index: number) => void,
    private readonly guideFor: (i: number) => GuideSource | null = () => null,
  ) {
    const dim = scene.add.rectangle(480, 270, 960, 540, 0x000000, 0.6).setScrollFactor(0).setDepth(DEPTH).setInteractive();
    const head = scene.add.text(480, 130, title, { fontSize: '56px', color: '#ffffff', stroke: '#000000', strokeThickness: 8 }).setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH);
    const sub = scene.add.text(480, 180, note, { fontSize: '14px', color: '#9a9ab8' }).setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH);
    const top = 236;
    this.items = menu.items.map((it, i) =>
      scene.add.text(480, top + i * ITEM_H, it.label, { fontSize: '26px', color: '#ffffff', padding: { x: 14, y: 4 } })
        .setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH + 1)
        .setInteractive({ useHandCursor: true })
        .on('pointerover', () => { menu.cursor = i; this.draw(); })
        .on('pointerdown', () => onClick(i)));
    const hint = scene.add.text(480, 470, 'W/S or arrows to move, Enter or J to choose, Esc or Start to resume', { fontSize: '13px', color: '#9a9ab8' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH);
    this.dim = dim;
    this.root = [dim, head, sub, hint, ...this.items];
    this.objs.push(...this.root);
    scene.cameras.main.ignore(this.objs); // the world camera pans and zooms; the HUD camera draws this
    this.draw();
  }

  /** Show or hide to match the menu, and highlight the cursor. */
  draw(): void {
    const showGuide = this.menu.open && this.menu.guide;
    for (const o of this.root) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(this.menu.open && !showGuide);
    this.dim.setVisible(this.menu.open).setFillStyle(0x000000, showGuide ? 0.93 : 0.6); // the guide needs a nearly opaque backdrop
    this.drawGuide(showGuide);
    this.items.forEach((t, i) => {
      const on = i === this.menu.cursor;
      t.setColor(on ? '#ffe08a' : '#ffffff').setBackgroundColor(on ? '#34344a' : 'rgba(0,0,0,0)');
    });
  }

  /** Builds the guide for the current player when it opens or switches, and tears it down when it closes. */
  private drawGuide(show: boolean): void {
    const key = show ? String(this.menu.guideIndex) : '';
    if (key === this.guideKey) return;
    this.guideKey = key;
    for (const o of this.guideObjs) o.destroy();
    this.guideObjs = [];
    const src = show ? this.guideFor(this.menu.guideIndex) : null;
    if (!src) return;
    const objs = buildGuide(this.scene, src.def, src.keys, src.label, DEPTH + 2);
    for (const o of objs) (o as unknown as Phaser.GameObjects.Components.ScrollFactor).setScrollFactor(0);
    this.scene.cameras.main.ignore(objs);
    const hint = this.menu.guideCount > 1 ? 'Left / Right: other player    any other key: back' : 'Any key or Esc: back to the menu';
    const t = this.scene.add.text(480, 515, hint, { fontSize: '13px', color: '#9a9ab8' }).setOrigin(0.5, 1).setScrollFactor(0).setDepth(DEPTH + 2);
    this.scene.cameras.main.ignore(t);
    this.guideObjs = [...objs, t];
  }

  destroy(): void {
    for (const o of this.guideObjs) o.destroy();
    for (const o of this.objs) o.destroy();
  }
}
