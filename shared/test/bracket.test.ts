import { describe, expect, it } from 'vitest';
import { beginBlocker, boutSides, champion, createRng, drawBracket, nextBout, nextPair, recordBout, tourneySides } from '../src';

describe('knockout bracket', () => {
  it('keeps the people apart as long as the bracket allows, whatever the draw', () => {
    for (let seed = 1; seed < 60; seed++) {
      const rng = createRng(seed), n = 1 + (seed % 8), people = [...Array(n).keys()], bots = [...Array(8 - n).keys()].map((i) => n + i);
      const t = drawBracket(people, bots, () => rng.next());
      expect([...t.rounds[0]!].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      const isPerson = (e: number) => e < n;
      const clashes = [0, 1, 2, 3].filter((bout) => boutSides(t, { round: 0, bout }).every(isPerson)).length;
      expect(clashes).toBe(Math.max(0, n - 4)); // no two meet in round one unless there are more than four
      for (let b = nextBout(t, isPerson); b; b = nextBout(t, isPerson)) recordBout(t, b, 1);
      expect(champion(t)).not.toBeNull();
    }
  });
});

describe('tournament lobby rules', () => {
  const seat = (team: number, ready = true) => ({ team, ready, bot: false });
  it('one ready player is enough; everyone must be ready; no pair of three', () => {
    expect(beginBlocker([seat(0)], 'ffa', null, 1)).toBeNull();
    expect(beginBlocker([seat(0), seat(1, false)], 'ffa', null, 1)).toMatch(/ready/);
    expect(beginBlocker([seat(0), seat(0), seat(0)], 'teams', null, 2)).toMatch(/Two fighters/);
    expect(beginBlocker([seat(0), seat(0)], 'teams', null, 2)).toBeNull(); // the other pairs are bots
  });
  it('has 4 sides, or 8 for a 1v1 with more than four seats; a new seat joins the first pair with room', () => {
    expect([tourneySides(1, 4), tourneySides(1, 5), tourneySides(2, 8)]).toEqual([4, 8, 4]);
    expect(nextPair([seat(0), seat(1), seat(0)])).toBe(1);
  });
});
