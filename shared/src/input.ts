import { COMMAND_WINDOW_TICKS, DOUBLE_TAP_TICKS as DOUBLE_TAP } from './constants';
import type { CommandId } from './schema';

export const Button = { Up: 1, Down: 2, Left: 4, Right: 8, Attack: 16, Jump: 32, Defend: 64 } as const;
export type InputFrame = number;

// Newest frame plus COMMAND_WINDOW_TICKS older ones, plus one more so the oldest has a predecessor for edge detection.
const CAPACITY = COMMAND_WINDOW_TICKS + 2;

export interface InputBufferState { frames: number[]; used: number[] }

/** Per-fighter input history. Call push() once per tick, then query. */
export class InputBuffer {
  private frames: number[] = [];
  /** Press bits already used by a matched command, parallel to frames. */
  private used: number[] = [];

  toJSON(): InputBufferState {
    return { frames: this.frames.slice(), used: this.used.slice() };
  }

  static fromJSON(s: InputBufferState): InputBuffer {
    const b = new InputBuffer();
    b.frames = s.frames.slice();
    b.used = s.used.slice();
    return b;
  }

  push(frame: InputFrame): void {
    this.frames.push(frame);
    this.used.push(0);
    if (this.frames.length > CAPACITY) {
      this.frames.shift();
      this.used.shift();
    }
  }

  /** This tick's frame (0 before any push). */
  last(): InputFrame {
    return this.frames[this.frames.length - 1] ?? 0;
  }

  held(b: number): boolean {
    const f = this.frames[this.frames.length - 1];
    return f !== undefined && (f & b) !== 0;
  }

  /** Down this tick, up last tick. */
  pressed(b: number): boolean {
    return this.pressedAt(this.frames.length - 1, b);
  }

  /** Second press of the same direction within DOUBLE_TAP_TICKS of the first, with a release between. Evaluated on the second press's tick. */
  doubleTapped(dir: typeof Button.Left | typeof Button.Right): boolean {
    const n = this.frames.length - 1;
    if (!this.pressedAt(n, dir)) return false;
    for (let p = n - 1; p >= 0 && n - p <= DOUBLE_TAP; p--) {
      if (this.pressedAt(p, dir) && this.releasedBetween(p, n, dir)) return true;
    }
    return false;
  }

  /**
   * Call on the tick the final Attack/Jump press arrives. Needs Defend press, then a direction press
   * (same tick allowed), then Attack/Jump press, first to last within COMMAND_WINDOW_TICKS. Consumes the presses.
   */
  matchCommand(facing: 1 | -1): CommandId | null {
    const n = this.frames.length - 1;
    if (n < 0) return null;
    let end: 'A' | 'J';
    if (this.pressedAt(n, Button.Attack)) end = 'A';
    else if (this.pressedAt(n, Button.Jump)) end = 'J';
    else return null;
    const endBit = end === 'A' ? Button.Attack : Button.Jump;
    const fwd = facing === 1 ? Button.Right : Button.Left;
    const dirs: [number, '>' | 'v' | '^'][] = [[fwd, '>'], [Button.Down, 'v'], [Button.Up, '^']];

    for (let d = n; d >= 0 && n - d <= COMMAND_WINDOW_TICKS; d--) {
      if (!this.pressedAt(d, Button.Defend)) continue;
      for (let k = n; k >= d; k--) {
        for (const [bit, ch] of dirs) {
          if (!this.pressedAt(k, bit)) continue;
          this.used[d] |= Button.Defend;
          this.used[k] |= bit;
          this.used[n] |= endBit;
          return `D${ch}${end}` as CommandId;
        }
      }
    }
    return null;
  }

  clear(): void {
    this.frames = [];
    this.used = [];
  }

  private pressedAt(i: number, b: number): boolean {
    const f = this.frames[i];
    if (f === undefined || (f & b) === 0 || (this.used[i]! & b) !== 0) return false;
    return i === 0 || ((this.frames[i - 1]! & b) === 0);
  }

  private releasedBetween(p: number, n: number, b: number): boolean {
    for (let i = p + 1; i < n; i++) if ((this.frames[i]! & b) === 0) return true;
    return false;
  }
}
