import { describe, expect, it } from 'vitest';
import type { MatchResult } from '@bf/shared';
import { ordinal, resultRows } from '../src/results';

const line = (id: number, team: number, kos = 0) => ({ id, team, defId: `c${id}`, kos, falls: 1, damageDealt: 10 * id, stocks: 0 });
const standing = (team: number, place: number, seats: number[]) => ({ team, place, seats, stocks: 0, hpFrac: 0, outAt: 1 });

describe('results table', () => {
  it('sorts by place, ties share a place, team members grouped, winner marked', () => {
    const r: MatchResult = {
      endTick: 100, reason: 'last-team', winnerTeam: 1,
      standings: [standing(1, 1, [1, 3]), standing(0, 2, [0]), standing(2, 2, [2])],
      fighters: [line(0, 0), line(1, 1, 2), line(2, 2), line(3, 1, 1)],
    };
    const rows = resultRows(r, ['Ann', 'Bo', undefined, 'Dee'], (id) => id.toUpperCase());
    expect(rows.map((x) => [x.place, x.seat, x.winner])).toEqual([[1, 1, true], [1, 3, true], [2, 0, false], [2, 2, false]]);
    expect(rows[0]).toMatchObject({ name: 'Bo', fighter: 'C1', kos: 2, falls: 1, damage: 10 });
    expect(rows[3]!.name).toBe('P3');
  });

  it('ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
  });
});
