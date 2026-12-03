import { describe, expect, it } from 'vitest';
import type { LobbySeat } from '@bf/shared';
import { acceptCodeChar, canBegin, isValidCode, sortedSeats, typeCode } from '../src/net/lobby';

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
    expect(canBegin(ready, 0)).toBe(true);
    expect(canBegin(ready, 1)).toBe(false); // not host
    expect(canBegin(ready, null)).toBe(false);
    expect(canBegin([seat(0, { ready: true })], 0)).toBe(false); // alone
    expect(canBegin([seat(0, { ready: true }), seat(1)], 0)).toBe(false); // a seat is not ready
    expect(canBegin([seat(0, { ready: true }), seat(1, { bot: true, ready: true })], 0)).toBe(true);
    expect(canBegin([seat(0, { ready: true }), seat(1, { bot: true, ready: false })], 0)).toBe(true); // bots always ready
    expect(canBegin([seat(0, { ready: true }), seat(1, { ready: true }), seat(2)], 0)).toBe(false); // server needs ALL ready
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
