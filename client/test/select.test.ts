import { describe, it, expect } from 'vitest';
import { Button } from '@bf/shared';
import {
  BOSS_TILE0, RANDOM_TILE, TILE_COUNT, isBossTile, tileDef, moveCursor, newSelect, applyInput, pressedBits, parsePicks, bootPicks, resolveDefs, selectionComplete,
} from '../src/select';
import { ROSTER } from '../src/roster';

describe('moveCursor (5x2 grid + random tile)', () => {
  it('moves and wraps horizontally inside a row', () => {
    expect(moveCursor(0, 'right')).toBe(1);
    expect(moveCursor(4, 'right')).toBe(0);
    expect(moveCursor(0, 'left')).toBe(4);
    expect(moveCursor(5, 'left')).toBe(9);
    expect(moveCursor(9, 'right')).toBe(5);
  });
  it('moves vertically through grid rows and the random row, wrapping', () => {
    expect(moveCursor(2, 'down')).toBe(7);
    expect(moveCursor(7, 'down')).toBe(RANDOM_TILE);
    expect(moveCursor(RANDOM_TILE, 'down')).toBe(2);
    expect(moveCursor(RANDOM_TILE, 'up')).toBe(7);
    expect(moveCursor(7, 'up')).toBe(2);
    expect(moveCursor(2, 'up')).toBe(RANDOM_TILE);
    expect(moveCursor(0, 'down')).toBe(5);
  });
  it('left/right on the bottom row cycles boss 1, random, boss 2', () => {
    expect(moveCursor(RANDOM_TILE, 'left')).toBe(BOSS_TILE0);
    expect(moveCursor(RANDOM_TILE, 'right')).toBe(BOSS_TILE0 + 1);
    expect(moveCursor(BOSS_TILE0 + 1, 'right')).toBe(BOSS_TILE0);
    expect(moveCursor(BOSS_TILE0, 'left')).toBe(BOSS_TILE0 + 1);
  });
  it('the boss tiles sit under grid columns 1 and 3', () => {
    expect(moveCursor(6, 'down')).toBe(BOSS_TILE0);
    expect(moveCursor(8, 'down')).toBe(BOSS_TILE0 + 1);
    expect(moveCursor(5, 'down')).toBe(RANDOM_TILE);
    expect(moveCursor(BOSS_TILE0, 'down')).toBe(1);
    expect(moveCursor(BOSS_TILE0 + 1, 'up')).toBe(8);
  });
  it('has 13 tiles: 10 fighters, random, 2 bosses', () => expect(TILE_COUNT).toBe(13));
  it('bosses can be picked by tile and by ?p1=, never by random', () => {
    expect(tileDef(BOSS_TILE0)!.id).toBe('malcor');
    expect(tileDef(BOSS_TILE0 + 1)!.id).toBe('solstice');
    expect(parsePicks('?p1=malcor&p2=solstice')).toEqual([BOSS_TILE0, BOSS_TILE0 + 1]);
    expect(resolveDefs([BOSS_TILE0, 0]).map((d) => d.id)).toEqual(['malcor', 'kael']);
    for (let i = 0; i < 50; i++) {
      const s = newSelect();
      s.cursor[0] = RANDOM_TILE;
      applyInput(s, 0, Button.Attack, () => i / 50);
      expect(isBossTile(s.locked[0]!)).toBe(false);
    }
  });
});

describe('pressedBits', () => {
  it('reports only newly pressed bits', () => {
    expect(pressedBits(Button.Left, Button.Left | Button.Attack)).toBe(Button.Attack);
    expect(pressedBits(0, 0)).toBe(0);
  });
});

describe('applyInput', () => {
  const rng = (v: number) => () => v;
  it('starts with p1 on tile 0 and p2 on tile 1, nobody locked', () => {
    const s = newSelect();
    expect(s.cursor).toEqual([0, 1]);
    expect(s.locked).toEqual([null, null]);
    expect(selectionComplete(s)).toBe(false);
  });
  it('moves the cursor on direction presses', () => {
    const s = newSelect();
    applyInput(s, 0, Button.Right, rng(0));
    expect(s.cursor[0]).toBe(1);
  });
  it('locks on attack and unlocks on jump', () => {
    const s = newSelect();
    applyInput(s, 0, Button.Attack, rng(0));
    expect(s.locked[0]).toBe(0);
    applyInput(s, 0, Button.Jump, rng(0));
    expect(s.locked[0]).toBeNull();
  });
  it('ignores movement while locked', () => {
    const s = newSelect();
    applyInput(s, 1, Button.Attack, rng(0));
    applyInput(s, 1, Button.Right, rng(0));
    expect(s.cursor[1]).toBe(1);
    expect(s.locked[1]).toBe(1);
  });
  it('random tile picks with the injected rng and moves the cursor to the pick', () => {
    const s = newSelect();
    s.cursor[0] = RANDOM_TILE;
    applyInput(s, 0, Button.Attack, rng(0.55));
    expect(s.locked[0]).toBe(5);
    expect(s.cursor[0]).toBe(5);
    const t = newSelect();
    t.cursor[1] = RANDOM_TILE;
    applyInput(t, 1, Button.Attack, rng(0.999999));
    expect(t.locked[1]).toBe(9);
  });
  it('is complete when both are locked; same fighter allowed', () => {
    const s = newSelect();
    applyInput(s, 0, Button.Attack, rng(0));
    applyInput(s, 1, Button.Left, rng(0));
    applyInput(s, 1, Button.Attack, rng(0));
    expect(s.locked).toEqual([0, 0]);
    expect(selectionComplete(s)).toBe(true);
  });
});

describe('parsePicks', () => {
  it('parses valid p1/p2 ids', () => {
    expect(parsePicks('?test=1&p1=kael&p2=brakka')).toEqual([0, 1]);
    expect(parsePicks('?p1=echo&p2=echo')).toEqual([9, 9]);
  });
  it('returns null when missing or invalid (falls back to select screen)', () => {
    expect(parsePicks('?test=1')).toBeNull();
    expect(parsePicks('?p1=kael')).toBeNull();
    expect(parsePicks('?p1=kael&p2=zzz')).toBeNull();
  });
});

describe('resolveDefs', () => {
  it('returns the roster defs unchanged for different fighters', () => {
    const [a, b] = resolveDefs([0, 1]);
    expect(a).toBe(ROSTER[0]);
    expect(b).toBe(ROSTER[1]);
  });
  it('swaps accent and tint for P2 on a mirror match without mutating the shared def', () => {
    const tint = ROSTER[0]!.theme.tint;
    const accent = ROSTER[0]!.theme.accent;
    const [a, b] = resolveDefs([0, 0]);
    expect(a).toBe(ROSTER[0]);
    expect(b!.theme.tint).toBe(accent);
    expect(b!.theme.accent).toBe(tint);
    expect(ROSTER[0]!.theme.tint).toBe(tint);
    expect(b!.id).toBe('kael');
  });
});

describe('bootPicks', () => {
  it('skips select on first boot only', () => {
    expect(bootPicks('?test=1&p1=kael&p2=brakka', false)).toEqual([0, 1]);
    expect(bootPicks('?test=1&p1=kael&p2=brakka', true)).toBeNull();
    expect(bootPicks('?test=1', false)).toBeNull();
  });
  it('needs only p1 when bots are given', () => {
    expect(bootPicks('?test=1&p1=kael&bots=echo', false)).toEqual([0]);
    expect(bootPicks('?test=1&p1=kael&p2=brakka&bots=echo', false)).toEqual([0, 1]);
    expect(bootPicks('?test=1&bots=echo', false)).toBeNull();
  });
});
