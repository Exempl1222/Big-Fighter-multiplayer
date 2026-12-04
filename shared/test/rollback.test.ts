import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, DEFAULT_INPUT_DELAY, LEAD_MARGIN_TICKS, RollbackClient, ServerMatch, snapshotWorld, validateCharacter,
  validateRig, validateStage,
  type CharacterDef, type CharacterRegistry, type ChecksumMsg, type ClientInput, type MatchStart, type SnapshotMsg,
  type TickInputs, type WorldSnapshot,
} from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rigR.value);
  if (!r.ok) throw new Error(`${name}: ${r.errors.join('\n')}`);
  return r.value;
};
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;
const kael = char('kael'), brakka = char('brakka');
const registry: CharacterRegistry = { [kael.id]: kael, [brakka.id]: brakka };
const start: MatchStart = {
  seed: 11, stageId: stage.id, startTick: 0,
  seats: [{ seat: 0, defId: kael.id, team: 0 }, { seat: 1, defId: brakka.id, team: 1 }],
};

type Down = { kind: 'inputs'; m: TickInputs } | { kind: 'sum'; m: ChecksumMsg } | { kind: 'snap'; m: SnapshotMsg };

/** In-memory link that delivers each message `delay` slots after it was sent, in send order. */
class Wire<T> {
  private q: { at: number; v: T }[] = [];
  constructor(readonly delay: number) {}
  send(now: number, v: T): void { this.q.push({ at: now + this.delay, v }); }
  take(now: number): T[] {
    const out = this.q.filter((e) => e.at <= now).map((e) => e.v);
    this.q = this.q.filter((e) => e.at > now);
    return out;
  }
}

interface Peer {
  c: RollbackClient; seat: number; up: Wire<ClientInput>; down: Wire<Down>;
  /** Input pressed while the present is at `presentTick`. */
  script: (presentTick: number) => number;
  /** undefined = exactly one tickLocal per slot; otherwise stepsFor(lastSeen + down.delay, rttMs). */
  rttMs?: number; lastSeen: number; rollbackResults: number[];
}

/** One server and any number of RollbackClients; seats without a client are fed on time by `direct`. */
class Harness {
  readonly server = new ServerMatch(start, stage, registry);
  readonly hist = new Map<number, WorldSnapshot>();
  readonly late = new Map<number, number[]>();
  readonly peers: Peer[] = [];
  slot = 0;
  constructor(public direct: Record<number, (tick: number) => number> = {}) {}

  join(seat: number, script: Peer['script'], o: { up?: number; down?: number; rttMs?: number; inputDelay?: number; maxRollback?: number } = {}): Peer {
    const p: Peer = {
      c: new RollbackClient(start, seat, stage, registry, { inputDelay: o.inputDelay, maxRollback: o.maxRollback }),
      seat, up: new Wire(o.up ?? 0), down: new Wire(o.down ?? 0), script, rttMs: o.rttMs, lastSeen: 0, rollbackResults: [],
    };
    this.peers.push(p);
    return p;
  }

  run(slots: number, after?: () => void): void {
    for (let i = 0; i < slots; i++) {
      this.slot++;
      const s = this.slot;
      for (const p of this.peers) {
        const n = p.rttMs === undefined ? 1 : p.c.stepsFor(p.lastSeen + p.down.delay, p.rttMs);
        for (let k = 0; k < n; k++) p.up.send(s, p.c.tickLocal(p.script(p.c.world.tick)));
      }
      for (const p of this.peers) for (const m of p.up.take(s)) this.server.receive(p.seat, m);
      const next = this.server.world.tick + 1;
      for (const [seat, f] of Object.entries(this.direct)) this.server.receive(Number(seat), { fromTick: next, frames: [f(next)] });
      const out = this.server.step();
      this.hist.set(out.inputs.tick, snapshotWorld(this.server.world));
      this.late.set(out.inputs.tick, out.inputs.lateSeats);
      for (const p of this.peers) {
        p.down.send(s, { kind: 'inputs', m: out.inputs });
        if (out.checksum) p.down.send(s, { kind: 'sum', m: out.checksum });
        if (out.snapshot) p.down.send(s, { kind: 'snap', m: out.snapshot });
      }
      for (const p of this.peers) {
        for (const d of p.down.take(s)) {
          if (d.kind === 'inputs') { p.c.onTickInputs(d.m); p.lastSeen = Math.max(p.lastSeen, d.m.tick); }
          else if (d.kind === 'sum') p.c.onChecksum(d.m);
          else { p.c.onSnapshot(d.m); p.lastSeen = Math.max(p.lastSeen, d.m.tick); }
        }
        p.rollbackResults.push(p.c.reconcile().rolledBack);
      }
      after?.();
    }
  }
}

const varied = (period: number) => (t: number) =>
  [0, Button.Right, Button.Right | Button.Attack, Button.Left, 0, Button.Jump, Button.Down | Button.Right][Math.floor(t / period) % 7];

