import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, RollbackClient, ServerMatch, TICK_HZ, checksumWorld, createRng, validateCharacter, validateRig, validateStage,
  type CharacterDef, type CharacterRegistry, type ClientInput, type MatchStart, type Rng, type TickInputs,
  type ChecksumMsg, type SnapshotMsg,
} from '../src';
import { NetSim } from './netsim';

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
  seed: 5, stageId: stage.id, startTick: 0,
  seats: [
    { seat: 0, defId: kael.id, team: 0 }, { seat: 1, defId: brakka.id, team: 1 },
    { seat: 2, defId: kael.id, team: 0 }, { seat: 3, defId: brakka.id, team: 1 },
  ],
};

const LATENCY = 150, JITTER = 30, LOSS = 0.02;
const MS_PER_TICK = 1000 / TICK_HZ;

/** Seeded input generator: holds a bit set for 2-12 ticks, and 20% of the time plays a command (D>A, D>J, F>A ...). */
function inputGen(rng: Rng): () => number {
  const dirs = [0, Button.Left, Button.Right, Button.Up, Button.Down, Button.Right | Button.Up, Button.Left | Button.Down];
  const acts = [0, 0, Button.Attack, Button.Jump, Button.Defend];
  const queue: number[] = [];
  return () => {
    if (queue.length === 0) {
      const r = rng.next();
      const hold = 2 + Math.floor(rng.next() * 11);
      if (r < 0.2) {
        // Defend press, then a direction press (Left|Right = forward whichever way the fighter faces), then Attack/Jump press
        const dir = [Button.Up, Button.Down, Button.Left | Button.Right][Math.floor(rng.next() * 3)];
        const act = [Button.Attack, Button.Jump][Math.floor(rng.next() * 2)];
        queue.push(Button.Defend, Button.Defend | dir, dir | act, 0);
      } else {
        const f = dirs[Math.floor(rng.next() * dirs.length)] | acts[Math.floor(rng.next() * acts.length)];
        for (let i = 0; i < hold; i++) queue.push(f);
      }
    }
    return queue.shift()!;
  };
}

type Down = { kind: 'inputs'; m: TickInputs } | { kind: 'sum'; m: ChecksumMsg } | { kind: 'snap'; m: SnapshotMsg };

