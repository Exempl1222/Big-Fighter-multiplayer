import Phaser from 'phaser';
import rigJson from '../../../data/rigs/humanoid.json';
import { RigView } from '../render/RigView';
import { preloadArt, skinFor } from '../render/skins';
import { viewExtras } from '../render/aura';
import { NPCS, RIG, ROSTER } from '../roster';

const CELL_W = 110;
const CELL_H = 120;
const HEAD_W = 80;
const HEAD_H = 28;
const SCALE = 0.7;

declare global {
  interface Window { __sheetReady?: boolean }
}

/** Pose names for the sheet: ?poses=a,b,c filtered to real poses, default all. */
export function sheetPoses(): string[] {
  const all = Object.keys((rigJson as { poses: Record<string, unknown> }).poses);
  const q = new URLSearchParams(location.search).get('poses');
  if (!q) return all;
  const want = q.split(',').map((s) => s.trim()).filter(Boolean);
  return want.filter((n) => all.includes(n));
}

/** Rows: the roster, or the campaign NPCs with ?npcs=1. */
const sheetRows = () => (new URLSearchParams(location.search).has('npcs') ? NPCS : ROSTER);

/** Canvas size needed for the grid. */
export function sheetSize(): { width: number; height: number } {
  return { width: HEAD_W + sheetPoses().length * CELL_W, height: HEAD_H + sheetRows().length * CELL_H };
}

/** Pose contact sheet (?scene=sheet): one row per fighter, one column per pose. */
export class PoseSheetScene extends Phaser.Scene {
  constructor() {
    super('sheet');
  }

  preload(): void {
    preloadArt(this);
  }

  create(): void {
    const poses = sheetPoses();
    const { width, height } = sheetSize();
    this.cameras.main.setBackgroundColor('#6a6a70');
    const g = this.add.graphics();
    g.lineStyle(1, 0x000000, 0.15);
    const txt = { fontSize: '12px', color: '#ffffff', fontFamily: 'monospace' };
    poses.forEach((name, c) => {
      this.add.text(HEAD_W + c * CELL_W + CELL_W / 2, HEAD_H / 2, name, txt).setOrigin(0.5);
      g.lineBetween(HEAD_W + c * CELL_W, 0, HEAD_W + c * CELL_W, height);
    });
    sheetRows().forEach((def, r) => {
      const top = HEAD_H + r * CELL_H;
      this.add.text(6, top + CELL_H / 2, def.name ?? def.id, txt).setOrigin(0, 0.5);
      g.lineBetween(0, top, width, top);
      const feetY = top + CELL_H - 22;
      poses.forEach((name, c) => {
        const x = HEAD_W + c * CELL_W + CELL_W / 2;
        g.lineStyle(1, 0xffffff, 0.2);
        g.lineBetween(x - CELL_W / 2 + 6, feetY, x + CELL_W / 2 - 6, feetY);
        const view = new RigView(this, RIG, def.theme.tint, SCALE, 0, def.weapon, skinFor(def.id), null, viewExtras(def.theme.element));
        view.draw(RIG.poses[name], 1, x, feetY, r * 100 + c);
      });
      g.lineStyle(1, 0x000000, 0.15);
    });
    this.time.delayedCall(300, () => { window.__sheetReady = true; });
  }
}
