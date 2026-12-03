import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import net from 'node:net';
import { Client, type Room } from '@colyseus/sdk';
import { Button, createRng, createWorld, addFighter, dataVersion, step, validateStage, DATA_MISMATCH_MESSAGE, type LobbyMsg } from '@bf/shared';
import { buildServer, type GameServer } from '../src/server';
import { loadGameData } from '../src/data';
import { botInput, createBotMind } from '../src/botAi';
import { marks } from '../src/tickstats';

const freePort = () => new Promise<number>((resolve, reject) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); });
  s.on('error', reject);
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 3000, what = 'condition') {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${what}`);
    await sleep(10);
  }
}

interface Probe { room: Room; msgs: Record<string, any[]>; last(type: string): any }
function probe(room: Room): Probe {
  const msgs: Record<string, any[]> = {};
  room.onMessage('*', (type: string | number, payload: any) => { (msgs[String(type)] ??= []).push(payload); });
  return { room, msgs, last: (t) => (msgs[t] ?? [])[(msgs[t] ?? []).length - 1] };
}

let server: GameServer, url: string;
const clients: Room[] = [];
const connect = async (fn: (c: Client) => Promise<Room>) => {
  const p = probe(await fn(new Client(url)));
  clients.push(p.room);
  return p;
};
const DATA_VERSION = (() => { const d = loadGameData(); return dataVersion(d.registry, d.stage); })();
const host = () => connect((c) => c.create('match', { dataVersion: DATA_VERSION }));
const guest = (code: string) => connect((c) => c.joinById(code, { dataVersion: DATA_VERSION }));

beforeAll(async () => {
  const port = await freePort();
  server = buildServer();
  await server.listen(port);
  url = `http://127.0.0.1:${port}`;
});
afterAll(async () => {
  await Promise.allSettled(clients.map((r) => r.leave()));
  await server.gracefullyShutdown(false);
});

async function startTwo() {
  const a = await host();
  const b = await guest(a.room.roomId);
  a.room.send('ready', { ready: true });
  b.room.send('ready', { ready: true });
  await until(() => a.last('lobby')?.seats.every((s: any) => s.ready) && a.last('lobby').seats.length === 2, 3000, 'both ready');
  a.room.send('begin', {});
  await until(() => !!a.last('start') && !!b.last('start'), 3000, 'start');
  return { a, b };
}

