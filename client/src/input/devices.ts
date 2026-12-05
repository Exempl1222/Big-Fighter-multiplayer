import { Button, type InputFrame } from '@bf/shared';
import { KeyLatch, padToFrame } from './mapping';
import { ACTIONS, getBindings } from './bindings';
import { PadMenuLatch, type MenuEvent } from './padMenu';

const PAD_START = 9;

/** A key some player has bound: its browser default (scrolling, quick find) must not fire mid-match. */
const isBound = (code: string): boolean => getBindings().some((m) => ACTIONS.some((a) => m[a] === code));
const PAD_BUTTONS = Button.Up | Button.Down | Button.Left | Button.Right | Button.Attack | Button.Jump | Button.Defend;

/** Tracks held KeyboardEvent.codes and gamepads. Taps between ticks are latched; held keys are cleared when the window loses focus. */
export class Devices {
  private readonly keys = new KeyLatch();
  private readonly menuLatches: PadMenuLatch[] = [];
  /** Pad buttons held when reset() ran (e.g. the A that confirmed a menu item); ignored until released. */
  private readonly padHeld: InputFrame[] = [];
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    this.keys.keyDown(e.code, e.repeat);
    if (e.code.startsWith('Arrow') || e.code === 'Slash' || e.code === 'Space' || isBound(e.code)) e.preventDefault();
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
    const pads = navigator.getGamepads?.();
    for (let i = 0; i < 4; i++) this.padHeld[i] = pads?.[i] ? this.rawPad(i) : 0;
  }

  /** Menu press edges from every connected pad, once per call. Call every frame, paused or not. */
  pollMenu(): MenuEvent[] {
    const pads = navigator.getGamepads?.();
    if (!pads) return [];
    const out: MenuEvent[] = [];
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad) continue;
      const b = (n: number): boolean => pad.buttons[n]?.pressed === true;
      const latch = (this.menuLatches[i] ??= new PadMenuLatch());
      out.push(...latch.poll({ start: b(PAD_START), up: b(12), down: b(13), a: b(0), b: b(1), stickY: pad.axes[1] ?? 0 }));
    }
    return out;
  }

  isDown(code: string): boolean {
    return this.keys.isDown(code);
  }

  /** Current input for player 0 or 1: keyboard (the player's Controls bindings) OR'd with the matching gamepad. */
  read(player: 0 | 1): InputFrame {
    return this.keys.read(getBindings()[player]) | this.pad(player);
  }

  private pad(index: number): InputFrame {
    const raw = this.rawPad(index);
    const held = (this.padHeld[index] ?? 0) & raw; // anything released stops being suppressed
    this.padHeld[index] = held;
    return raw & ~held;
  }

  private rawPad(index: number): InputFrame {
    const pad = navigator.getGamepads?.()[index];
    if (!pad) return 0;
    const b = (i: number): boolean => pad.buttons[i]?.pressed === true;
    return padToFrame({
      left: b(14), right: b(15), up: b(12), down: b(13),
      a: b(0), b: b(1), x: b(2),
      stickX: pad.axes[0] ?? 0, stickY: pad.axes[1] ?? 0,
    }) & PAD_BUTTONS;
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clear);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }
}
