import { describe, it, expect } from 'vitest';
import { Button } from '../../shared/src/input';
import { P1_KEYS, P2_KEYS, keysToFrame, padToFrame } from '../src/input/mapping';

const pad = (o: Partial<Parameters<typeof padToFrame>[0]> = {}) =>
  padToFrame({ left: false, right: false, up: false, down: false, a: false, b: false, x: false, stickX: 0, stickY: 0, ...o });

describe('input mapping', () => {
  it('P1 W+J gives Up|Attack', () => {
    expect(keysToFrame(new Set(['KeyW', 'KeyJ']), P1_KEYS)).toBe(Button.Up | Button.Attack);
  });
  it('P2 arrows, comma, period, slash', () => {
    const s = new Set(['ArrowLeft', 'ArrowDown', 'Comma', 'Period', 'Slash']);
    expect(keysToFrame(s, P2_KEYS)).toBe(Button.Left | Button.Down | Button.Attack | Button.Jump | Button.Defend);
  });
  it('empty set gives 0', () => {
    expect(keysToFrame(new Set(), P1_KEYS)).toBe(0);
  });
  it('stick x 0.3 is inside deadzone', () => {
    expect(pad({ stickX: 0.3, stickY: -0.3 })).toBe(0);
  });
  it('stick x -0.6 gives Left', () => {
    expect(pad({ stickX: -0.6 })).toBe(Button.Left);
  });
  it('pad buttons: A jump, X attack, B defend, dpad', () => {
    expect(pad({ a: true, x: true, b: true, up: true })).toBe(Button.Jump | Button.Attack | Button.Defend | Button.Up);
  });
  it('clearing the held-key set (as on window blur) gives 0', () => {
    const down = new Set(['KeyD', 'KeyJ']);
    expect(keysToFrame(down, P1_KEYS)).not.toBe(0);
    down.clear();
    expect(keysToFrame(down, P1_KEYS)).toBe(0);
  });
});
