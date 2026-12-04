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
