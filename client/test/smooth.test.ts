import { describe, it, expect } from 'vitest';
import type { SimEvent } from '@bf/shared';
import { Smoother, EventDedupe } from '../src/net/smooth';

const hit = (attacker: number, target: number, damage = 5, x = 10): SimEvent =>
  ({ type: 'hit', attacker, target, damage, defended: false, x, y: 0, z: 0, element: 'none', knockdown: false });

describe('Smoother', () => {
  it('offset decays to 0 within 20 frames, pinned: 7.5 after 1, ~0.563 after 10, 0 after 11', () => {
    const s = new Smoother();
    s.correct('a', { x: 100, y: 0, z: 50 }, { x: 90, y: 0, z: 50 });
    expect(s.offset('a')).toEqual({ dx: 10, dy: 0, dz: 0 });
    s.tick();
    expect(s.offset('a').dx).toBe(7.5);
    for (let i = 1; i < 10; i++) s.tick();
    expect(s.offset('a').dx).toBeCloseTo(0.563, 3);
    s.tick();
    expect(s.offset('a')).toEqual({ dx: 0, dy: 0, dz: 0 });
  });
  it('teleport-sized jump snaps; 120 px keeps, 121 snaps, on any single axis', () => {
    const z = { dx: 0, dy: 0, dz: 0 };
    const at = (x: number, y: number, zz: number) => {
      const s = new Smoother();
      s.correct('a', { x, y, z: zz }, { x: 0, y: 0, z: 0 });
      return s.offset('a');
    };
    expect(at(300, 0, 0)).toEqual(z);
    expect(at(120, 0, 0)).toEqual({ dx: 120, dy: 0, dz: 0 });
    expect(at(121, 0, 0)).toEqual(z);
    expect(at(0, 121, 0)).toEqual(z);
    expect(at(0, 0, 121)).toEqual(z);
    expect(at(0, 120, 0)).toEqual({ dx: 0, dy: 120, dz: 0 });
  });
  it('continuous repeated corrections keep the rendered position unchanged', () => {
    const s = new Smoother();
    s.correct('a', { x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    const rendered = 0 + s.offset('a').dx;
    s.correct('a', { x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }); // before = previous after
    expect(5 + s.offset('a').dx).toBe(rendered);
  });
  it('unknown id has zero offset', () => {
    expect(new Smoother().offset('zz')).toEqual({ dx: 0, dy: 0, dz: 0 });
  });
});

describe('EventDedupe', () => {
  it('same hit event across two resims accepted once, even if position/damage shift', () => {
    const d = new EventDedupe();
    expect(d.accept(100, hit(0, 1))).toBe(true);
    expect(d.accept(100, hit(0, 1, 6, 12))).toBe(false);
  });
  it('different tick = different event', () => {
    const d = new EventDedupe();
    expect(d.accept(100, hit(0, 1))).toBe(true);
    expect(d.accept(101, hit(0, 1))).toBe(true);
  });
  it('different ids/types are different events', () => {
    const d = new EventDedupe();
    expect(d.accept(5, hit(0, 1))).toBe(true);
    expect(d.accept(5, hit(1, 0))).toBe(true);
    expect(d.accept(5, { type: 'status', id: 1, kind: 'burn' })).toBe(true);
    expect(d.accept(5, { type: 'status', id: 1, kind: 'slow' })).toBe(true);
    expect(d.accept(5, { type: 'ko', id: 1 })).toBe(true);
    expect(d.accept(5, { type: 'ko', id: 1 })).toBe(false);
    expect(d.accept(5, { type: 'draw' })).toBe(true);
    expect(d.accept(5, { type: 'draw' })).toBe(false);
    expect(d.accept(5, { type: 'win', team: 0 })).toBe(true);
    expect(d.accept(5, { type: 'win', team: 1 })).toBe(true);
  });
  it('keys older than 60 ticks are forgotten', () => {
    const d = new EventDedupe();
    expect(d.accept(100, { type: 'ko', id: 1 })).toBe(true);
    expect(d.accept(160, { type: 'ko', id: 2 })).toBe(true);
    expect(d.accept(100, { type: 'ko', id: 1 })).toBe(false); // exactly 60 old: kept
    expect(d.accept(161, { type: 'ko', id: 3 })).toBe(true);
    expect(d.accept(100, { type: 'ko', id: 1 })).toBe(true); // forgotten
  });
  it('acceptTick: same-tick duplicate hits all accepted once, none on resim', () => {
    const d = new EventDedupe();
    const batch = [hit(0, 1), hit(0, 1, 3), { type: 'ko', id: 1 } as SimEvent];
    expect(d.acceptTick(50, batch)).toHaveLength(3);
    expect(d.acceptTick(50, [hit(0, 1, 9, 77), hit(0, 1, 2), { type: 'ko', id: 1 }])).toHaveLength(0);
  });
  it('acceptTick: a resim producing an extra hit accepts only the new one', () => {
    const d = new EventDedupe();
    d.acceptTick(50, [hit(0, 1)]);
    expect(d.acceptTick(50, [hit(0, 1), hit(0, 1)])).toHaveLength(1);
  });
});
