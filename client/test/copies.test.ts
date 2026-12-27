import { describe, expect, it } from 'vitest';
import { COPY_TINTS, nextCopy, seatTints } from '../src/render/copies';

describe('shades for copies of one enemy', () => {
  it('gives each copy its own shade, then starts over', () => {
    const worn: number[] = [];
    for (let i = 0; i < COPY_TINTS.length; i++) worn.push(nextCopy(worn));
    expect(new Set(worn).size).toBe(COPY_TINTS.length);
    expect(nextCopy(worn)).toBe(0);
  });
  it('reuses the shade of a fallen copy', () => expect(nextCopy([0, 2])).toBe(1));
  it('never uses solid white, which draws as a hit flash', () => expect(COPY_TINTS).not.toContain(0xffffff));
});

describe('seatTints', () => {
  it('leaves the first of a fighter alone and shades each further one differently', () => {
    expect(seatTints(['kael', 'pyra', 'kael', 'kael'])).toEqual([null, null, COPY_TINTS[1], COPY_TINTS[2]]);
  });
});
