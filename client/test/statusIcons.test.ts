import { describe, expect, it } from 'vitest';
import type { Status } from '@bf/shared';
import { iconsCovered, statusIcons } from '../src/render/statusIcons';

const st = (kind: Status['kind'], ticks = 100): Status => ({ kind, ticks, amount: 0 });

describe('status icons', () => {
  it('shield, ward, mark and silence share one row, always in the same order', () => {
    expect(statusIcons([st('silence'), st('burn'), st('mark'), st('shield'), st('ward')], 0).map((i) => i.name)).toEqual(['shieldIcon', 'wardIcon', 'mark', 'muteIcon']);
  });
  it('blinks through its last second', () => {
    expect([0, 4].map((t) => statusIcons([st('shield', 20)], t)[0]!.faint)).toEqual([true, false]);
    expect(statusIcons([st('shield', 90)], 0)[0]!.faint).toBe(false);
  });
  it('makes way for a fighter drawn behind the head, but not for its own body or one to the side', () => {
    const at = (id: number, x: number) => ({ id, l: x - 18, r: x + 18, t: 100, b: 190 });
    expect(iconsCovered(0, 1, 300, 160, [at(0, 300)], false)).toBe(false);
    expect(iconsCovered(0, 1, 300, 160, [at(1, 310)], false)).toBe(true);
    expect(iconsCovered(0, 1, 300, 160, [at(1, 340)], false)).toBe(false);
    expect(iconsCovered(0, 3, 300, 160, [at(1, 340)], false)).toBe(true); // a longer row reaches further
  });
  it('waits for a little room before going back up', () => {
    const o = [{ id: 1, l: 312, r: 348, t: 100, b: 190 }];
    expect(iconsCovered(0, 1, 300, 160, o, false)).toBe(false);
    expect(iconsCovered(0, 1, 300, 160, o, true)).toBe(true);
  });
});
