/** Pause menu state, free of Phaser so it can be unit tested. The scene owns what each action does. */
export type PauseAction = 'resume' | 'restart' | 'select' | 'title' | 'leave';

export interface PauseItem { action: PauseAction; label: string }

/** Local match: the sim freezes while the menu is open. */
export const LOCAL_PAUSE_ITEMS: readonly PauseItem[] = [
  { action: 'resume', label: 'Resume' },
  { action: 'restart', label: 'Restart match' },
  { action: 'select', label: 'Character select' },
  { action: 'title', label: 'Quit to title' },
];

/** Online match: the match keeps running for everyone else; leaving hands the seat to a bot. */
export const ONLINE_PAUSE_ITEMS: readonly PauseItem[] = [
  { action: 'resume', label: 'Resume' },
  { action: 'leave', label: 'Leave match' },
];

export class PauseMenu {
  open = false;
  cursor = 0;

  constructor(readonly items: readonly PauseItem[]) {}

  /** Esc: open (cursor on Resume) or close. Returns the new state. */
  toggle(): boolean {
    this.open = !this.open;
    this.cursor = 0;
    return this.open;
  }

  move(delta: 1 | -1): void {
    if (!this.open) return;
    const n = this.items.length;
    this.cursor = (this.cursor + delta + n) % n;
  }

  /** Enter / attack on the highlighted item, or a click on item `index`. Closes the menu and returns the action. */
  choose(index = this.cursor): PauseAction | null {
    if (!this.open) return null;
    const item = this.items[index];
    if (!item) return null;
    this.open = false;
    this.cursor = 0;
    return item.action;
  }

  /** Keyboard handling while open. Returns an action when one is chosen, else null. Esc is handled by the scene. */
  key(code: string): PauseAction | null {
    if (!this.open) return null;
    if (code === 'ArrowUp' || code === 'KeyW') this.move(-1);
    else if (code === 'ArrowDown' || code === 'KeyS') this.move(1);
    else if (code === 'Enter' || code === 'Space' || code === 'KeyJ') return this.choose();
    return null;
  }
}
