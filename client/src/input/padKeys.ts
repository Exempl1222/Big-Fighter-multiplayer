import type Phaser from 'phaser';
import { onUpdate } from '../ui';
import { PadMenuLatch, readPad, type MenuEvent } from './padMenu';

/** The key each gamepad menu press stands for, in menus that are driven by key presses. */
const KEY: Record<MenuEvent, string> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', confirm: 'Enter', start: 'Enter', back: 'Escape' };

/** Any gamepad drives a keyboard menu: D-pad or stick = arrows, A or Start = Enter, B = Esc. `handler` gets each press as a key press. */
export function onPadKeys(scene: Phaser.Scene, handler: (e: KeyboardEvent) => void): void {
  const latches: PadMenuLatch[] = [];
  let first = true;
  onUpdate(scene, () => {
    const events = [...(navigator.getGamepads?.() ?? [])].flatMap((pad, i) => (pad ? (latches[i] ??= new PadMenuLatch()).poll(readPad(pad)) : []));
    const held = first; // buttons still down from the last screen do not count
    first = false;
    if (held) return;
    for (const ev of events) {
      if (!scene.scene.isActive()) return; // the press before this one left the screen
      handler(new KeyboardEvent('keydown', { code: KEY[ev], key: KEY[ev] }));
    }
  });
}
