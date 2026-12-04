import type { Dir } from './select';

/** Stage select grid width (6 stages + Random = rows of 3, 3, 1). */
export const STAGE_COLS = 3;

/** Cursor move on a `count`-tile grid of STAGE_COLS columns (the last row may be short). Wraps within a row and a column. */
export function moveStageCursor(i: number, dir: Dir, count: number): number {
  const rows = Math.ceil(count / STAGE_COLS);
  const row = Math.floor(i / STAGE_COLS);
  const rowLen = (r: number) => Math.min(STAGE_COLS, count - r * STAGE_COLS);
  if (dir === 'left' || dir === 'right') {
    const len = rowLen(row);
    return row * STAGE_COLS + (((i % STAGE_COLS) + (dir === 'right' ? 1 : len - 1)) % len);
  }
  const r = (row + (dir === 'down' ? 1 : rows - 1)) % rows;
  return r * STAGE_COLS + Math.min(i % STAGE_COLS, rowLen(r) - 1);
}
