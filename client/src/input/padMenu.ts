/** Gamepad menu navigation as press edges. Pure: Devices feeds it one snapshot per pad per poll. */
export type MenuEvent = 'start' | 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back';

export interface PadMenuSnapshot {
  start: boolean; up: boolean; down: boolean; left: boolean; right: boolean; a: boolean; b: boolean; stickX: number; stickY: number;
}

/** One poll of a standard-mapping gamepad. */
export function readPad(pad: Pick<Gamepad, 'buttons' | 'axes'>): PadMenuSnapshot {
  const b = (n: number): boolean => pad.buttons[n]?.pressed === true;
  return { start: b(9), up: b(12), down: b(13), left: b(14), right: b(15), a: b(0), b: b(1), stickX: pad.axes[0] ?? 0, stickY: pad.axes[1] ?? 0 };
}

export const STICK_PRESS = 0.5;
export const STICK_RELEASE = 0.3;

/** One direction pair (up/down or left/right) from a D-pad and a stick axis. */
class AxisLatch {
  private neg = false;
  private pos = false;
  private stickNeg = false;
  private stickPos = false;

  /** -1 / 1 for each direction newly pressed; the stick re-arms once back inside STICK_RELEASE. */
  poll(neg: boolean, pos: boolean, stick: number): (-1 | 1)[] {
    this.stickNeg = stick < -STICK_PRESS || (this.stickNeg && stick < -STICK_RELEASE);
    this.stickPos = stick > STICK_PRESS || (this.stickPos && stick > STICK_RELEASE);
    const n = neg || this.stickNeg, p = pos || this.stickPos, out: (-1 | 1)[] = [];
    if (n && !this.neg) out.push(-1);
    if (p && !this.pos) out.push(1);
    this.neg = n; this.pos = p;
    return out;
  }
}

export class PadMenuLatch {
  private start = false;
  private a = false;
  private b = false;
  private readonly y = new AxisLatch();
  private readonly x = new AxisLatch();

  /** Events for presses since the previous call. Held buttons do not repeat. */
  poll(s: PadMenuSnapshot): MenuEvent[] {
    const out: MenuEvent[] = [];
    if (s.start && !this.start) out.push('start');
    if (s.a && !this.a) out.push('confirm');
    if (s.b && !this.b) out.push('back');
    for (const d of this.y.poll(s.up, s.down, s.stickY)) out.push(d < 0 ? 'up' : 'down');
    for (const d of this.x.poll(s.left, s.right, s.stickX)) out.push(d < 0 ? 'left' : 'right');
    this.start = s.start; this.a = s.a; this.b = s.b;
    return out;
  }
}
