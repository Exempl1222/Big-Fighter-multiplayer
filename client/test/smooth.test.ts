import { describe, it, expect } from 'vitest';
import type { SimEvent } from '@bf/shared';
import { Smoother, EventDedupe } from '../src/net/smooth';

const hit = (attacker: number, target: number, damage = 5, x = 10): SimEvent =>
  ({ type: 'hit', attacker, target, damage, defended: false, x, y: 0, z: 0, element: 'none', knockdown: false });

describe('Smoother', () => {
  it('offset decays to 0 within 20 frames', () => {
    const s = new Smoother();
    s.correct('a', { x: 100, y: 0, z: 50 }, { x: 90, y: 0, z: 50 });
    expect(s.offset('a')).toEqual({ dx: 10, dy: 0, dz: 0 });
    for (let i = 0; i < 20; i++) s.tick();
    expect(s.offset('a')).toEqual({ dx: 0, dy: 0, dz: 0 });
  });
  it('teleport-sized jump snaps', () => {
    const s = new Smoother();
    s.correct('a', { x: 300, y: 0, z: 0 }, { x: 100, y: 0, z: 0 });
    expect(s.offset('a')).toEqual({ dx: 0, dy: 0, dz: 0 });
  });
  it('accumulates repeated corrections', () => {
    const s = new Smoother();
    s.correct('a', { x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    s.correct('a', { x: 10, y: 0, z: 0 }, { x: 5, y: 0, z: 0 });
    expect(s.offset('a').dx).toBe(15);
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
    expect(d.accept(5, { type: 'status', id: 1, kind: 'burn' } as SimEvent)).toBe(true);
    expect(d.accept(5, { type: 'status', id: 1, kind: 'slow' } as SimEvent)).toBe(true);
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
});
