// Draws each element's swoosh shape (render/elementFx.ts) over an active hitbox. Screen space, one Graphics per frame.
import type Phaser from 'phaser';
import { fxHash } from '../fx';
import { ELEMENT_FX, type Swoosh } from './elementFx';

type G = Phaser.GameObjects.Graphics;
type Project = (x: number, y: number, z: number) => [number, number];

/** Screen rectangle of the hitbox plus the caster's feet. `time` (s) drives flicker and spin. */
interface Box { l: number; r: number; top: number; bot: number; cx: number; cy: number; w: number; h: number; gy: number; feetX: number; dir: 1 | -1;
  /** launcher: shapes with a slant rake upward */ up: boolean }

export function drawSwoosh(g: G, s: Swoosh, project: Project, time: number): void {
  const [l, top] = project(s.x0, s.y1, s.z);
  const [r, bot] = project(s.x1, s.y0, s.z);
  const [feetX, gy] = project(s.fx, 0, s.z);
  const b: Box = { l, r, top, bot, cx: (l + r) / 2, cy: (top + bot) / 2, w: r - l, h: bot - top, gy, feetX, dir: s.facing, up: s.launch === true };
  const [c1, c2] = s.colors;
  const a = s.alpha * (0.55 + 0.45 * (1 - s.progress * 0.5));
  if (s.zRange !== undefined) {
    // area attack: a glowing footprint on the floor covering its full reach (width and depth), growing as it lands
    const [, zTop] = project(s.x0, 0, s.z - s.zRange);
    const [, zBot] = project(s.x0, 0, s.z + s.zRange);
    const grow = Math.min(1, 0.75 + s.progress);
    const fw = b.w * grow, fh = (zBot - zTop) * grow, fcx = b.cx, fcy = (zTop + zBot) / 2;
    g.fillStyle(c1, a * 0.22).fillEllipse(fcx, fcy, fw, fh);
    g.lineStyle(3, c1, a * 0.85).strokeEllipse(fcx, fcy, fw, fh);
    g.lineStyle(1.5, c2, a * 0.7).strokeEllipse(fcx, fcy, fw * 0.8, fh * 0.8);
  }
  if (s.zRange !== undefined && GROUND_SHAPES.has(s.shape)) {
    // ground areas (earth spikes, fire tongues) erupt across the whole footprint: a back, middle and front row
    for (const k of [-0.6, 0, 0.6]) {
      const dy = project(s.x0, 0, s.z + k * s.zRange)[1] - gy;
      const row: Box = { ...b, top: b.top + dy, bot: b.bot + dy, cy: b.cy + dy, gy: b.gy + dy };
      SHAPES[s.shape](g, row, c1, c2, k < 0 ? a * 0.7 : a, s.progress, time + k);
    }
    return;
  }
  // one-circle shapes size to the box's short side, so a wide box (Steam Vent) would show a small circle in its middle:
  // tile them across the width instead, so the effect covers the whole hitbox
  const tiles = ROUND_SHAPES.has(s.shape) ? roundTiles(b.w, b.h) : 1;
  for (let i = 0; i < tiles; i++) {
    const tw = b.w / tiles, l0 = b.l + i * tw;
    SHAPES[s.shape](g, tiles === 1 ? b : { ...b, l: l0, r: l0 + tw, w: tw, cx: l0 + tw / 2 }, c1, c2, a, s.progress, time + i * 0.37);
  }
  if (s.shape === 'gear' && s.zRange !== undefined) steamJets(g, b, a, s.progress, time); // clockwork area: Steam Vent
  if (s.launch) risingStreaks(g, b, c1, c2, a, s.progress);
}

/** Frames (sim ticks) a landed Inferno Dive's splash plays for. */
export const DIVE_SPLASH_TICKS = 16;

/**
 * Pyra's Inferno Dive landing: a scorch mark, three shockwave rings sweeping out to the edge of the hitbox's floor
 * footprint, and fire plumes shooting up around its rim. `age` is 0..1 since the landing. Cosmetic (drawn code, no sprite yet).
 */
