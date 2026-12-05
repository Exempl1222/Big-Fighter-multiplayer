import type Phaser from 'phaser';
import { ITEM_SPECS, itemHealth, type Item, type ItemKind } from '@bf/shared';

/**
 * Items drawn in code (self-made, like the stage backdrops): one Graphics per item, centred on (0, 0) so the caller can
 * position and spin it. Sizes are in world px and a little larger than the sim's hit boxes, for readability.
 */
const OUTLINE = 0x1d1410;

/** Filled and outlined polygon from flat [x0, y0, x1, y1, ...]. */
function poly(g: Phaser.GameObjects.Graphics, pts: readonly number[], fill: number, line: number, width: number): void {
  const path = () => {
    g.beginPath().moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
    g.closePath();
  };
  g.fillStyle(fill, 1); path(); g.fillPath();
  g.lineStyle(width, line, 1); path(); g.strokePath();
}

/** Wear shown on an item: 0 none, 1 cracked (half its durability used), 2 badly cracked (three quarters). */
export function crackLevel(c: Item): 0 | 1 | 2 {
  const h = itemHealth(c);
  return h <= 0.25 ? 2 : h <= 0.5 ? 1 : 0;
}

const CRACK_COLOR = 0x1a1208;

/**
 * Dark zigzag cracks centred on (cx, cy), `r` px long each way; level 2 adds a second crack and a red warning glint.
 * `vertical`: the crack runs along y (held weapons are drawn along the arm).
 */
export function drawCracks(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number, level: 0 | 1 | 2, vertical = false): void {
  if (level === 0) return;
  const line = (pts: number[][]) => {
    g.beginPath().moveTo(cx + pts[0]![0]!, cy + pts[0]![1]!);
    for (const [x, y] of pts.slice(1)) g.lineTo(cx + x!, cy + y!);
    g.strokePath();
  };
  const p = (a: number, b: number) => (vertical ? [b * r, a * r] : [a * r, b * r]);
  g.lineStyle(1.6, CRACK_COLOR, 0.9);
  line([p(-0.8, -0.3), p(-0.3, 0.15), p(0.1, -0.2), p(0.5, 0.25), p(0.8, 0)]);
  if (level === 2) {
    line([p(-0.4, 0.5), p(0, 0.05), p(0.3, 0.55)]);
    g.lineStyle(1, 0xff5040, 0.8);
    line([p(-0.3, 0.15), p(0.1, -0.2)]);
  }
}

