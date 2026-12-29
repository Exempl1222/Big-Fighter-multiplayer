import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type LobbySeat } from '@bf/shared';
import {
  acceptCodeChar, canBegin, formatClock, isHost, modeLabel, nextDifficulty, nextPreset, nextStocks, nextTime, rulesSummary,
  seatTags, isValidCode, padCode, sortedSeats, typeCode,
} from '../src/net/lobby';
import { TEAM_COLORS, TEAM_NAMES } from '../src/teams';

const seat = (n: number, o: Partial<LobbySeat> = {}): LobbySeat =>
  ({ seat: n, name: `P${n + 1}`, defId: 'kael', team: n, ready: false, connected: true, bot: false, ...o });

describe('lobby view-model', () => {
  it('sorts seats by seat number without mutating the input', () => {
    const input = [seat(2), seat(0), seat(1)];
    expect(sortedSeats(input).map((s) => s.seat)).toEqual([0, 1, 2]);
    expect(input.map((s) => s.seat)).toEqual([2, 0, 1]);
  });

  it('begin is enabled only for the host, with >= 2 seats, all of them ready (bots count as ready)', () => {
    const ready = [seat(0, { ready: true }), seat(1, { ready: true })];
    expect(canBegin({ seats: ready, host: 0, rules: DEFAULT_RULES }, 0)).toBe(true);
    expect(canBegin({ seats: ready, host: 0, rules: DEFAULT_RULES }, 1)).toBe(false); // not host
    expect(canBegin({ seats: ready, host: 0, rules: DEFAULT_RULES }, null)).toBe(false);
    expect(canBegin({ seats: [seat(0, { ready: true })], host: 0, rules: DEFAULT_RULES }, 0)).toBe(false); // alone
    expect(canBegin({ seats: [seat(0, { ready: true }), seat(1)], host: 0, rules: DEFAULT_RULES }, 0)).toBe(false); // a seat is not ready
    expect(canBegin({ seats: [seat(0, { ready: true }), seat(1, { bot: true, ready: true })], host: 0, rules: DEFAULT_RULES }, 0)).toBe(true);
    expect(canBegin({ seats: [seat(0, { ready: true }), seat(1, { bot: true, ready: false })], host: 0, rules: DEFAULT_RULES }, 0)).toBe(true); // bots always ready
    expect(canBegin({ seats: [seat(0, { ready: true }), seat(1, { ready: true }), seat(2)], host: 0, rules: DEFAULT_RULES }, 0)).toBe(false); // server needs ALL ready
  });

  it('the host is whoever the lobby message names (not always seat 0), so a promoted host can Begin and Add bot', () => {
    // seat 0 was the original host and left; the bot moved to seat 0 and the second human to seat 1, who is now host
    const seats = [seat(0, { bot: true, ready: true }), seat(1, { ready: true })];
    expect(isHost(1, 1)).toBe(true);
    expect(isHost(0, 1)).toBe(false);
    expect(isHost(null, 1)).toBe(false);
    expect(canBegin({ seats: seats, host: 1, rules: DEFAULT_RULES }, 1)).toBe(true);
    expect(canBegin({ seats: seats, host: 1, rules: DEFAULT_RULES }, 0)).toBe(false);
  });

  it('team mode needs 2+ teams to begin', () => {
    const teams = { ...DEFAULT_RULES, mode: 'teams' as const };
    const same = [seat(0, { ready: true, team: 1 }), seat(1, { bot: true, team: 1 })];
    expect(canBegin({ seats: same, host: 0, rules: teams }, 0)).toBe(false);
    expect(canBegin({ seats: same, host: 0, rules: DEFAULT_RULES }, 0)).toBe(true); // ffa: every seat is its own team
    expect(canBegin({ seats: [same[0]!, seat(1, { bot: true, team: 0 })], host: 0, rules: teams }, 0)).toBe(true);
  });

  it('rules buttons cycle and summarise', () => {
    const seats = [0, 1, 2, 3].map((n) => seat(n, { team: n % 2 }));
    expect(nextPreset({ seats, rules: DEFAULT_RULES })).toBe('two-teams');
    expect(nextPreset({ seats, rules: { ...DEFAULT_RULES, mode: 'teams' } })).toBe('four-teams');
    expect(nextPreset({ seats: [0, 1, 2, 3].map((n) => seat(n, { team: n })), rules: { ...DEFAULT_RULES, mode: 'teams' } })).toBe('ffa');
    expect([nextStocks(3), nextStocks(5)]).toEqual([4, 1]);
    expect([nextTime(0), nextTime(5400), nextTime(9000)]).toEqual([3600, 9000, 0]);
    expect([nextDifficulty('easy'), nextDifficulty('hard')]).toEqual(['normal', 'easy']);
    expect([formatClock(5400), formatClock(31), formatClock(0), formatClock(1)]).toEqual(['3:00', '0:02', '0:00', '0:01']);
    expect(modeLabel({ seats, rules: { ...DEFAULT_RULES, mode: 'teams' } })).toBe('2 teams');
    expect(rulesSummary({ seats, rules: DEFAULT_RULES, botDifficulty: 'hard' })).toBe('Free-for-all | 3 stocks | 3:00 | Training Yard | bots hard');
    expect(rulesSummary({ seats, rules: { ...DEFAULT_RULES, stocks: 1, timeLimitTicks: 0, stageId: 'random' }, botDifficulty: 'normal' }))
      .toBe('Free-for-all | 1 life | no time limit | Random | bots normal');
  });

  it('8 distinct team colours and names', () => {
    expect(new Set(TEAM_COLORS).size).toBe(8);
    expect(new Set(TEAM_NAMES).size).toBe(8);
  });

  it('seat tags: YOU over my fighter; P-numbers over the others only in 3+ seat matches', () => {
    expect(seatTags(0, 2)).toEqual(['YOU', '']);
    expect(seatTags(1, 2)).toEqual(['', 'YOU']);
    expect(seatTags(2, 4)).toEqual(['P1', 'P2', 'YOU', 'P4']);
    expect(seatTags([3, 1], 4)).toEqual(['P1', 'YOU 2', 'P3', 'YOU 1']);
    expect(seatTags([1], 2)).toEqual(['', 'YOU']);
  });

  it('code input accepts only valid letters (uppercased), max 4', () => {
    expect(acceptCodeChar('a')).toBe('A');
    expect(acceptCodeChar('Z')).toBe('Z');
    expect(acceptCodeChar('I')).toBeNull();
    expect(acceptCodeChar('o')).toBeNull();
    expect(acceptCodeChar('1')).toBeNull();
    expect(acceptCodeChar('AB')).toBeNull();
    expect(typeCode('', 'k')).toBe('K');
    expect(typeCode('ABC', 'd')).toBe('ABCD');
    expect(typeCode('ABCD', 'e')).toBe('ABCD');
    expect(typeCode('AB', '5')).toBe('AB');
    expect(typeCode('AB', 'Backspace')).toBe('A');
    expect(typeCode('', 'Backspace')).toBe('');
    expect(isValidCode('ABCD')).toBe(true);
    expect(isValidCode('ABC')).toBe(false);
    expect(isValidCode('ABCI')).toBe(false);
  });
});

describe('padCode', () => {
  it('turns the last letter, adds and removes letters', () => {
    expect(padCode('', 'ArrowDown')).toBe('A');
    expect(padCode('A', 'ArrowDown')).toBe('B');
    expect(padCode('A', 'ArrowUp')).toBe('Z'); // wraps
    expect(padCode('B', 'ArrowRight')).toBe('BA');
    expect(padCode('ABCD', 'ArrowRight')).toBe('ABCD');
    expect(padCode('AB', 'ArrowLeft')).toBe('A');
    expect(padCode('AB', 'Enter')).toBeNull();
  });
});
