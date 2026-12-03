import { Button, type CharacterDef, type InputFrame } from '@bf/shared';
import { ROSTER, rosterIndex } from './roster';

export const GRID_COLS = 5;
export const GRID_ROWS = 2;
/** Tile index of the "?" random tile; it sits alone on a third row below the 5x2 grid. */
export const RANDOM_TILE = GRID_COLS * GRID_ROWS;
export const TILE_COUNT = RANDOM_TILE + 1;
const ROWS = GRID_ROWS + 1;

export type Dir = 'left' | 'right' | 'up' | 'down';

const rowOf = (i: number): number => (i === RANDOM_TILE ? GRID_ROWS : Math.floor(i / GRID_COLS));
const colOf = (i: number): number => (i === RANDOM_TILE ? Math.floor(GRID_COLS / 2) : i % GRID_COLS);

/** Cursor move with wraparound. Horizontal moves wrap inside a grid row; vertical moves cycle through the grid rows and the random row. */
export function moveCursor(i: number, dir: Dir): number {
  if (dir === 'left' || dir === 'right') {
    if (i === RANDOM_TILE) return i;
    const r = rowOf(i);
    const c = (colOf(i) + (dir === 'right' ? 1 : GRID_COLS - 1)) % GRID_COLS;
    return r * GRID_COLS + c;
  }
  const r = (rowOf(i) + (dir === 'down' ? 1 : ROWS - 1)) % ROWS;
  return r === GRID_ROWS ? RANDOM_TILE : r * GRID_COLS + colOf(i);
}

/** Bits set in `cur` that were not set in `prev` (edge detection for held keys). */
export function pressedBits(prev: InputFrame, cur: InputFrame): InputFrame {
  return cur & ~prev;
}

export interface SelectState {
  cursor: [number, number];
  /** Roster index each player has locked in (random picks are already resolved), or null. */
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

export function selectionComplete(s: SelectState): boolean {
  return s.locked[0] !== null && s.locked[1] !== null;
}

/** `p1`/`p2` fighter ids from a URL query string; null unless both name roster fighters. */
export function parsePicks(search: string): [number, number] | null {
  const q = new URLSearchParams(search);
  const a = rosterIndex(q.get('p1'));
  const b = rosterIndex(q.get('p2'));
  return a < 0 || b < 0 ? null : [a, b];
}

/** Character defs for a match. On a mirror match P2 gets a copy with tint and accent swapped; the shared def is never mutated. */
export function resolveDefs(picks: readonly [number, number]): [CharacterDef, CharacterDef] {
  const a = ROSTER[picks[0]]!;
  const b = ROSTER[picks[1]]!;
  if (picks[0] !== picks[1]) return [a, b];
  return [a, { ...b, theme: { ...b.theme, tint: b.theme.accent, accent: b.theme.tint } }];
}

/** Picks that let the select screen be skipped: only on first boot (not when returning from a match) and only with valid p1/p2. */
export function bootPicks(search: string, fromMatch: boolean): [number, number] | null {
  return fromMatch ? null : parsePicks(search);
}
