import { describe, expect, test } from 'vitest';
import { Button as B, InputBuffer } from '../src/index';

/** Push a sequence of frames, collecting matchCommand/doubleTapped results per tick. */
function run(frames: number[], facing: 1 | -1 = 1) {
  const buf = new InputBuffer();
  const cmds: (string | null)[] = [];
  for (const f of frames) { buf.push(f); cmds.push(buf.matchCommand(facing)); }
  return { buf, cmds };
}
const idle = (n: number) => Array<number>(n).fill(0);

describe('InputBuffer', () => {
  test('pressed is edge-triggered', () => {
    const buf = new InputBuffer();
    buf.push(B.Attack);
    expect(buf.pressed(B.Attack)).toBe(true);
    expect(buf.held(B.Attack)).toBe(true);
    buf.push(B.Attack);
    expect(buf.pressed(B.Attack)).toBe(false);
    expect(buf.held(B.Attack)).toBe(true);
    buf.push(0);
    expect(buf.held(B.Attack)).toBe(false);
  });

  test('D>A matches facing right with Defend, Right, Attack within 12 ticks', () => {
    const { cmds } = run([B.Defend, B.Defend | B.Right, B.Defend | B.Right | B.Attack]);
    expect(cmds).toEqual([null, null, 'D>A']);
  });

  test('D>A matches facing left with Defend, Left, Attack', () => {
    const { cmds } = run([B.Defend, B.Defend | B.Left, B.Defend | B.Left | B.Attack], -1);
    expect(cmds[2]).toBe('D>A');
    // Right is backward when facing left
    const back = run([B.Defend, B.Defend | B.Right, B.Defend | B.Right | B.Attack], -1);
    expect(back.cmds[2]).toBeNull();
  });

  test('other directions and Jump finisher', () => {
    expect(run([B.Defend, B.Down, B.Jump]).cmds[2]).toBe('DvJ');
    expect(run([B.Defend, B.Up, B.Attack]).cmds[2]).toBe('D^A');
    expect(run([B.Defend, B.Right, B.Jump]).cmds[2]).toBe('D>J');
  });

  test('command matches at exactly 12 ticks apart', () => {
    const { cmds } = run([B.Defend, B.Right, ...idle(10), B.Attack]); // D at 0, A at 12
    expect(cmds[12]).toBe('D>A');
  });

  test('command fails when spread over 13 ticks', () => {
    const { cmds } = run([B.Defend, B.Right, ...idle(11), B.Attack]); // D at 0, A at 13
    expect(cmds.every((c) => c === null)).toBe(true);
  });

  test('command requires order Defend, direction, finisher', () => {
    expect(run([B.Right, B.Defend, B.Attack]).cmds[2]).toBeNull();
  });

  test('command is consumed after a match', () => {
    const buf = new InputBuffer();
    for (const f of [B.Defend, B.Right]) buf.push(f);
    buf.push(B.Attack);
    expect(buf.matchCommand(1)).toBe('D>A');
    expect(buf.matchCommand(1)).toBeNull();
    // releasing and pressing only Attack again must not reuse the old Defend/Right presses
    buf.push(0);
    buf.push(B.Attack);
    expect(buf.matchCommand(1)).toBeNull();
  });

  test('double tap right within 8 ticks', () => {
    const buf = new InputBuffer();
    const frames = [B.Right, 0, 0, 0, 0, 0, 0, 0, B.Right]; // presses at 0 and 8
    const results = frames.map((f) => { buf.push(f); return buf.doubleTapped(B.Right); });
    expect(results[8]).toBe(true);
    expect(results.slice(0, 8).every((r) => !r)).toBe(true);
    expect(buf.doubleTapped(B.Left)).toBe(false);
  });

  test('double tap fails at 9 ticks', () => {
    const buf = new InputBuffer();
    const frames = [B.Right, ...idle(8), B.Right]; // presses at 0 and 9
    const results = frames.map((f) => { buf.push(f); return buf.doubleTapped(B.Right); });
    expect(results.every((r) => !r)).toBe(true);
  });

  test('holding without release is not a double tap', () => {
    const buf = new InputBuffer();
    const results = [B.Right, B.Right, B.Right].map((f) => { buf.push(f); return buf.doubleTapped(B.Right); });
    expect(results).toEqual([false, false, false]);
  });

  test('clear resets history', () => {
    const buf = new InputBuffer();
    buf.push(B.Attack);
    buf.clear();
    expect(buf.held(B.Attack)).toBe(false);
    expect(buf.pressed(B.Attack)).toBe(false);
  });
});
