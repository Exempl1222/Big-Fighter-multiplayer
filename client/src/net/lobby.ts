import { ROOM_CODE_ALPHABET, type LobbySeat } from '@bf/shared';

export const CODE_LENGTH = 4;

export function sortedSeats(seats: readonly LobbySeat[]): LobbySeat[] {
  return [...seats].sort((a, b) => a.seat - b.seat);
}

/** Mirrors the server's `begin` rule exactly: host only, at least 2 seats, every seat ready (bots always count as ready). */
export function canBegin(seats: readonly LobbySeat[], mySeat: number | null): boolean {
  return mySeat === 0 && seats.length >= 2 && seats.every((s) => s.bot || s.ready);
}

/** One typed character -> an uppercase room-code letter, or null if it is not one. */
export function acceptCodeChar(ch: string): string | null {
  if (ch.length !== 1) return null;
  const c = ch.toUpperCase();
  return ROOM_CODE_ALPHABET.includes(c) ? c : null;
}

/** Apply a KeyboardEvent.key to the code being typed. */
export function typeCode(code: string, key: string): string {
  if (key === 'Backspace') return code.slice(0, -1);
  const c = acceptCodeChar(key);
  return c !== null && code.length < CODE_LENGTH ? code + c : code;
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => ROOM_CODE_ALPHABET.includes(c));
}