export function drawDiveSplash(g: G, s: Swoosh, project: Project, age: number): void {
  if (s.zRange === undefined) return;
  const [l, gy0] = project(s.x0, 0, s.z - s.zRange);
  const [r, gy1] = project(s.x1, 0, s.z + s.zRange);
  const cx = (l + r) / 2, cy = (gy0 + gy1) / 2, rx = (r - l) / 2, ry = (gy1 - gy0) / 2;
  const fade = 1 - age;
  g.fillStyle(0x2a1208, 0.3 * fade).fillEllipse(cx, cy, rx * 1.7, ry * 1.7);
  for (let k = 0; k < 3; k++) {
    const t = Math.min(1, age * 1.6 - k * 0.18);
    if (t <= 0) continue;
    const a = (1 - t) * 0.9;
    g.lineStyle(5 - k, k === 1 ? 0xc8ffd4 : 0x2ecc71, a).strokeEllipse(cx, cy, rx * 2 * t, ry * 2 * t);
  }
  const n = 12, rise = Math.sin(Math.min(1, age * 1.4) * Math.PI) * (1 - age * 0.4);
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2;
    const x = cx + Math.cos(ang) * rx * 0.85, y = cy + Math.sin(ang) * ry * 0.85;
    const hh = (46 + 30 * fxHash(i * 3 + 1)) * rise;
    if (hh < 4) continue;
    g.fillStyle(0x2ecc71, 0.85 * fade + 0.1).fillTriangle(x - 10, y, x + 10, y, x, y - hh);
    g.fillStyle(0xc8ffd4, 0.8 * fade).fillTriangle(x - 4, y, x + 5, y, x, y - hh * 0.7);
  }
}

/** White steam columns bursting up across the whole width of a clockwork area attack, as tall as its hitbox and more. */
function steamJets(g: G, b: Box, a: number, t: number, time: number): void {
  const n = Math.max(4, Math.min(10, Math.round(b.w / 45)));
  const rise = Math.min(1, 0.35 + t * 1.3);
  for (let i = 0; i < n; i++) {
    const x = b.l + (i + 0.5) * (b.w / n) + Math.sin(time * 9 + i) * 4;
    const top = b.gy - b.h * 1.25 * rise * (0.75 + 0.25 * fxHash(i * 11 + 2));
    for (let k = 0; k < 4; k++) {
      const y = b.gy + (top - b.gy) * (k / 3), r = 9 + k * 6;
      g.fillStyle(0xf4f1e6, a * (0.55 - k * 0.1)).fillCircle(x, y, r);
    }
  }
}

/** Launchers: streaks shooting up through the hitbox, so the hit reads as throwing the target upward. */
function risingStreaks(g: G, b: Box, c1: number, c2: number, a: number, t: number): void {
  const n = Math.max(3, Math.min(6, Math.round(b.w / 30)));
  for (let i = 0; i < n; i++) {
    const x = b.l + (i + 0.5) * (b.w / n);
    const ph = (t + fxHash(i * 5 + 1) * 0.6) % 1; // each streak at its own point of its climb
    const y1 = b.bot - b.h * (0.35 + ph * 0.9), y0 = y1 + b.h * 0.45;
    g.lineStyle(4, c1, a * 0.55).lineBetween(x, y0, x, y1);
    g.lineStyle(2, c2, a).lineBetween(x, y0 - 4, x, y1);
    g.fillStyle(c2, a).fillTriangle(x - 5, y1 + 6, x + 5, y1 + 6, x, y1 - 4);
  }
}

/** Shapes drawn as one circle sized to the box's short side. */
const ROUND_SHAPES: ReadonlySet<Swoosh['shape']> = new Set(['gear', 'glyph', 'spiral']);

/** How many copies of a round shape fill a box: one per box-height of width, 1..6. */
export function roundTiles(w: number, h: number): number {
  return Math.max(1, Math.min(6, Math.round(w / Math.max(h, 1))));
}

/** Shapes that rise out of the floor, so an area version fills its footprint with several rows. */
const GROUND_SHAPES: ReadonlySet<Swoosh['shape']> = new Set(['spikes', 'flames']);

