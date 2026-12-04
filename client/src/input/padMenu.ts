/** Gamepad menu navigation as press edges. Pure: Devices feeds it one snapshot per pad per poll. */
export type MenuEvent = 'start' | 'up' | 'down' | 'confirm' | 'back';

export interface PadMenuSnapshot {
  start: boolean; up: boolean; down: boolean; a: boolean; b: boolean; stickY: number;
}

export const STICK_PRESS = 0.5;
export const STICK_RELEASE = 0.3;

export class PadMenuLatch {
  private start = false;
  private a = false;
  private b = false;
  private up = false;
  private down = false;
  private stickUp = false;
  private stickDown = false;

  /** Events for presses since the previous call. Held buttons do not repeat; the stick re-arms once back inside STICK_RELEASE. */
  poll(s: PadMenuSnapshot): MenuEvent[] {
    const out: MenuEvent[] = [];
    if (s.start && !this.start) out.push('start');
    if (s.a && !this.a) out.push('confirm');
    if (s.b && !this.b) out.push('back');

    this.stickUp = s.stickY < -STICK_PRESS || (this.stickUp && s.stickY < -STICK_RELEASE);
    this.stickDown = s.stickY > STICK_PRESS || (this.stickDown && s.stickY > STICK_RELEASE);
    const up = s.up || this.stickUp;
    const down = s.down || this.stickDown;
    if (up && !this.up) out.push('up');
    if (down && !this.down) out.push('down');

    this.start = s.start; this.a = s.a; this.b = s.b; this.up = up; this.down = down;
    return out;
  }
}
