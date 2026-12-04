import { describe, expect, it } from 'vitest';
import { CLASSIC_RULES, type World } from '@bf/shared';
import { MatchSession, type NetMsg, type RollbackLike } from '../src/net/session';

type FW = { id: number; team: number; state: string; x: number; y: number; z: number; respawnAt: number; stats: { falls: number }; def: { name: string } };
/** One-life fighter: 'ko' means out, with one fall. */
const fw = (id: number, state: string, x = 0): FW =>
  ({ id, team: id, state, x, y: 0, z: 0, respawnAt: -1, stats: { falls: state === 'ko' ? 1 : 0 }, def: { name: `F${id}` } });
const world = (tick: number, fs: FW[], over = false, events: unknown[] = []) => ({ tick, fighters: fs, over, events, result: null, rules: CLASSIC_RULES }) as unknown as World;

class FakeRb implements RollbackLike {
  next: World | null = null;
  constructor(public world: World, public confirmedWorld: World) {}
  get confirmedTick() { return this.confirmedWorld.tick; }
  onTickInputs() {}
  onChecksum() {}
  onSnapshot() {}
  reconcile() { if (this.next) { this.world = this.next; this.next = null; } }
}
const tick = (t: number): NetMsg => ({ type: 'tick', payload: { tick: t, inputs: [0, 0], lateSeats: [] } });
const snap = (t: number): NetMsg => ({ type: 'snapshot', payload: { tick: t, snap: {} as never } });

describe('MatchSession', () => {
  it('a predicted KO that a rollback undoes never produces a KO toast or outcome', () => {
    const rb = new FakeRb(world(5, [fw(0, 'idle'), fw(1, 'ko')], true), world(3, [fw(0, 'idle'), fw(1, 'idle')]));
    const s = new MatchSession(() => rb);
    let out = s.process([tick(4)]);
    expect(out.kos).toEqual([]);
    expect(out.outcome).toBeNull();
    rb.next = world(5, [fw(0, 'idle'), fw(1, 'idle')]); // rollback: the KO did not happen
    out = s.process([tick(5)]);
    expect(out.kos).toEqual([]);
    expect(out.outcome).toBeNull();
    expect(s.isEnded).toBe(false);
  });

  it('a confirmed KO produces the toast and outcome exactly once', () => {
    const rb = new FakeRb(world(5, [fw(0, 'idle'), fw(1, 'idle')]), world(3, [fw(0, 'idle'), fw(1, 'idle')]));
    const s = new MatchSession(() => rb);
    s.process([tick(4)]);
    rb.confirmedWorld = world(6, [fw(0, 'idle'), fw(1, 'ko')], true);
    let out = s.process([tick(6)]);
    expect(out.kos).toEqual(['F1 KO']);
    expect(out.outcome).toEqual({ kind: 'win', text: 'F0 WINS' });
    out = s.process([tick(7)]);
    expect(out.kos).toEqual([]);
    expect(out.outcome).toBeNull();
  });

  it('after a resync the smoother gets no spawn -> snapshot offset, but a normal correction does', () => {
    const spawn = world(0, [fw(0, 'idle', 100)]);
    const adopted = world(90, [fw(0, 'idle', 150)]);
    let made = 0;
    const fresh = new FakeRb(spawn, spawn);
    fresh.next = adopted;
    const old = new FakeRb(world(80, [fw(0, 'idle', 490)]), world(78, [fw(0, 'idle', 480)]));
    const s = new MatchSession(() => (made++ === 0 ? old : fresh));
    s.beginResync();
    expect(s.process([tick(81)]).seenTicks).toEqual([]); // dropped while resyncing
    s.process([snap(90)]);
    expect(s.rb).toBe(fresh);
    expect(s.smoother.offset('0')).toEqual({ dx: 0, dy: 0, dz: 0 });

    fresh.next = world(91, [fw(0, 'idle', 160)]); // ordinary rollback correction: 150 -> 160
    s.process([tick(91)]);
    expect(s.smoother.offset('0').dx).toBe(150 - 160);
  });

  it('counts rebuilds and re-simulated ticks (present rebuilt from the confirmed state), not plain steps', () => {
    const rb = new FakeRb(world(20, [fw(0, 'idle'), fw(1, 'idle')]), world(8, [fw(0, 'idle'), fw(1, 'idle')]));
    const s = new MatchSession(() => rb);
    s.process([tick(9)]);
    expect(s.counters).toEqual({ rebuilds: 0, resimTicks: 0 });
    rb.next = world(21, [fw(0, 'idle'), fw(1, 'idle')]); // rebuilt: confirmed 8 -> present 21
    s.process([tick(10)]);
    expect(s.counters).toEqual({ rebuilds: 1, resimTicks: 13 });
  });
});