describe('MatchRoom', () => {
  it('host creates a room with a 4-letter code', async () => {
    const a = await host();
    expect(a.room.roomId).toMatch(/^[A-HJ-NP-Z]{4}$/);
    await until(() => !!a.last('lobby'), 2000, 'lobby');
    const lobby: LobbyMsg = a.last('lobby');
    expect(lobby.code).toBe(a.room.roomId);
    expect(lobby.seats).toHaveLength(1);
    expect(lobby.seats[0]).toMatchObject({ seat: 0, connected: true, ready: false });
  });

  it('second client joins by code and both see the lobby', async () => {
    const a = await host();
    const b = await guest(a.room.roomId);
    await until(() => a.last('lobby')?.seats.length === 2 && b.last('lobby')?.seats.length === 2, 2000, 'lobby of 2');
    expect(b.last('lobby').seats.map((s: any) => s.seat)).toEqual([0, 1]);
    b.room.send('pick', { defId: 'brakka' });
    b.room.send('team', { team: 1 });
    await until(() => a.last('lobby').seats[1].defId === 'brakka' && a.last('lobby').seats[1].team === 1, 2000, 'pick');
  });

  it('negotiates permessage-deflate (an 8-seat snapshot is ~70 KB of JSON; uncompressed it is ~60 KB/s per client)', async () => {
    const a = await host();
    expect((a.room.connection.transport as unknown as { ws: { extensions: string } }).ws.extensions).toContain('permessage-deflate');
  });

  it('9th client is rejected', async () => {
    const a = await host();
    for (let i = 0; i < 7; i++) await guest(a.room.roomId);
    await expect(new Client(url).joinById(a.room.roomId, { dataVersion: DATA_VERSION })).rejects.toBeDefined();
  });

  it('match starts when host begins with 2 ready', async () => {
    const a = await host();
    const b = await guest(a.room.roomId);
    a.room.send('begin', {});
    await sleep(150);
    expect(a.last('start')).toBeUndefined(); // nobody ready
    a.room.send('ready', { ready: true });
    b.room.send('ready', { ready: true });
    await until(() => a.last('lobby')?.seats.every((s: any) => s.ready), 2000, 'ready');
    b.room.send('begin', {}); // not host
    await sleep(150);
    expect(b.last('start')).toBeUndefined();
    a.room.send('begin', {});
    await until(() => !!a.last('start') && !!b.last('start'), 2000, 'start');
    expect(a.last('start')).toMatchObject({ stageId: 'training-yard', startTick: 0 });
    expect(a.last('start').seats).toHaveLength(2);
    expect(a.last('seat')).toEqual({ seat: 0 });
    expect(b.last('seat')).toEqual({ seat: 1 });
  });

  it('both clients receive TickInputs at ~30 Hz for 2 s', async () => {
    const { a, b } = await startTwo();
    const n0a = (a.msgs.tick ?? []).length, n0b = (b.msgs.tick ?? []).length;
    await sleep(2000);
    for (const [p, n0] of [[a, n0a], [b, n0b]] as const) {
      const ticks: number[] = (p.msgs.tick ?? []).map((t: any) => t.tick);
      const got = ticks.length - n0;
      expect(got).toBeGreaterThan(50);
      expect(got).toBeLessThan(75);
      ticks.forEach((t, i) => { if (i) expect(t).toBe(ticks[i - 1] + 1); });
    }
    expect((a.msgs.checksum ?? []).length).toBeGreaterThan(3);
    expect((a.msgs.snapshot ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it('client that disconnects and reconnects within 30 s gets MatchStart + snapshot and keeps its seat', async () => {
    const { a, b } = await startTwo();
    await until(() => (b.msgs.tick ?? []).length > 5, 2000, 'ticks');
    const token = b.room.reconnectionToken;
    await b.room.leave(false); // unconsented drop (the SDK's own auto-reconnect needs 5 s uptime, so reconnect by token)
    await until(() => a.last('lobby').seats[1].connected === false, 2000, 'seat marked disconnected');
    const before = Date.now();
    const b2 = probe(await new Client(url).reconnect(token));
    clients.push(b2.room);
    expect(marks.rejoinAt).not.toBeNull(); // netload reads this to time rejoin -> in sync
    expect(marks.rejoinAt!).toBeGreaterThanOrEqual(before);
    await until(() => !!b2.last('start') && !!b2.last('snapshot'), 3000, 'resync');
    expect(b2.last('seat')).toEqual({ seat: 1 });
    expect(b2.last('start').seats).toHaveLength(2);
    const snap = b2.last('snapshot');
    expect(snap.tick).toBeGreaterThan(0);
    expect(a.last('lobby').seats[1].connected).toBe(true);
    await until(() => (b2.msgs.tick ?? []).length > 3, 2000, 'ticks resume');
    expect(snap.tick).toBeLessThanOrEqual(b2.msgs.tick[0].tick);
  });

  it('inputs for past ticks are ignored', async () => {
    const { a } = await startTwo();
    await until(() => (a.msgs.tick ?? []).length > 10, 2000, 'ticks');
    const from = a.last('tick').tick;
    a.room.send('input', { fromTick: 1, frames: [Button.Attack, Button.Attack, Button.Attack] }); // long past
    a.room.send('input', { fromTick: from + 10, frames: [Button.Right] }); // control: future tick is honoured
    await until(() => (a.msgs.tick as any[]).some((t) => t.tick === from + 10), 2000, 'tick from+10');
    const after = (a.msgs.tick as any[]).filter((t) => t.tick > from);
    expect(after.find((t) => t.tick === from + 10).inputs[0]).toBe(Button.Right);
    expect(after.filter((t) => t.tick < from + 10).every((t) => t.inputs[0] === 0 && t.lateSeats.includes(0))).toBe(true);
  });

  it('a bot seat produces non-zero inputs', async () => {
    const a = await host();
    a.room.send('addBot', { defId: 'brakka' });
    await until(() => a.last('lobby')?.seats.length === 2, 2000, 'bot seat');
    expect(a.last('lobby').seats[1]).toMatchObject({ seat: 1, ready: true, connected: true, bot: true });
    a.room.send('ready', { ready: true });
    await until(() => a.last('lobby').seats[0].ready, 2000, 'ready');
    a.room.send('begin', {});
    await until(() => !!a.last('start'), 2000, 'start');
    await until(() => (a.msgs.tick ?? []).length > 60, 3000, '60 ticks');
    expect((a.msgs.tick as any[]).some((t) => t.inputs[1] !== 0)).toBe(true);
    expect((a.msgs.tick as any[]).every((t) => t.inputs[0] === 0)).toBe(true);
  });
});

describe('MatchRoom fixes', () => {
  it('rejects create and join when the client data hash differs or is missing, with a clear message', async () => {
    await expect(new Client(url).create('match', { dataVersion: DATA_VERSION + 1 })).rejects.toThrow(DATA_MISMATCH_MESSAGE);
    await expect(new Client(url).create('match', {})).rejects.toThrow(DATA_MISMATCH_MESSAGE);
    const a = await host();
    await expect(new Client(url).joinById(a.room.roomId, { dataVersion: DATA_VERSION ^ 1 })).rejects.toThrow(DATA_MISMATCH_MESSAGE);
    await guest(a.room.roomId); // the matching hash still joins
  });

  it('host is always a human: when the host leaves, the next human becomes host and can add a bot and begin', async () => {
    const a = await host();
    a.room.send('addBot', { defId: 'brakka' });
    await until(() => a.last('lobby')?.seats.length === 2, 2000, 'bot');
    const b = await guest(a.room.roomId);
    await until(() => b.last('lobby')?.seats.length === 3, 2000, 'guest in lobby');
    expect(b.last('lobby').host).toBe(0);
    await a.room.leave(true);
    await until(() => b.last('lobby')?.seats.length === 2, 2000, 'host gone');
    const lobby: LobbyMsg = b.last('lobby');
    const mySeat = b.last('seat').seat;
    expect(lobby.seats[mySeat].bot).toBe(false);
    expect(lobby.host).toBe(mySeat);
    b.room.send('addBot', {});
    await until(() => b.last('lobby').seats.length === 3, 2000, 'second bot added by new host');
    b.room.send('ready', { ready: true });
    await until(() => b.last('lobby').seats[mySeat].ready, 2000, 'ready');
    b.room.send('begin', {});
    await until(() => !!b.last('start'), 2000, 'new host begins');
  });

  it('a consented leave in a match zeroes the seat (the fighter goes idle)', async () => {
    const { a, b } = await startTwo();
    await until(() => (a.msgs.tick ?? []).length > 5, 2000, 'ticks');
    const from = a.last('tick').tick;
    b.room.send('input', { fromTick: from + 3, frames: Array(60).fill(Button.Right) });
    await until(() => (a.msgs.tick as any[]).some((t) => t.tick === from + 5 && t.inputs[1] === Button.Right), 2000, 'seat 1 input applied');
    await b.room.leave(true);
    await until(() => a.last('lobby').seats[1].connected === false, 2000, 'seat marked gone');
    const mark = a.last('tick').tick;
    await until(() => a.last('tick').tick > mark + 10, 2000, 'ticks after leave');
    const after = (a.msgs.tick as any[]).filter((t) => t.tick > mark + 2);
    expect(after.length).toBeGreaterThan(5);
    expect(after.every((t) => t.inputs[1] === 0)).toBe(true);
  });

  it('accepts inbound messages up to 64 KB (Colyseus defaults to 4 KB)', async () => {
    const a = await host();
    await until(() => !!a.last('lobby'), 2000, 'lobby');
    a.room.send('ready', { ready: true, pad: 'x'.repeat(20_000) });
    await until(() => a.last('lobby').seats[0].ready === true, 2000, 'a 20 KB message was handled, connection still open');
  });
});

describe('botAi', () => {
  const { registry, stage } = loadGameData();
  const mkWorld = () => {
    const w = createWorld(stage, 5);
    addFighter(w, registry.kael, 0, 0);
    addFighter(w, registry.brakka, 1, 1);
    return w;
  };
  const run = (seed: number, n: number) => {
    const w = mkWorld(); const mind = createBotMind(createRng(seed)); const out: number[] = [];
    for (let i = 0; i < n; i++) { const f = botInput(w, 1, mind); out.push(f); step(w, { 0: 0, 1: f }); }
    return out;
  };
  it('is deterministic for a seed and walks toward the enemy', () => {
    expect(run(3, 120)).toEqual(run(3, 120));
    expect(run(3, 1)[0] & Button.Left).toBe(Button.Left); // bot at x=1200 walks left toward x=400
  });
  it('attacks in range and fires a special about every 3 s', () => {
    const w = mkWorld(); w.fighters[1].x = w.fighters[0].x + 40; w.fighters[1].z = w.fighters[0].z;
    const mind = createBotMind(createRng(9));
    const frames: number[] = [];
    for (let i = 0; i < 400; i++) frames.push(botInput(w, 1, mind)); // world not stepped: pure of (world, seat, mind)
    expect(frames.some((f) => (f & Button.Attack) && !(f & Button.Defend))).toBe(true);
    const specials = frames.filter((f) => (f & Button.Defend) && (f & Button.Attack)).length;
    expect(specials).toBeGreaterThanOrEqual(3);
    expect(specials).toBeLessThanOrEqual(8);
  });
});

describe('data', () => {
  it('stage has 8 valid spawns inside bounds, first two unchanged', () => {
    const { stage, registry } = loadGameData();
    expect(validateStage(stage).ok).toBe(true);
    expect(stage.spawns).toHaveLength(8);
    expect(stage.spawns.slice(0, 2)).toEqual([{ x: 400, z: 110 }, { x: 1200, z: 110 }]);
    for (const s of stage.spawns) { expect(s.x).toBeGreaterThan(0); expect(s.x).toBeLessThan(stage.width); expect(s.z).toBeGreaterThanOrEqual(0); expect(s.z).toBeLessThanOrEqual(stage.depth); }
    expect(new Set(stage.spawns.map((s) => `${s.x},${s.z}`)).size).toBe(8);
    expect(Object.keys(registry).sort()).toContain('kael');
  });
});
