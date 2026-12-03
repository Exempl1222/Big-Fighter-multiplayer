import { describe, expect, it } from 'vitest';
import type { LobbySeat } from '@bf/shared';
import { acceptCodeChar, canBegin, isHost, seatTags, isValidCode, sortedSeats, typeCode } from '../src/net/lobby';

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
    expect(canBegin(ready, 0, 0)).toBe(true);
    expect(canBegin(ready, 1, 0)).toBe(false); // not host
    expect(canBegin(ready, null, 0)).toBe(false);
    expect(canBegin([seat(0, { ready: true })], 0, 0)).toBe(false); // alone
    expect(canBegin([seat(0, { ready: true }), seat(1)], 0, 0)).toBe(false); // a seat is not ready
    expect(canBegin([seat(0, { ready: true }), seat(1, { bot: true, ready: true })], 0, 0)).toBe(true);
    expect(canBegin([seat(0, { ready: true }), seat(1, { bot: true, ready: false })], 0, 0)).toBe(true); // bots always ready
    expect(canBegin([seat(0, { ready: true }), seat(1, { ready: true }), seat(2)], 0, 0)).toBe(false); // server needs ALL ready
  });

  it('the host is whoever the lobby message names (not always seat 0), so a promoted host can Begin and Add bot', () => {
    // seat 0 was the original host and left; the bot moved to seat 0 and the second human to seat 1, who is now host
    const seats = [seat(0, { bot: true, ready: true }), seat(1, { ready: true })];
    expect(isHost(1, 1)).toBe(true);
    expect(isHost(0, 1)).toBe(false);
    expect(isHost(null, 1)).toBe(false);
    expect(canBegin(seats, 1, 1)).toBe(true);
    expect(canBegin(seats, 0, 1)).toBe(false);
  });

  it('seat tags: YOU over my fighter; P-numbers over the others only in 3+ seat matches', () => {
    expect(seatTags(0, 2)).toEqual(['YOU', '']);
    expect(seatTags(1, 2)).toEqual(['', 'YOU']);
    expect(seatTags(2, 4)).toEqual(['P1', 'P2', 'YOU', 'P4']);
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
