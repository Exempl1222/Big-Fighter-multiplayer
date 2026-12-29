import { describe, expect, it } from 'vitest';
import { PadMenuLatch, readPad, type PadMenuSnapshot } from '../src/input/padMenu';

const idle: PadMenuSnapshot = { start: false, up: false, down: false, left: false, right: false, a: false, b: false, stickX: 0, stickY: 0 };
const s = (o: Partial<PadMenuSnapshot>): PadMenuSnapshot => ({ ...idle, ...o });

describe('PadMenuLatch', () => {
  it('fires once per press and again after release', () => {
    const l = new PadMenuLatch();
    expect(l.poll(s({ start: true }))).toEqual(['start']);
    expect(l.poll(s({ start: true }))).toEqual([]);
    expect(l.poll(idle)).toEqual([]);
    expect(l.poll(s({ start: true }))).toEqual(['start']);
  });

  it('maps a to confirm, b to back, dpad to up/down without repeating', () => {
    const l = new PadMenuLatch();
    expect(l.poll(s({ a: true, b: true, up: true }))).toEqual(['confirm', 'back', 'up']);
    expect(l.poll(s({ a: true, b: true, up: true }))).toEqual([]);
    expect(l.poll(s({ down: true }))).toEqual(['down']);
  });

  it('a button held when polling begins fires once, not repeatedly', () => {
    const l = new PadMenuLatch();
    expect(l.poll(s({ a: true }))).toEqual(['confirm']);
    expect(l.poll(s({ a: true }))).toEqual([]);
  });

  it('stick needs more than 0.5 to fire and drops below 0.3 to re-arm', () => {
    const l = new PadMenuLatch();
    expect(l.poll(s({ stickY: -0.5 }))).toEqual([]);
    expect(l.poll(s({ stickY: -0.8 }))).toEqual(['up']);
    expect(l.poll(s({ stickY: -0.8 }))).toEqual([]);
    expect(l.poll(s({ stickY: -0.4 }))).toEqual([]); // hysteresis band: still latched
    expect(l.poll(s({ stickY: -0.8 }))).toEqual([]);
    expect(l.poll(s({ stickY: -0.2 }))).toEqual([]); // released
    expect(l.poll(s({ stickY: -0.8 }))).toEqual(['up']);
  });

  it('stick down fires down and flipping straight across fires the new direction', () => {
    const l = new PadMenuLatch();
    expect(l.poll(s({ stickY: 0.9 }))).toEqual(['down']);
    expect(l.poll(s({ stickY: -0.9 }))).toEqual(['up']);
  });

  it('dpad and stick together do not double fire', () => {
    const l = new PadMenuLatch();
    expect(l.poll(s({ up: true, stickY: -0.9 }))).toEqual(['up']);
    expect(l.poll(s({ up: false, stickY: -0.9 }))).toEqual([]);
  });

  it('left and right fire from the dpad and the stick, once per press', () => {
    const l = new PadMenuLatch();
    expect(l.poll(s({ left: true }))).toEqual(['left']);
    expect(l.poll(s({ left: true, stickX: -0.9 }))).toEqual([]);
    expect(l.poll(s({ stickX: 0.9 }))).toEqual(['right']);
    expect(l.poll(s({ stickX: 0.4 }))).toEqual([]);
  });

  it('readPad reads the standard mapping', () => {
    const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: i === 9 || i === 14, touched: false, value: 0 }));
    expect(readPad({ buttons, axes: [0.2, -1] })).toEqual({ ...idle, start: true, left: true, stickX: 0.2, stickY: -1 });
  });
});
