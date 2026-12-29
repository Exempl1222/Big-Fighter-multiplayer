import type Phaser from 'phaser';
import { boutSides, isBeaten, type BoutId, type Bracket } from '@bf/shared';
import { addPortrait } from './portrait';

const BOX_W = 172, BOX_H = 58, PIC = 50;

/** How the bracket shows one entrant: its fighters' ids, a line of text per fighter (or one for both), and whether to light it up as a player's. */
export interface EntrantLook { defIds: string[]; label: string; player: boolean }

/** Top left of the box for slot `i` of round `r`: half the bracket on each side, the finalists in the middle, the champion above them. */
function box(t: Bracket, r: number, i: number): { x: number; y: number } {
  const n = t.rounds[r]!.length, first = t.rounds[0]!.length;
  if (n === 1) return { x: 480 - BOX_W / 2, y: 76 };
  if (n === 2) return { x: 480 - BOX_W / 2, y: i === 0 ? 170 : 238 };
  const half = n / 2, right = i >= half, k = i % half, step = (first === 8 ? 80 : 160) * 2 ** r;
  const x = (first === 8 ? 14 : 60) + r * (BOX_W + 14);
  return { x: right ? 960 - BOX_W - x : x, y: 105 + step / 2 + k * step - BOX_H / 2 + (first === 8 ? 0 : 20) };
}

/** Draws the bracket with the bout `next` marked; returns what it made, to destroy before the next drawing. */
export function drawBracketBoxes(scene: Phaser.Scene, t: Bracket, next: BoutId | null, look: (entrant: number) => EntrantLook): Phaser.GameObjects.GameObject[] {
  const before = new Set(scene.children.list);
  const g = scene.add.graphics();
  const up: number[] = next ? boutSides(t, next) : [];
  t.rounds.forEach((slots, r) => slots.forEach((id, i) => {
    const { x, y } = box(t, r, i), e = id === null ? null : look(id);
    const live = e !== null && next?.round === r && up.includes(id!), out = e !== null && isBeaten(t, id!);
    g.fillStyle(e?.player ? 0x4a4a7a : 0x24243a, out ? 0.55 : 0.92).fillRect(x, y, BOX_W, BOX_H);
    g.lineStyle(live || slots.length === 1 ? 3 : 1, live || slots.length === 1 ? 0xffe08a : 0x6a6a8a, 1).strokeRect(x, y, BOX_W, BOX_H);
    if (!e) { scene.add.text(x + BOX_W / 2, y + BOX_H / 2, slots.length === 1 ? 'CHAMPION' : '?', { fontSize: '16px', color: '#8a8aa8' }).setOrigin(0.5); return; }
    e.defIds.forEach((d, k) => addPortrait(scene, d, x + 4 + k * PIC, y + 4, PIC, PIC).setAlpha(out ? 0.35 : 1));
    scene.add.text(x + 10 + e.defIds.length * PIC, y + BOX_H / 2, e.label, { fontSize: e.defIds.length > 1 ? '11px' : '14px', color: out ? '#8a8aa8' : '#ffffff' }).setOrigin(0, 0.5);
  }));
  return scene.children.list.filter((o) => !before.has(o));
}
