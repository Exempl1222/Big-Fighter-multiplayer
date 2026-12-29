/** Pause menu state, free of Phaser so it can be unit tested. The scene owns what each action does. */
export type PauseAction = 'resume' | 'restart' | 'select' | 'title' | 'leave' | 'moves';

export interface PauseItem { action: PauseAction; label: string }

/** Local match: the sim freezes while the menu is open. */
export const LOCAL_PAUSE_ITEMS: readonly PauseItem[] = [
  { action: 'resume', label: 'Resume' },
  { action: 'restart', label: 'Restart match' },
  { action: 'moves', label: 'Moves' },
  { action: 'select', label: 'Character select' },
  { action: 'title', label: 'Quit to title' },
];

/** A tournament bout: no second try. */
export const BOUT_PAUSE_ITEMS: readonly PauseItem[] = [
  { action: 'resume', label: 'Resume' },
  { action: 'moves', label: 'Moves' },
  { action: 'select', label: 'New tournament' },
  { action: 'title', label: 'Quit to title' },
];

/** Online match: the match keeps running for everyone else; leaving hands the seat to a bot. */
export const ONLINE_PAUSE_ITEMS: readonly PauseItem[] = [
  { action: 'resume', label: 'Resume' },
  { action: 'leave', label: 'Leave match' },
  { action: 'moves', label: 'Moves' },
];

export class PauseMenu {
  open = false;
  cursor = 0;
  /** The Moves guide is showing over the menu (the menu stays open underneath). */
  guide = false;
  /** Which of `guideCount` fighters the guide shows (local matches have two players on one screen). */
  guideIndex = 0;

  constructor(readonly items: readonly PauseItem[], readonly guideCount = 1) {}

  /** Esc: open (cursor on Resume) or close. While the guide shows, Esc only closes the guide. Returns the new state. */
  toggle(): boolean {
    if (this.guide) { this.guide = false; return true; }
    this.open = !this.open;
    this.cursor = 0;
    return this.open;
  }

  move(delta: 1 | -1): void {
    if (!this.open) return;
    if (this.guide) { this.guide = false; return; }
    const n = this.items.length;
    this.cursor = (this.cursor + delta + n) % n;
  }

  /** Enter / attack on the highlighted item, or a click on item `index`. Closes the menu and returns the action. */
  choose(index = this.cursor): PauseAction | null {
    if (!this.open) return null;
    if (this.guide) { this.guide = false; return null; }
    const item = this.items[index];
    if (!item) return null;
    if (item.action === 'moves') { this.guide = true; this.guideIndex = 0; return 'moves'; } // the menu stays open under the guide
    this.open = false;
    this.cursor = 0;
    return item.action;
  }

  /** Keyboard handling while open. Returns an action when one is chosen, else null. Esc is handled by the scene. */
  key(code: string): PauseAction | null {
    if (!this.open) return null;
    if (this.guide) {
      const step = code === 'ArrowLeft' || code === 'KeyA' ? -1 : code === 'ArrowRight' || code === 'KeyD' ? 1 : 0;
      if (step !== 0 && this.guideCount > 1) this.guideIndex = (this.guideIndex + this.guideCount + step) % this.guideCount;
      else this.guide = false; // any other key closes it, back to the menu
      return null;
    }
    if (code === 'ArrowUp' || code === 'KeyW') this.move(-1);
    else if (code === 'ArrowDown' || code === 'KeyS') this.move(1);
    else if (code === 'Enter' || code === 'Space' || code === 'KeyJ') return this.choose();
    return null;
  }
}