export function drawItem(g: Phaser.GameObjects.Graphics, kind: ItemKind, crack: 0 | 1 | 2 = 0): void {
  g.clear();
  switch (kind) {
    case 'crate': {
      const s = 24;
      g.fillStyle(0x8b5a2b, 1).fillRect(-s / 2, -s / 2, s, s);
      g.lineStyle(2, 0x4a2e12, 1).strokeRect(-s / 2, -s / 2, s, s);
      g.lineStyle(2, 0x5e3a18, 1).lineBetween(-s / 2, -s / 2, s / 2, s / 2).lineBetween(-s / 2, s / 2, s / 2, -s / 2);
      break;
    }
    case 'barrel':
      g.fillStyle(0x7a4a22, 1).fillRoundedRect(-14, -17, 28, 34, 8);
      g.lineStyle(2, OUTLINE, 1).strokeRoundedRect(-14, -17, 28, 34, 8);
      g.fillStyle(0x4a4a50, 1).fillRect(-14, -10, 28, 3).fillRect(-14, 7, 28, 3);
      g.fillStyle(0xffffff, 0.15).fillRect(-9, -15, 4, 30);
      break;
    case 'rock':
      poly(g, [-9, 4, -7, -5, 0, -9, 8, -5, 10, 3, 4, 8, -5, 8], 0x8a8a86, 0x3c3c3a, 2);
      g.fillStyle(0xffffff, 0.25).fillCircle(-3, -4, 2.5);
      break;
    case 'ball':
      g.fillStyle(0xffffff, 1).fillCircle(0, 0, 10);
      poly(g, [0, -4, 4, -1, 2.5, 4, -2.5, 4, -4, -1], 0x111111, 0x111111, 1);
      g.fillStyle(0x111111, 1).fillCircle(0, -9.5, 2.2).fillCircle(8.5, -3, 2.2).fillCircle(5.5, 8, 2.2).fillCircle(-5.5, 8, 2.2).fillCircle(-8.5, -3, 2.2);
      g.lineStyle(1.5, 0x111111, 1).strokeCircle(0, 0, 10);
      break;
    case 'shuriken':
      poly(g, [0, -10, 2.5, -2.5, 10, 0, 2.5, 2.5, 0, 10, -2.5, 2.5, -10, 0, -2.5, -2.5], 0xb9c2cc, 0x404850, 1);
      g.fillStyle(0x303030, 1).fillCircle(0, 0, 2);
      break;
    case 'net':
      g.fillStyle(0xc8b28a, 0.35).fillRoundedRect(-12, -11, 24, 22, 5);
      g.lineStyle(1.5, 0x8a7048, 1);
      for (let i = -8; i <= 8; i += 4) { g.lineBetween(i, -11, i, 11); g.lineBetween(-12, i, 12, i); }
      g.lineStyle(2, 0x5a4428, 1).strokeRoundedRect(-12, -11, 24, 22, 5);
      break;
    case 'sword':
      g.fillStyle(0xe9eef2, 1).fillRect(-14, -2.5, 26, 5);
      g.lineStyle(1, 0x7a8590, 1).strokeRect(-14, -2.5, 26, 5);
      g.fillStyle(0x3a2a18, 1).fillRect(12, -6, 3, 12);
      g.fillStyle(0x6b4a2a, 1).fillRect(15, -2, 8, 4);
      break;
    case 'spear':
      g.fillStyle(0x8a6a3e, 1).fillRect(-22, -1.5, 36, 3);
      g.fillStyle(0xdfe6ec, 1).fillTriangle(14, -5, 14, 5, 26, 0);
      g.lineStyle(1, 0x6a7580, 1).strokeTriangle(14, -5, 14, 5, 26, 0);
      break;
    case 'boomerang':
      g.lineStyle(7, 0x3a2410, 1).beginPath().moveTo(-11, -9).lineTo(0, 4).lineTo(11, -9).strokePath();
      g.lineStyle(5, 0xc98a3a, 1).beginPath().moveTo(-11, -9).lineTo(0, 4).lineTo(11, -9).strokePath();
      break;
    case 'potion':
      // red round flask with a cork: health
      g.fillStyle(0xd8263a, 1).fillCircle(0, 3, 8);
      g.fillStyle(0xd8263a, 1).fillRect(-3, -8, 6, 6);
      g.lineStyle(1.5, OUTLINE, 1).strokeCircle(0, 3, 8).strokeRect(-3, -8, 6, 6);
      g.fillStyle(0xa8743a, 1).fillRect(-3, -12, 6, 4);
      g.fillStyle(0xffffff, 0.55).fillCircle(-3, 0, 2.5);
      break;
    case 'beer':
      // a frothy mug: MP
      g.fillStyle(0xe0a020, 1).fillRect(-7, -6, 13, 16);
      g.fillStyle(0xfff6e0, 1).fillCircle(-5, -7, 3.5).fillCircle(0, -8, 4).fillCircle(5, -7, 3.5);
      g.lineStyle(1.5, OUTLINE, 1).strokeRect(-7, -6, 13, 16);
      g.lineStyle(2.5, OUTLINE, 1).strokeCircle(9, 2, 4);
      g.fillStyle(0xffffff, 0.35).fillRect(-5, -3, 2, 11);
      break;
    case 'milk':
      // white bottle with a blue cap and label: HP and MP
      g.fillStyle(0xf8f8f4, 1).fillRoundedRect(-6, -6, 12, 17, 3);
      g.fillStyle(0xf8f8f4, 1).fillRect(-3, -11, 6, 6);
      g.lineStyle(1.5, OUTLINE, 1).strokeRoundedRect(-6, -6, 12, 17, 3);
      g.fillStyle(0x3b82f6, 1).fillRect(-3.5, -13, 7, 3).fillRect(-6, 1, 12, 4);
      break;
    case 'scroll':
      g.fillStyle(0xf0dfb0, 1).fillRect(-10, -5, 20, 10);
      g.fillStyle(0xd8c08a, 1).fillCircle(-10, 0, 5).fillCircle(10, 0, 5);
      g.lineStyle(1.5, 0x6a5228, 1).strokeRect(-10, -5, 20, 10).strokeCircle(-10, 0, 5).strokeCircle(10, 0, 5);
      g.fillStyle(0xc0282a, 1).fillRect(-1.5, -5, 3, 10);
      break;
  }
  drawCracks(g, 0, 0, ITEM_SPECS[kind].size * 0.4, crack);
}

/** Half the drawn height, so the caller can sit the item on its floor point. */
export const itemHalfHeight = (kind: ItemKind): number =>
  ({ crate: 12, barrel: 17, rock: 9, ball: 10, shuriken: 10, net: 11, sword: 6, spear: 5, boomerang: 9, potion: 12, beer: 11, milk: 13, scroll: 6 })[kind];

/** Thrown items that spin in flight (degrees per tick of flight). */
export const ITEM_SPIN: Partial<Record<ItemKind, number>> = { shuriken: 40, boomerang: 30, rock: 12, ball: 15, crate: 6, barrel: 5 };
