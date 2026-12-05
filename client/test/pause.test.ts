import { describe, expect, it } from 'vitest';
import { LOCAL_PAUSE_ITEMS, ONLINE_PAUSE_ITEMS, PauseMenu } from '../src/pause';

describe('pause menu', () => {
  it('Esc opens on Resume and closes again', () => {
    const m = new PauseMenu(LOCAL_PAUSE_ITEMS);
    expect(m.toggle()).toBe(true);
    expect(m.cursor).toBe(0);
    m.key('KeyS');
    expect(m.toggle()).toBe(false);
    expect(m.toggle()).toBe(true);
    expect(m.cursor).toBe(0); // reopening starts on Resume again
  });

  it('cursor wraps; Enter or J chooses and closes', () => {
    const m = new PauseMenu(LOCAL_PAUSE_ITEMS);
    m.toggle();
    m.key('ArrowUp');
    expect(m.cursor).toBe(LOCAL_PAUSE_ITEMS.length - 1);
    expect(m.key('Enter')).toBe('title');
    expect(m.open).toBe(false);
    m.toggle(); m.key('KeyS');
    expect(m.key('KeyJ')).toBe('restart');
  });

  it('does nothing while closed; clicks choose by index', () => {
    const m = new PauseMenu(ONLINE_PAUSE_ITEMS);
    expect(m.key('Enter')).toBeNull();
    expect(m.choose(1)).toBeNull();
    m.toggle();
    expect(m.choose(1)).toBe('leave');
    m.toggle();
    expect(m.choose(9)).toBeNull();
    expect(m.open).toBe(true);
  });
});

describe('pause menu: Moves guide', () => {
  it('both menus have a Moves item', () => {
    expect(LOCAL_PAUSE_ITEMS.some((i) => i.action === 'moves')).toBe(true);
    expect(ONLINE_PAUSE_ITEMS.some((i) => i.action === 'moves')).toBe(true);
  });

  it('Moves opens the guide over the menu, which stays open; any key closes the guide only', () => {
    const m = new PauseMenu(LOCAL_PAUSE_ITEMS);
    m.toggle();
    m.key('KeyS'); m.key('KeyS'); // Resume, Restart, Moves
    expect(m.key('Enter')).toBe('moves');
    expect(m.open).toBe(true);
    expect(m.guide).toBe(true);
    expect(m.key('KeyX')).toBeNull();
    expect(m.guide).toBe(false);
    expect(m.open).toBe(true);
    expect(m.cursor).toBe(2); // back on Moves
  });

  it('Esc closes the guide first, then the menu', () => {
    const m = new PauseMenu(ONLINE_PAUSE_ITEMS);
    m.toggle();
    expect(m.choose(2)).toBe('moves');
    expect(m.toggle()).toBe(true);
    expect(m.guide).toBe(false);
    expect(m.open).toBe(true);
    expect(m.toggle()).toBe(false);
  });

  it('pad confirm and up/down also close the guide', () => {
    const m = new PauseMenu(LOCAL_PAUSE_ITEMS);
    m.toggle();
    m.choose(2);
    expect(m.choose()).toBeNull();
    expect(m.guide).toBe(false);
    m.choose(2);
    m.move(1);
    expect(m.guide).toBe(false);
    expect(m.open).toBe(true);
  });

  it('with two players, left/right switches the fighter and other keys close', () => {
    const m = new PauseMenu(LOCAL_PAUSE_ITEMS, 2);
    m.toggle();
    m.choose(2);
    expect(m.guideIndex).toBe(0);
    m.key('ArrowRight');
    expect(m.guideIndex).toBe(1);
    expect(m.guide).toBe(true);
    m.key('KeyA');
    expect(m.guideIndex).toBe(0);
    m.key('Enter');
    expect(m.guide).toBe(false);
    m.choose(2);
    expect(m.guideIndex).toBe(0); // reopens on player 1
  });

  it('a single-fighter guide closes on left/right too', () => {
    const m = new PauseMenu(ONLINE_PAUSE_ITEMS);
    m.toggle(); m.choose(2);
    m.key('ArrowRight');
    expect(m.guide).toBe(false);
  });
});
