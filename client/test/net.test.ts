import { describe, expect, it } from 'vitest';
import { Button, CLASSIC_RULES, TICK_MS, type World } from '@bf/shared';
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

const fighter = (id: number, team: number, state: string, falls = state === 'ko' ? 1 : 0, respawnAt = -1) =>
  ({ id, team, state, respawnAt, stats: { falls }, def: { name: `F${id}` } });
const world = (fs: ReturnType<typeof fighter>[], over: boolean, extra: Partial<World> = {}) =>
  ({ fighters: fs, over, result: null, rules: CLASSIC_RULES, ...extra }) as unknown as World;
const result = (winnerTeam: number | null, reason: 'last-team' | 'time' | 'draw') => ({ endTick: 1, reason, winnerTeam, standings: [], fighters: [] });

describe('outcome', () => {
  it('is null while the match runs', () => {
    expect(outcomeOf(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko')], false))).toBeNull();
  });
  it('win names the winning fighter (ffa) or team colour (teams) from the result', () => {
    expect(outcomeOf(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko')], true, { result: result(0, 'last-team') })))
      .toEqual({ kind: 'win', text: 'F0 WINS' });
    expect(outcomeOf(world([fighter(0, 1, 'idle'), fighter(1, 0, 'ko')], true, { result: result(1, 'last-team'), rules: { ...CLASSIC_RULES, mode: 'teams' } })))
      .toEqual({ kind: 'win', text: 'SKY TEAM WINS' });
  });
  it('time-out says so, and a shared first place is a draw', () => {
    expect(outcomeOf(world([fighter(0, 0, 'idle'), fighter(1, 1, 'idle')], true, { result: result(1, 'time') })))
      .toEqual({ kind: 'win', text: 'TIME! F1 WINS' });
    expect(outcomeOf(world([fighter(0, 0, 'idle'), fighter(1, 1, 'idle')], true, { result: result(null, 'time') })))
      .toEqual({ kind: 'draw', text: 'TIME! DRAW' });
    expect(outcomeOf(world([fighter(0, 0, 'ko'), fighter(1, 1, 'ko')], true, { result: result(null, 'draw') })))
      .toEqual({ kind: 'draw', text: 'DRAW' });
  });
  it('a world without a result falls back to the last team standing', () => {
    expect(outcomeOf(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko')], true))).toEqual({ kind: 'win', text: 'F0 WINS' });
    expect(outcomeOf(world([fighter(0, 0, 'ko'), fighter(1, 1, 'ko')], true))).toEqual({ kind: 'draw', text: 'DRAW' });
  });
  it('KoAnnouncer reports each lost stock once and the final KO distinctly', () => {
    const k = new KoAnnouncer();
    expect(k.fresh(world([fighter(0, 0, 'idle'), fighter(1, 1, 'idle')], false))).toEqual([]);
    expect(k.fresh(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko', 1, 90)], false))).toEqual(['F1 -1']);
    expect(k.fresh(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko', 1, 90)], false))).toEqual([]);
    expect(k.fresh(world([fighter(0, 0, 'idle'), fighter(1, 1, 'idle', 1)], false))).toEqual([]); // respawned
    expect(k.fresh(world([fighter(0, 0, 'idle'), fighter(1, 1, 'ko', 2)], false))).toEqual(['F1 KO']);
  });
});
