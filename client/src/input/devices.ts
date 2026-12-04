import { Button, type InputFrame } from '@bf/shared';
import { KeyLatch, padToFrame, P1_KEYS, P2_KEYS } from './mapping';

/** Tracks held KeyboardEvent.codes and gamepads. Taps between ticks are latched; held keys are cleared when the window loses focus. */
export class Devices {
  private readonly keys = new KeyLatch();
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    this.keys.keyDown(e.code, e.repeat);
    if (e.code.startsWith('Arrow') || e.code === 'Slash' || e.code === 'Space') e.preventDefault();
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.keyUp(e.code);
  };
  private readonly clear = (): void => this.keys.clear();
  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.keys.clear();
  };

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Forget held keys and latched presses (a menu's keys must not leak into the match). */
  reset(): void {
    this.keys.clear();
  }

  isDown(code: string): boolean {
    return this.keys.isDown(code);
  }

  /** Current input for player 0 or 1: keyboard OR'd with the matching gamepad. */
  read(player: 0 | 1): InputFrame {
    return this.keys.read(player === 0 ? P1_KEYS : P2_KEYS) | this.pad(player);
  }

  private pad(index: number): InputFrame {
    const pad = navigator.getGamepads?.()[index];
    if (!pad) return 0;
    const b = (i: number): boolean => pad.buttons[i]?.pressed === true;
    return padToFrame({
      left: b(14), right: b(15), up: b(12), down: b(13),
      a: b(0), b: b(1), x: b(2),
      stickX: pad.axes[0] ?? 0, stickY: pad.axes[1] ?? 0,
    }) & (Button.Up | Button.Down | Button.Left | Button.Right | Button.Attack | Button.Jump | Button.Defend);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clear);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }
}
