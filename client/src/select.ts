import { Button, type CharacterDef, type InputFrame } from '@bf/shared';
import { BOSSES, ROSTER, rosterIndex } from './roster';

export const GRID_COLS = 5;
export const GRID_ROWS = 2;
/** Tile index of the "?" random tile; it sits alone on a third row below the 5x2 grid. */
export const RANDOM_TILE = GRID_COLS * GRID_ROWS;
/** Boss tiles (testing, docs/specs/bosses.md) come after the random tile and share its row: boss 0 left of it, boss 1 right. */
export const BOSS_TILE0 = RANDOM_TILE + 1;
export const TILE_COUNT = BOSS_TILE0 + BOSSES.length;
const ROWS = GRID_ROWS + 1;
/** The bottom row, left to right, with the column each tile sits in. */
const BOTTOM: readonly { tile: number; col: number }[] = [
  ...(BOSSES.length > 0 ? [{ tile: BOSS_TILE0, col: 1 }] : []),
  { tile: RANDOM_TILE, col: 2 },
  ...(BOSSES.length > 1 ? [{ tile: BOSS_TILE0 + 1, col: 3 }] : []),
];

export const isBossTile = (i: number): boolean => i >= BOSS_TILE0 && i < TILE_COUNT;
/** The character on tile `i` (a roster fighter or a boss); undefined for the random tile. */
export const tileDef = (i: number): CharacterDef | undefined => (isBossTile(i) ? BOSSES[i - BOSS_TILE0] : ROSTER[i]);

export type Dir = 'left' | 'right' | 'up' | 'down';

const rowOf = (i: number): number => (i >= RANDOM_TILE ? GRID_ROWS : Math.floor(i / GRID_COLS));
export const colOf = (i: number): number => (i >= RANDOM_TILE ? BOTTOM.find((b) => b.tile === i)!.col : i % GRID_COLS);

/** Cursor move with wraparound. Horizontal moves wrap inside a grid row; vertical moves cycle through the grid rows and the random row. */
export function moveCursor(i: number, dir: Dir): number {
  if (dir === 'left' || dir === 'right') {
    if (i >= RANDOM_TILE) {
      const k = BOTTOM.findIndex((b) => b.tile === i);
      return BOTTOM[(k + (dir === 'right' ? 1 : BOTTOM.length - 1)) % BOTTOM.length]!.tile;
    }
    const r = rowOf(i);
    const c = (colOf(i) + (dir === 'right' ? 1 : GRID_COLS - 1)) % GRID_COLS;
    return r * GRID_COLS + c;
  }
  const r = (rowOf(i) + (dir === 'down' ? 1 : ROWS - 1)) % ROWS;
  return r === GRID_ROWS ? (BOTTOM.find((b) => b.col === colOf(i))?.tile ?? RANDOM_TILE) : r * GRID_COLS + colOf(i);
}

/** Bits set in `cur` that were not set in `prev` (edge detection for held keys). */
export function pressedBits(prev: InputFrame, cur: InputFrame): InputFrame {
  return cur & ~prev;
}

export interface SelectState {
  cursor: [number, number];
  /** Tile each player has locked in (a roster index or a boss tile; random picks are already resolved), or null. */
  locked: [number | null, number | null];
}

export function newSelect(): SelectState {
  return { cursor: [0, 1], locked: [null, null] };
}

/** Apply one player's newly pressed buttons: direction moves, Attack locks, Jump unlocks. `rng` returns [0,1). */
export function applyInput(s: SelectState, p: 0 | 1, pressed: InputFrame, rng: () => number): void {
  if (s.locked[p] === null) {
    if (pressed & Button.Left) s.cursor[p] = moveCursor(s.cursor[p], 'left');
    if (pressed & Button.Right) s.cursor[p] = moveCursor(s.cursor[p], 'right');
    if (pressed & Button.Up) s.cursor[p] = moveCursor(s.cursor[p], 'up');
    if (pressed & Button.Down) s.cursor[p] = moveCursor(s.cursor[p], 'down');
    if (pressed & Button.Attack) {
      const pick = s.cursor[p] === RANDOM_TILE ? Math.min(ROSTER.length - 1, Math.floor(rng() * ROSTER.length)) : s.cursor[p];
      s.locked[p] = pick;
      s.cursor[p] = pick;
    }
  } else if (pressed & Button.Jump) {
    s.locked[p] = null;
  }
}

export function selectionComplete(s: SelectState, players: 1 | 2 = 2): boolean {
  return s.locked[0] !== null && (players === 1 || s.locked[1] !== null);
}

/** The tile of fighter or boss `id`, or -1. */
export function tileIndex(id: string | null): number {
  const r = rosterIndex(id);
  if (r >= 0) return r;
  const b = BOSSES.findIndex((c) => c.id === id);
  return b < 0 ? -1 : BOSS_TILE0 + b;
}

/** `p1`/`p2` fighter ids from a URL query string (roster fighters or bosses); null unless both are known. */
export function parsePicks(search: string): [number, number] | null {
  const q = new URLSearchParams(search);
  const a = tileIndex(q.get('p1'));
  const b = tileIndex(q.get('p2'));
  return a < 0 || b < 0 ? null : [a, b];
}

/** Character defs for a match, one per seat. A seat repeating an earlier pick gets a copy with tint and accent swapped; the shared def is never mutated. */
export function resolveDefs(picks: readonly number[]): CharacterDef[] {
  return picks.map((p, i) => {
    const def = tileDef(p)!;
    return picks.indexOf(p) === i ? def : { ...def, theme: { ...def.theme, tint: def.theme.accent, accent: def.theme.tint } };
  });
}

/** The players' picks that let the select screen be skipped: only on first boot (not when returning from a match) and only
 *  with valid p1/p2 (p1 alone will do when `bots` are given). */
export function bootPicks(search: string, fromMatch: boolean): number[] | null {
  if (fromMatch) return null;
  const q = new URLSearchParams(search);
  if (!q.get('bots') || q.get('p2') !== null) return parsePicks(search);
  const p1 = tileIndex(q.get('p1'));
  return p1 < 0 ? null : [p1];
}