const SHAPES: Record<Swoosh['shape'], (g: G, b: Box, c1: number, c2: number, a: number, t: number, time: number) => void> = {
  /** wind: three curling arcs spinning around the strike */
  spiral(g, b, c1, c2, a, _t, time) {
    const R = Math.max(16, Math.min(b.w, b.h) / 2 + 8);
    for (let k = 0; k < 3; k++) {
      const start = time * 9 * b.dir + k * 2.1;
      g.lineStyle(4 - k, k === 1 ? c2 : c1, a * (1 - k * 0.2)).beginPath();
      g.arc(b.cx, b.cy, R * (0.55 + 0.25 * k), start, start + 2.3, false).strokePath();
    }
    g.lineStyle(2, c2, a * 0.6).lineBetween(b.cx - b.dir * R * 1.3, b.cy - 6, b.cx - b.dir * R * 0.4, b.cy - 6);
  },
  /** earth: jagged rock spikes punching up from the ground under the strike */
  spikes(g, b, c1, c2, a, t) {
    const n = Math.max(3, Math.min(10, Math.round(b.w / 36)));
    const grow = Math.min(1, 0.3 + t * 1.4);
    for (let i = 0; i < n; i++) {
      const x = b.l + (i + 0.5) * (b.w / n);
      const hh = (38 + 34 * fxHash(i * 7 + 3)) * grow;
      g.fillStyle(c1, a).fillTriangle(x - 13, b.gy, x + 13, b.gy, x + b.dir * 4, b.gy - hh);
      g.fillStyle(c2, a * 0.8).fillTriangle(x - 3, b.gy, x + 6, b.gy, x + b.dir * 4, b.gy - hh);
    }
    if (c1 === ELEMENT_FX.earth!.colors[0]) g.lineStyle(2, 0x5a4422, a * 0.8).lineBetween(b.l - 6, b.gy, b.r + 6, b.gy);
  },
  /** fire: flickering flame tongues leaping out of the strike */
  flames(g, b, c1, c2, a, _t, time) {
    const n = Math.max(4, Math.min(9, Math.round(b.w / 40)));
    for (let i = 0; i < n; i++) {
      const x = b.l + (i + 0.5) * (b.w / n);
      const hh = b.h * (0.55 + 0.3 * Math.sin(time * 24 + i * 1.7));
      g.fillStyle(c1, a * 0.85).fillTriangle(x - 9, b.bot, x + 9, b.bot, x + b.dir * 7, b.bot - hh);
      g.fillStyle(c2, a).fillTriangle(x - 4, b.bot, x + 4, b.bot, x + b.dir * 5, b.bot - hh * 0.6);
    }
  },
  /** water: a rolling wave ribbon with a white crest */
  wave(g, b, c1, c2, a, _t, time) {
    const pts = 14, amp = Math.max(9, b.h * 0.3);
    const yAt = (i: number) => b.cy + Math.sin(i / pts * Math.PI * 3 - time * 14 * b.dir) * amp;
    g.lineStyle(14, c1, a * 0.7).beginPath();
    for (let i = 0; i <= pts; i++) { const x = b.l + (b.w * i) / pts; if (i) g.lineTo(x, yAt(i)); else g.moveTo(x, yAt(i)); }
    g.strokePath();
    g.lineStyle(3, c2, a).beginPath();
    for (let i = 0; i <= pts; i++) { const x = b.l + (b.w * i) / pts; if (i) g.lineTo(x, yAt(i) - 6); else g.moveTo(x, yAt(i) - 6); }
    g.strokePath();
  },
  /** arcane: a turning glyph circle with an inner triangle, and a rune ring at the caster's feet */
  glyph(g, b, c1, c2, a, _t, time) {
    const R = Math.max(14, Math.min(b.w, b.h) / 2);
    g.lineStyle(2, c1, a).strokeCircle(b.cx, b.cy, R);
    g.lineStyle(1, c2, a * 0.8).strokeCircle(b.cx, b.cy, R * 0.75);
    const rot = time * 3;
    const p = [0, 1, 2].map((k) => [b.cx + Math.cos(rot + k * 2.094) * R * 0.75, b.cy + Math.sin(rot + k * 2.094) * R * 0.75] as const);
    g.lineStyle(2, c2, a).strokeTriangle(p[0]![0], p[0]![1], p[1]![0], p[1]![1], p[2]![0], p[2]![1]);
    g.lineStyle(2, c1, a * 0.6).strokeEllipse(b.feetX, b.gy, 70, 16);
  },
  /** shadow: three dark claw streaks with a violet edge */
  claws(g, b, c1, c2, a, t) {
    const reach = Math.min(1, 0.4 + t * 1.2);
    for (let k = 0; k < 3; k++) {
      const y0 = b.top + b.h * (0.15 + k * 0.25);
      const len = Math.max(b.w, 70) * 1.2;
      const xs = (b.dir === 1 ? b.l : b.r) - b.dir * 15, xe = xs + b.dir * len * reach;
      // a slash rakes down and forward; a launcher's claws rake up from the floor (Nightfall Rise)
      const ys = b.up ? b.bot - b.h * (0.1 + k * 0.2) : y0, ye = b.up ? ys - b.h * 0.7 * reach : y0 + b.h * 0.3;
      g.lineStyle(10, c1, a * 0.85).lineBetween(xs, ys, xe, ye);
      g.lineStyle(3, c2, a).lineBetween(xs, ys - 3, xe, ye - 3);
    }
  },
  /** steel: a bright crescent arc sweeping from the caster through the strike */
  crescent(g, b, c1, c2, a, t) {
    const R = Math.max(30, Math.abs((b.dir === 1 ? b.r : b.l) - b.feetX));
    const base = b.dir === 1 ? 0 : Math.PI;
    const sweep = 1.8 * Math.min(1, 0.35 + t);
    const s0 = base - 0.9, s1 = s0 + sweep;
    const [from, to] = b.dir === 1 ? [s0, s1] : [base + 0.9 - sweep, base + 0.9];
    g.lineStyle(14, c1, a * 0.45).beginPath().arc(b.feetX, b.cy, R * 0.9, from, to, false).strokePath();
    g.lineStyle(6, c2, a * 0.7).beginPath().arc(b.feetX, b.cy, R * 0.96, from, to, false).strokePath();
    g.lineStyle(3, 0xffffff, a).beginPath().arc(b.feetX, b.cy, R, from, to, false).strokePath();
  },
  /** charged cut (Iaido): a long, razor-thin flash across the whole cut, brightest at the tip, with a glint at the end */
  cut(g, b, c1, c2, a, t) {
    const y = b.cy, from = b.dir === 1 ? b.l : b.r, to = b.dir === 1 ? b.r : b.l;
    const reach = from + (to - from) * Math.min(1, 0.5 + t);
    g.lineStyle(12, c1, a * 0.3).lineBetween(from, y, reach, y);
    g.lineStyle(5, c2, a * 0.75).lineBetween(from, y, reach, y);
    g.lineStyle(2, 0xffffff, a).lineBetween(from, y - 1, reach, y - 1);
    g.fillStyle(0xffffff, a).fillTriangle(reach, y - 9, reach + b.dir * 14, y, reach, y + 9);
  },
  /** forest: green sound rings rippling out from the caster's feet (Wildsong) */
  rings(g, b, c1, c2, a, _t, time) {
    for (let k = 0; k < 3; k++) {
      const ph = (time * 1.6 + k / 3) % 1;
      const rw = Math.max(b.w, 60) * (0.3 + 0.7 * ph);
      g.lineStyle(3, k % 2 ? c2 : c1, a * (1 - ph)).strokeEllipse(b.feetX, b.gy - 4, rw, rw * 0.3);
    }
    g.lineStyle(2, c1, a * 0.7).strokeEllipse(b.cx, b.cy, b.w * 0.9, b.h * 0.6);
  },
  /** clockwork: a spinning gear outline over the strike */
  gear(g, b, c1, c2, a, _t, time) {
    const R = Math.max(14, Math.min(b.w, b.h) / 2 - 4), rot = time * 6 * b.dir;
    g.lineStyle(3, c1, a).strokeCircle(b.cx, b.cy, R);
    g.lineStyle(2, c2, a * 0.8).strokeCircle(b.cx, b.cy, R * 0.4);
    for (let k = 0; k < 8; k++) {
      const ang = rot + (k * Math.PI) / 4;
      g.lineStyle(5, c1, a).lineBetween(b.cx + Math.cos(ang) * R, b.cy + Math.sin(ang) * R, b.cx + Math.cos(ang) * (R + 7), b.cy + Math.sin(ang) * (R + 7));
    }
  },
  /** glitch: offset pink and cyan blocks that snap to new spots every few frames */
  blocks(g, b, c1, c2, a, _t, time) {
    const seed = Math.floor(time * 20);
    for (let k = 0; k < 5; k++) {
      const x = b.l + fxHash(seed * 13 + k) * b.w, y = b.top + fxHash(seed * 31 + k) * b.h;
      const w = 8 + fxHash(seed * 7 + k) * 22, h = 4 + fxHash(seed * 3 + k) * 8;
      g.fillStyle(c1, a * 0.8).fillRect(x - 3, y, w, h);
      g.fillStyle(c2, a * 0.8).fillRect(x + 3, y + 2, w, h);
    }
  },
};
