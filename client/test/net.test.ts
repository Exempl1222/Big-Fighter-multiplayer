import { describe, expect, it } from 'vitest';
import { Button, TICK_MS, type World } from '@bf/shared';
import { ServerClock, TapAccumulator } from '../src/net/clock';
import { KoAnnouncer, outcomeOf } from '../src/net/outcome';

describe('ServerClock', () => {
  it('extrapolates the last seen tick by elapsed time and adds one-way latency', () => {
    const c = new ServerClock();
    expect(c.estimate(1000, 0)).toBe(0);
    c.seen(30, 1000);
    expect(c.estimate(1000, 0)).toBe(30);
    expect(c.estimate(1000 + TICK_MS * 3, 0)).toBeCloseTo(33, 5);
    expect(c.estimate(1000, 100)).toBeCloseTo(31.5, 5); // 100 ms rtt = 50 ms one way = 1.5 ticks (30 Hz)
  });
  it('only moves forward on newer ticks', () => {
    const c = new ServerClock();
    c.seen(10, 0); c.seen(8, 500);
    expect(c.estimate(0, 0)).toBe(10);
  });
  it('before any tick, counts from the start anchor', () => {
    const c = new ServerClock();
    c.anchor(1000);
    expect(c.estimate(1000 + TICK_MS * 6, 0)).toBeCloseTo(6, 5);
  });
});

describe('TapAccumulator', () => {
  it('keeps a tap until a tickLocal call actually advanced the world', () => {
    const a = new TapAccumulator();
    expect(a.frame(Button.Attack)).toBe(Button.Attack);
    a.commit(false); // stalled
    expect(a.frame(0)).toBe(Button.Attack); // tap survives, key already released
    a.commit(true);
    expect(a.frame(Button.Left)).toBe(Button.Left);
  });
});

const fighter = (id: number, team: number, state: string) => ({ id, team, state, respawnAt: -1, def: { name: `F${id}` } });
const world = (fs: ReturnType<typeof fighter>[], over: boolean) => ({ fighters: fs, over }) as unknown as World;

describe('outcome', () => {
  it('is null while the match runs', () => {
    expect(outcomeOf(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko')], false))).toBeNull();
  });
  it('win names a surviving fighter', () => {
    expect(outcomeOf(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko')], true))).toEqual({ kind: 'win', text: 'F0 WINS' });
  });
  it('draw when nobody survives', () => {
    expect(outcomeOf(world([fighter(0, 0, 'ko'), fighter(1, 1, 'ko')], true))).toEqual({ kind: 'draw', text: 'DRAW' });
  });
  it('KoAnnouncer reports each KO once', () => {
    const k = new KoAnnouncer();
    expect(k.fresh(world([fighter(0, 0, 'idle'), fighter(1, 1, 'idle')], false))).toEqual([]);
    expect(k.fresh(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko')], false))).toEqual(['F1 KO']);
    expect(k.fresh(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko')], false))).toEqual([]);
  });
});