describe('RollbackClient', () => {
  it('with zero latency the client world equals the server world every tick', () => {
    const h = new Harness();
    const a = h.join(0, varied(5));
    const b = h.join(1, varied(7));
    h.run(150, () => {
      const srv = snapshotWorld(h.server.world);
      for (const p of [a, b]) {
        expect(p.c.world.tick).toBe(h.server.world.tick);
        expect(p.c.confirmedTick).toBe(h.server.world.tick);
        expect(snapshotWorld(p.c.world)).toEqual(srv);
      }
    });
    expect(a.c.needsSnapshot).toBe(false);
  });

  it('a 6-tick-late remote input causes one rollback and ends equal to the server', () => {
    const h = new Harness({ 1: (t) => (t >= 40 ? Button.Left : 0) });
    const a = h.join(0, varied(5), { down: 6 });
    h.run(90, () => {
      if (a.c.confirmedTick > 0) expect(snapshotWorld(a.c.confirmedWorld)).toEqual(h.hist.get(a.c.confirmedTick));
    });
    expect(a.c.stats.rollbacks).toBe(1);
    expect(a.c.stats.maxDepth).toBeGreaterThanOrEqual(6);
    expect(a.c.stats.maxDepth).toBeLessThanOrEqual(7);
    expect(a.rollbackResults.filter((r) => r > 0)).toHaveLength(1);
    expect(a.c.world.tick).toBe(h.server.world.tick);
    expect(snapshotWorld(a.c.world)).toEqual(snapshotWorld(h.server.world));
  });

  it('no rollback when prediction was right', () => {
    const h = new Harness({ 1: () => Button.Defend });
    const a = h.join(0, varied(3), { down: 6 });
    h.run(7); // tick 1 arrives at slot 7 and reveals Defend: the one allowed correction of the initial "neutral" guess
    expect(a.c.stats.rollbacks).toBe(1);
    h.run(85);
    expect(a.c.stats.rollbacks).toBe(1);
    expect(a.rollbackResults.slice(7).every((r) => r === 0)).toBe(true);
    expect(snapshotWorld(a.c.world)).toEqual(snapshotWorld(h.server.world));
  });

  it('stall when more than maxRollback ahead', () => {
    const c = new RollbackClient(start, 0, stage, registry, { maxRollback: 15 });
    let msg: ClientInput = { fromTick: 0, frames: [] };
    for (let i = 0; i < 20; i++) msg = c.tickLocal(Button.Right);
    expect(c.world.tick).toBe(15);
    expect(c.confirmedTick).toBe(0);
    // still sending: the latest frame is for world.tick + 1 + inputDelay
    expect(msg.fromTick + msg.frames.length - 1).toBe(15 + 1 + DEFAULT_INPUT_DELAY);
    expect(msg.frames.length).toBeLessThanOrEqual(8);
    for (let t = 1; t <= 5; t++) c.onTickInputs({ tick: t, inputs: [t === 1 ? 0 : Button.Right, 0], lateSeats: [] });
    c.reconcile();
    expect(c.confirmedTick).toBe(5);
    for (let i = 0; i < 10; i++) c.tickLocal(Button.Right);
    expect(c.world.tick).toBe(20);
  });

  it('two local seats: both are predicted from local input and match a server that got the same inputs', () => {
    const start3: MatchStart = { ...start, seats: [...start.seats, { seat: 2, defId: kael.id, team: 1 }] };
    const c = new RollbackClient(start3, [2, 0], stage, registry, { inputDelay: 0 });
    const server = new ServerMatch(start3, stage, registry);
    for (let i = 0; i < 40; i++) {
      const [m2, m0] = c.tickLocals([i < 20 ? Button.Left : Button.Attack, Button.Right]);
      expect(m2!.fromTick).toBe(m0!.fromTick);
      server.receive(2, m2!);
      server.receive(0, m0!);
      c.onTickInputs(server.step().inputs);
      c.reconcile();
    }
    expect(c.stats.rollbacks).toBe(0); // both local seats were predicted exactly; the idle remote seat repeats 0
    expect(snapshotWorld(c.world)).toEqual(snapshotWorld(server.world));
    expect(() => new RollbackClient(start, [0, 0], stage, registry)).toThrow();
    expect(() => new RollbackClient(start, [0, 5], stage, registry)).toThrow();
  });

  it('the default maxRollback is 20 ticks', () => {
    const c = new RollbackClient(start, 0, stage, registry);
    for (let i = 0; i < 30; i++) c.tickLocal(Button.Right);
    expect(c.world.tick).toBe(20);
  });

  it('stepsFor converges the lead to ceil(rtt/2) + 2 ticks within 2 s and lateSeats stops listing me', () => {
    const c = new RollbackClient(start, 0, stage, registry);
    expect(c.stepsFor(0, 0)).toBe(2); // target 2, at 0
    expect(c.stepsFor(-1, 0)).toBe(1); // target 1
    expect(c.stepsFor(-3, 0)).toBe(1); // target -1: ahead by 1 is within the band
    expect(c.stepsFor(-4, 0)).toBe(0); // target -2: ahead by 2
    expect(c.stepsFor(-5, 200)).toBe(1); // target -5 + 3 + 2 = 0
    const h = new Harness({ 1: () => 0 });
    const a = h.join(0, varied(4), { up: 3, down: 3, rttMs: 200 });
    const want = Math.ceil(100 / (1000 / 30)) + LEAD_MARGIN_TICKS; // 3 + 2
    h.run(60);
    const leads: number[] = [];
    h.run(30, () => leads.push(a.c.world.tick - h.server.world.tick));
    for (const l of leads) expect(Math.abs(l - want)).toBeLessThanOrEqual(1);
    for (let t = h.server.world.tick - 40; t <= h.server.world.tick; t++) expect(h.late.get(t)).not.toContain(0);
    expect(snapshotWorld(a.c.confirmedWorld)).toEqual(h.hist.get(a.c.confirmedTick));
  });

  it('inputDelay 2 applies my input two ticks later and causes fewer rollbacks than inputDelay 0 under the same latent remote inputs', () => {
    const c = new RollbackClient(start, 0, stage, registry, { inputDelay: 2 });
    const m = c.tickLocal(Button.Attack);
    expect(m.fromTick + m.frames.length - 1).toBe(3);
    expect(m.frames[m.frames.length - 1]).toBe(Button.Attack);
    expect(c.world.fighters[0].input.held(Button.Attack)).toBe(false);
    c.tickLocal(0);
    expect(c.world.fighters[0].input.held(Button.Attack)).toBe(false);
    c.tickLocal(0);
    expect(c.world.tick).toBe(3);
    expect(c.world.fighters[0].input.held(Button.Attack)).toBe(true);

    const remote = (t: number) => (Math.floor(t / 25) % 2 ? Button.Left : 0);
    const runWith = (inputDelay: number) => {
      const h = new Harness({ 1: remote });
      const a = h.join(0, varied(4), { up: 1, down: 3, inputDelay });
      h.run(120);
      return { rollbacks: a.c.stats.rollbacks, h, a };
    };
    const d0 = runWith(0), d2 = runWith(2);
    expect(d2.rollbacks).toBeLessThan(d0.rollbacks);
    for (let t = 4; t <= 120; t++) expect(d2.h.late.get(t)).not.toContain(0);
    for (const r of [d0, d2]) expect(snapshotWorld(r.a.c.confirmedWorld)).toEqual(r.h.hist.get(r.a.c.confirmedTick));
  });

  it('checksum mismatch (injected drift: nudge a fighter\'s x by 0.001) sets needsSnapshot and the next snapshot repairs it', () => {
    const h = new Harness({ 1: () => 0 });
    const a = h.join(0, () => 0);
    h.run(12);
    expect(a.c.needsSnapshot).toBe(false);
    a.c.confirmedWorld.fighters[1].x += 0.001; // stands in for a cross-engine float divergence
    a.c.world.fighters[1].x += 0.001;
    h.run(8); // tick 20 checksum
    expect(a.c.needsSnapshot).toBe(true);
    expect(a.c.stats.mismatches).toBe(1);
    h.run(9); // tick 29: still diverged
    expect(snapshotWorld(a.c.world)).not.toEqual(snapshotWorld(h.server.world));
    h.run(1); // tick 30 snapshot
    expect(a.c.needsSnapshot).toBe(false);
    expect(snapshotWorld(a.c.world)).toEqual(snapshotWorld(h.server.world));
    h.run(15);
    expect(a.c.stats.mismatches).toBe(1);
    expect(snapshotWorld(a.c.world)).toEqual(snapshotWorld(h.server.world));
  });

  it('reconnect: a fresh RollbackClient from MatchStart + snapshot converges within 30 ticks', () => {
    const h = new Harness({ 1: varied(6) });
    const a = h.join(0, varied(5), { up: 2, down: 2, rttMs: 133 });
    h.run(45);
    delete h.direct[1];
    const b = h.join(1, varied(6), { up: 2, down: 2, rttMs: 133 });
    b.down.send(h.slot, { kind: 'snap', m: h.server.snapshot() }); // what the room sends on (re)join
    h.run(30);
    const want = Math.ceil(133 / 2 / (1000 / 30)) + LEAD_MARGIN_TICKS;
    expect(b.c.needsSnapshot).toBe(false);
    expect(b.c.confirmedTick).toBeGreaterThan(70);
    expect(snapshotWorld(b.c.confirmedWorld)).toEqual(h.hist.get(b.c.confirmedTick));
    expect(Math.abs(b.c.world.tick - h.server.world.tick - want)).toBeLessThanOrEqual(1);
    for (let t = h.server.world.tick - 5; t <= h.server.world.tick; t++) expect(h.late.get(t)).not.toContain(1);
    expect(snapshotWorld(a.c.confirmedWorld)).toEqual(h.hist.get(a.c.confirmedTick));
  });
});
