import { describe, expect, it } from 'vitest';
import { boutSides, champion, createRng, isBeaten, recordBout } from '@bf/shared';
import { boutOf, fightBout, hasPlayer, newTourney, newTourneySetup, nextBout, type TourneySetup } from '../src/tourney';
import { setupTeams } from '../src/localSetup';

const make = (over: Partial<TourneySetup>, seed = 1) => { const r = createRng(seed); return newTourney({ ...newTourneySetup(), ...over }, () => r.next()); };

describe('tournament bracket', () => {
  it('has every fighter once in a 1v1, and never a team of twins in a 2v2', () => {
    const one = make({ side: 1, sides: 8 });
    expect(new Set(one.entrants.map((e) => e.fighters[0]!.tile)).size).toBe(8);
    for (let seed = 1; seed < 40; seed++) {
      const t = make({ side: 2, sides: 8, players: 2, together: false }, seed);
      expect(t.entrants).toHaveLength(8);
      for (const e of t.entrants) expect(new Set(e.fighters.map((f) => f.tile)).size).toBe(2);
    }
  });

  it('keeps two rivals apart until the final, whichever side wins the bouts', () => {
    for (let seed = 1; seed < 40; seed++) {
      const t = make({ players: 2, side: seed % 2 ? 1 : 2, together: false, sides: seed % 3 ? 8 : 4 }, seed);
      for (let next = nextBout(t); next; next = nextBout(t)) {
        const [a, b] = boutSides(t, next).map((i) => hasPlayer(t.entrants[i]!));
        if (a && b) expect(t.rounds[next.round]).toHaveLength(2);
        recordBout(t, next, a ? 0 : 1); // the players always win until they meet
      }
      expect(hasPlayer(t.entrants[champion(t)!]!)).toBe(true);
      expect(t.entrants.filter((_, i) => !isBeaten(t, i))).toHaveLength(1);
    }
  });

  it('fights the bots\' bouts of a round before a player\'s', () => {
    const t = make({ sides: 8 });
    for (let k = 0; k < 3; k++) { const n = nextBout(t)!; expect(n.players).toBe(false); recordBout(t, n, 0); }
    expect(nextBout(t)).toMatchObject({ round: 0, players: true });
  });

  it('seats player 2 on player 2\'s controls when fighting without player 1', () => {
    const t = make({ players: 2, sides: 8 });
    const at = t.rounds[0]!.indexOf(t.entrants.findIndex((e) => e.fighters[0]!.player === 1));
    const b = boutOf(t, { round: 0, bout: Math.floor(at / 2) });
    expect(b.devices).toEqual([1]);
    expect(b.setup).toMatchObject({ players: 1, bots: 1 });
    expect(b.sides).toEqual([at % 2, 1 - (at % 2)]);
    expect(b.tags).toEqual(['P2', 'BOT']);
  });

  it('puts partners on one team in a 2v2', () => {
    for (const [players, together] of [[1, true], [2, true], [2, false]] as const) {
      const t = make({ side: 2, sides: 4, players, together });
      const at = t.rounds[0]!.indexOf(t.entrants.findIndex(hasPlayer));
      const b = boutOf(t, { round: 0, bout: Math.floor(at / 2) });
      expect(setupTeams(b.setup)).toEqual(b.sides);
      expect(b.sides.filter((s) => s === 0)).toHaveLength(2);
    }
  });

  it('fights a bot bout to a winner, the same one for the same seed', () => {
    const t = make({ side: 2, sides: 4 });
    const n = nextBout(t)!;
    expect([0, 1]).toContain(fightBout(t, n, 5));
    expect(fightBout(t, n, 5)).toBe(fightBout(t, n, 5));
  });
});