/** checkEvery 1 = compare the confirmed checksum at every confirmed tick (checksumWorld is JSON-heavy, so the 0/2 delay runs sample). */
function soak(inputDelay: number, ticks: number, checkEvery: number) {
  const up = new NetSim({ latencyMs: LATENCY, jitterMs: JITTER, loss: LOSS, seed: 101 });
    const server = new ServerMatch(start, stage, registry);
  const serverSums = new Map<number, number>();
  const clients = start.seats.map((s, i) => ({
    seat: s.seat, c: new RollbackClient(start, s.seat, stage, registry, { inputDelay }),
    down: new NetSim({ latencyMs: LATENCY, jitterMs: JITTER, loss: LOSS, seed: 202 + i }), gen: inputGen(createRng(1000 + i)), lastSeen: 0, nextAt: i * 7, checked: 0, compared: 0, bad: 0, resim: 0,
  }));
  const rtt = 2 * LATENCY;
  const oneWayTicks = Math.round((LATENCY * TICK_HZ) / 1000);
  const prevMp = server.world.fighters.map((f) => f.mp);
  let specials = 0; // fighters spending MP = a special move started
  let nextServer = 0, ms = 0;
  while (server.world.tick < ticks) {
    for (const cl of clients) {
      if (ms < cl.nextAt) continue;
      cl.nextAt += MS_PER_TICK;
      const n = cl.c.stepsFor(cl.lastSeen + oneWayTicks, rtt);
      for (let k = 0; k < n; k++) {
        const msg = cl.c.tickLocal(cl.gen());
        // client->server: lossy; inputs are redundant by design
        up.send(ms, (m: ClientInput) => server.receive(cl.seat, m), msg);
      }
    }
    if (ms >= nextServer) {
      nextServer += MS_PER_TICK;
      const out = server.step();
      server.world.fighters.forEach((f, i) => { if (f.mp < prevMp[i]) specials++; prevMp[i] = f.mp; });
      if (out.inputs.tick % checkEvery === 0) serverSums.set(out.inputs.tick, checksumWorld(server.world));
      for (const cl of clients) {
        const deliver = (d: Down) => {
          if (d.kind === 'inputs') { cl.c.onTickInputs(d.m); cl.lastSeen = Math.max(cl.lastSeen, d.m.tick); }
          else if (d.kind === 'sum') cl.c.onChecksum(d.m);
          else { cl.c.onSnapshot(d.m); cl.lastSeen = Math.max(cl.lastSeen, d.m.tick); }
          // confirmed state vs the server's, at every tick the server recorded a checksum for
          const t = cl.c.confirmedTick;
          const want = serverSums.get(t);
          if (d.kind !== 'sum' && want !== undefined && t > cl.checked) {
            cl.checked = t;
            cl.compared++;
            if (checksumWorld(cl.c.confirmedWorld) !== want) cl.bad++;
          }
        };
        // server->client: reliable ordered (WebSocket/TCP, as Colyseus)
        cl.down.send(ms, deliver, { kind: 'inputs', m: out.inputs } as Down, { reliable: true, to: cl });
        if (out.checksum) cl.down.send(ms, deliver, { kind: 'sum', m: out.checksum } as Down, { reliable: true, to: cl });
        if (out.snapshot) cl.down.send(ms, deliver, { kind: 'snap', m: out.snapshot } as Down, { reliable: true, to: cl });
      }
    }
    ms++;
    up.advance(ms);
    for (const cl of clients) {
      cl.down.advance(ms);
      const { rolledBack } = cl.c.reconcile();
      if (rolledBack > 0) cl.resim += rolledBack;
    }
  }
  const seconds = ticks / TICK_HZ;
  return {
    clients, server, ms, specials, checkEvery,
    rollbacksPerSec: clients.reduce((a, cl) => a + cl.c.stats.rollbacks, 0) / clients.length / seconds,
    resimPerSec: clients.reduce((a, cl) => a + cl.resim, 0) / clients.length / seconds,
    meanDepth: clients.reduce((a, cl) => a + cl.resim, 0) / Math.max(1, clients.reduce((a, cl) => a + cl.c.stats.rollbacks, 0)),
  };
}

describe('4-client soak at 150 ms +- 30 ms, 2% loss', () => {
  it('converges with the server and stays within rollback budgets', () => {
    const t0 = Date.now();
    const results: Record<number, ReturnType<typeof soak>> = {};
    for (const d of [1, 0, 2]) results[d] = soak(d, 1800, d === 1 ? 1 : 10);
    const fmt = (d: number) => `inputDelay${d}: rollbacks/s=${results[d].rollbacksPerSec.toFixed(2)} resimTicks/s=${results[d].resimPerSec.toFixed(1)} meanDepth=${results[d].meanDepth.toFixed(2)}`;
    // eslint-disable-next-line no-console
    console.log(`soak (mean per client) ${fmt(0)} | ${fmt(1)} | ${fmt(2)} | runtimeMs=${Date.now() - t0}`);
    for (const res of Object.values(results)) {
      expect(res.specials, 'specials (MP spends) happened').toBeGreaterThan(0);
      for (const cl of res.clients) {
        const floor = res.checkEvery === 1 ? 1800 * 0.8 : (1800 * 0.8) / 10;
        expect(cl.compared, `seat ${cl.seat} compared checksums`).toBeGreaterThan(floor);
        expect(cl.bad, `seat ${cl.seat} checksum mismatches`).toBe(0);
        expect(cl.c.stats.maxDepth).toBeLessThanOrEqual(15);
        expect(cl.c.stats.mismatches).toBeLessThanOrEqual(2);
        expect(cl.c.confirmedTick).toBeGreaterThan(1700);
      }
      expect(res.clients.some((cl) => cl.c.stats.rollbacks > 0)).toBe(true);
    }
  }, 60000);
});
