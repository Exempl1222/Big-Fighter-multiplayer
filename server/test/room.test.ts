import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import net from 'node:net';
import { Client, type Room } from '@colyseus/sdk';
import { Button, DEFAULT_RULES, boutSides, champion, isBeaten, type BracketMsg, ServerMatch, botInput, createBotMind, createRng, createWorld, addFighter, step, validateStage, DATA_MISMATCH_MESSAGE, type LobbyMsg, type MatchStart, type ResultsMsg } from '@bf/shared';
import { buildServer, type GameServer } from '../src/server';
import { gameDataVersion, loadGameData, stageById } from '../src/data';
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
const DATA_VERSION = gameDataVersion(loadGameData());
/** The default stage (the single stage before multi-stage support; these tests were written against it). */
const yard = () => { const d = loadGameData(); return { registry: d.registry, stage: stageById(d, 'training-yard') }; };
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
    expect(a.last('seat')).toEqual({ seat: 0, seats: [0] });
    expect(b.last('seat')).toEqual({ seat: 1, seats: [1] });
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
    expect(b2.last('seat')).toEqual({ seat: 1, seats: [1] });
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

describe('MatchRoom couch co-op (two players per connection)', () => {
  it('2 + 2: each machine adds a second local seat, picks and readies it, and drives it with local=1 inputs', async () => {
    const a = await host();
    const b = await guest(a.room.roomId);
    a.room.send('addLocal', { defId: 'brakka' });
    b.room.send('addLocal', {});
    await until(() => a.last('lobby')?.seats.length === 4 && b.last('seat')?.seats.length === 2, 2000, 'four seats');
    expect(a.last('seat').seats).toHaveLength(2);
    const [a0, a1] = a.last('seat').seats as number[];
    const [b0, b1] = b.last('seat').seats as number[];
    expect(new Set([a0, a1, b0, b1]).size).toBe(4);
    expect(a.last('lobby').seats[a1!]).toMatchObject({ defId: 'brakka', bot: false, ready: false });
    a.room.send('addLocal', {}); // a third local seat is refused
    a.room.send('pick', { defId: 'kael', local: 1 });
    a.room.send('preset', { preset: 'two-teams' });
    await until(() => a.last('lobby').seats[a1!].defId === 'kael' && a.last('lobby').rules.mode === 'teams', 2000, 'pick + teams');
    for (const p of [a, b]) for (const local of [0, 1]) p.room.send('ready', { ready: true, local });
    await until(() => a.last('lobby').seats.every((s: any) => s.ready), 2000, 'all ready');
    expect(a.last('lobby').seats).toHaveLength(4);
    a.room.send('begin', {});
    await until(() => !!a.last('start') && !!b.last('start'), 2000, 'start');
    expect(a.last('start').seats).toHaveLength(4);
    await until(() => (a.msgs.tick ?? []).length > 5, 2000, 'ticks');
    const from = a.last('tick').tick;
    b.room.send('input', { fromTick: from + 10, frames: [Button.Right], local: 1 });
    b.room.send('input', { fromTick: from + 10, frames: [Button.Left] });
    await until(() => (a.msgs.tick as any[]).some((t) => t.tick === from + 10), 2000, 'tick from+10');
    const t = (a.msgs.tick as any[]).find((x) => x.tick === from + 10);
    expect(t.inputs[b1!]).toBe(Button.Right);
    expect(t.inputs[b0!]).toBe(Button.Left);
    // leaving mid-match hands both of b's seats to bots
    await b.room.leave(true);
    await until(() => a.last('lobby').seats[b0!].bot && a.last('lobby').seats[b1!].bot, 2000, 'both seats taken over');
  });

  it('removeLocal drops the second seat in the lobby; leaving the lobby drops both', async () => {
    const a = await host();
    const b = await guest(a.room.roomId);
    b.room.send('addLocal', {});
    await until(() => a.last('lobby')?.seats.length === 3, 2000, 'three seats');
    b.room.send('removeLocal', {});
    await until(() => a.last('lobby').seats.length === 2 && b.last('seat').seats.length === 1, 2000, 'back to two');
    b.room.send('addLocal', {});
    await until(() => a.last('lobby').seats.length === 3, 2000, 'three again');
    await b.room.leave(true);
    await until(() => a.last('lobby').seats.length === 1, 2000, 'b gone with both seats');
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

  it('a consented leave in a match hands the seat to a bot (decision A7)', async () => {
    const { a, b } = await startTwo();
    await until(() => (a.msgs.tick ?? []).length > 5, 2000, 'ticks');
    await b.room.leave(true);
    await until(() => a.last('lobby').seats[1].bot === true, 2000, 'seat taken over');
    expect(a.last('lobby').seats[1]).toMatchObject({ connected: false, bot: true, name: 'P2 (bot)' });
    const mark = a.last('tick').tick;
    await until(() => (a.msgs.tick as any[]).some((t) => t.tick > mark && t.inputs[1] !== 0), 3000, 'bot drives seat 1');
  });

  it('accepts inbound messages up to 64 KB (Colyseus defaults to 4 KB)', async () => {
    const a = await host();
    await until(() => !!a.last('lobby'), 2000, 'lobby');
    a.room.send('ready', { ready: true, pad: 'x'.repeat(20_000) });
    await until(() => a.last('lobby').seats[0].ready === true, 2000, 'a 20 KB message was handled, connection still open');
  });
});

describe('arena lobby', () => {
  const lobbyOf = (p: Probe): LobbyMsg => p.last('lobby');

  it('lobby carries default rules, difficulty and phase', async () => {
    const a = await host();
    await until(() => !!a.last('lobby'), 2000, 'lobby');
    expect(lobbyOf(a)).toMatchObject({ rules: DEFAULT_RULES, botDifficulty: 'normal', phase: 'lobby' });
  });

  it('ignores a pick that is not a roster id, including names every object has', async () => {
    const a = await host();
    await until(() => lobbyOf(a)?.seats.length === 1, 2000, 'lobby');
    const before = lobbyOf(a).seats[0]!.defId;
    for (const defId of ['constructor', 'toString', '__proto__', 'nobody', 7]) a.room.send('pick', { defId });
    a.room.send('addLocal', { defId: 'constructor' });
    await until(() => lobbyOf(a).seats.length === 2, 2000, 'second seat');
    expect(lobbyOf(a).seats.map((s) => s.defId)).toEqual([before, 'kael']);
  });

  it('only the host changes rules, fills bots or sets difficulty; rules are clamped', async () => {
    const a = await host();
    const b = await guest(a.room.roomId);
    await until(() => lobbyOf(b)?.seats.length === 2, 2000, 'two seats');
    b.room.send('rules', { rules: { stocks: 5 } });
    b.room.send('fill', {});
    b.room.send('botDifficulty', { difficulty: 'hard' });
    await sleep(150);
    expect(lobbyOf(b)).toMatchObject({ rules: { stocks: 3 }, botDifficulty: 'normal' });
    expect(lobbyOf(b).seats).toHaveLength(2);
    a.room.send('rules', { rules: { stocks: 99, timeLimitTicks: 5, stageId: 'nowhere', mode: 'bogus' } });
    a.room.send('botDifficulty', { difficulty: 'hard' });
    a.room.send('fill', {});
    await until(() => lobbyOf(b).seats.length === 8 && lobbyOf(b).botDifficulty === 'hard', 2000, 'host changes');
    expect(lobbyOf(b).rules).toEqual({ ...DEFAULT_RULES, stocks: 9, timeLimitTicks: 1800 });
    expect(lobbyOf(b).seats.slice(2).every((s) => s.bot && s.ready)).toBe(true);
    expect(lobbyOf(b).seats.map((s) => s.team)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('the host sets a bot\'s fighter and can randomize every bot; guests cannot; humans are never changed', async () => {
    const a = await host();
    const b = await guest(a.room.roomId);
    await until(() => lobbyOf(a)?.seats.length === 2, 2000, 'two seats');
    a.room.send('addBot', {});
    a.room.send('addBot', {});
    await until(() => lobbyOf(a).seats.length === 4, 2000, 'two bots');
    const ids = Object.keys(loadGameData().registry);
    expect(lobbyOf(a).seats.slice(2).every((s: any) => ids.includes(s.defId))).toBe(true);
    a.room.send('botPick', { seat: 2, defId: 'wren' });
    a.room.send('botPick', { seat: 3, defId: 'tide' });
    a.room.send('botPick', { seat: 1, defId: 'wren' }); // a human seat: ignored
    a.room.send('botPick', { seat: 2, defId: 'nobody' }); // unknown fighter: ignored
    await until(() => lobbyOf(b).seats[2].defId === 'wren' && lobbyOf(b).seats[3].defId === 'tide', 2000, 'bot picks');
    b.room.send('botPick', { seat: 2, defId: 'pyra' }); // guest: ignored
    b.room.send('randomBots', {});
    await sleep(150);
    expect(lobbyOf(b).seats.map((s: any) => s.defId).slice(1)).toEqual(['kael', 'wren', 'tide']);
    a.room.send('randomBots', {});
    a.room.send('fill', {});
    await until(() => lobbyOf(a).seats.length === 8, 2000, 'filled');
    const bots = lobbyOf(a).seats.filter((s: any) => s.bot).map((s: any) => s.defId);
    expect(bots.every((d: string) => ids.includes(d))).toBe(true);
    expect(new Set(bots).size).toBeGreaterThan(1); // six random bots all on one fighter: (1/10)^5
    expect(lobbyOf(a).seats[1].defId).toBe('kael');
  });

  it('the host picks the stage (or Random); the match gets a concrete stage, the lobby keeps the choice', async () => {
    const a = await host();
    a.room.send('fill', {});
    a.room.send('ready', { ready: true });
    a.room.send('rules', { rules: { stageId: 'harbour-docks', stocks: 1 } });
    await until(() => lobbyOf(a)?.rules.stageId === 'harbour-docks' && lobbyOf(a).seats.length === 8, 2000, 'stage set');
    a.room.send('rules', { rules: { stageId: 'random' } });
    await until(() => lobbyOf(a).rules.stageId === 'random', 2000, 'random set');
    a.room.send('ready', { ready: true });
    await until(() => lobbyOf(a).seats.every((s) => s.ready), 2000, 'ready');
    a.room.send('begin', {});
    await until(() => !!a.last('start'), 2000, 'start');
    const start: MatchStart = a.last('start');
    expect(loadGameData().stages.map((s) => s.id)).toContain(start.stageId);
    expect(start.rules!.stageId).toBe(start.stageId);
  });

  it('presets assign teams; a one-team match cannot begin; teams reach MatchStart with the rules', async () => {
    const a = await host();
    a.room.send('fill', {});
    a.room.send('preset', { preset: 'four-teams' });
    await until(() => lobbyOf(a)?.rules.mode === 'teams' && lobbyOf(a).seats.length === 8, 2000, 'preset');
    expect(lobbyOf(a).seats.map((s) => s.team)).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    a.room.send('preset', { preset: 'two-teams' });
    await until(() => lobbyOf(a).seats[2]!.team === 0, 2000, 'two teams');
    // everybody onto team 0 is impossible for bots from here, so check the rule with a 2-seat room instead
    const c = await host();
    c.room.send('addBot', {});
    c.room.send('rules', { rules: { mode: 'teams' } });
    await until(() => lobbyOf(c)?.rules.mode === 'teams' && lobbyOf(c).seats.length === 2, 2000, 'teams mode');
    c.room.send('team', { team: 1 }); // host joins the bot's team 1
    c.room.send('ready', { ready: true });
    await until(() => lobbyOf(c).seats[0]!.team === 1 && lobbyOf(c).seats[0]!.ready, 2000, 'same team, ready');
    c.room.send('begin', {});
    await sleep(150);
    expect(c.last('start')).toBeUndefined();
    a.room.send('rules', { rules: { stocks: 2 } });
    a.room.send('ready', { ready: true });
    await until(() => lobbyOf(a).rules.stocks === 2 && lobbyOf(a).seats[0]!.ready, 2000, 'ready');
    a.room.send('begin', {});
    await until(() => !!a.last('start'), 2000, 'start');
    const start: MatchStart = a.last('start');
    expect(start.rules).toMatchObject({ mode: 'teams', stocks: 2 });
    expect(start.seats.map((s) => s.team)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
  });

  it('changing rules clears human ready flags', async () => {
    const a = await host();
    a.room.send('ready', { ready: true });
    await until(() => lobbyOf(a)?.seats[0]!.ready === true, 2000, 'ready');
    a.room.send('rules', { rules: { stocks: 4 } });
    await until(() => lobbyOf(a).rules.stocks === 4, 2000, 'rules');
    expect(lobbyOf(a).seats[0]!.ready).toBe(false);
  });
});

describe('co-op campaign lobby', () => {
  it('the host switches to co-op; a solo player can begin; MatchStart carries the campaign stage and team 0', async () => {
    const a = await host();
    const b = await guest(a.room.roomId);
    await until(() => a.last('lobby')?.seats.length === 2, 2000, 'two seats');
    b.room.send('coop', { difficulty: 'easy' }); // not host: ignored
    a.room.send('coop', { difficulty: 'bogus' }); // invalid: ignored
    await sleep(100);
    expect(a.last('lobby').coop).toBeNull();
    a.room.send('coop', { difficulty: 'easy' });
    await until(() => a.last('lobby')?.coop === 'easy', 2000, 'coop on');
    await b.room.leave();
    await until(() => a.last('lobby')?.seats.length === 1, 2000, 'solo');
    a.room.send('ready', { ready: true });
    await until(() => a.last('lobby')?.seats[0].ready, 2000, 'ready');
    a.room.send('begin', {});
    await until(() => !!a.last('start'), 3000, 'start');
    const start: MatchStart = a.last('start');
    const data = loadGameData();
    expect(start.campaign).toEqual({ stage: 0, difficulty: 'easy' });
    expect(start.stageId).toBe(data.campaign.stages[0]!.stage);
    expect(start.seats.map((s) => s.team)).toEqual([0]);
  });

  it('co-op allows at most 4 seats', async () => {
    const a = await host();
    a.room.send('coop', { difficulty: 'normal' });
    for (let i = 0; i < 4; i++) a.room.send('addBot', {});
    a.room.send('ready', { ready: true });
    await until(() => a.last('lobby')?.seats.length === 5 && a.last('lobby').seats[0].ready, 2000, '5 seats');
    a.room.send('begin', {});
    await sleep(200);
    expect(a.last('start')).toBeUndefined();
  });
});

describe('arena match end and rematch (1.5 s time limit)', () => {
  let fast: GameServer, fastUrl: string;
  beforeAll(async () => {
    const port = await freePort();
    fast = buildServer({ forceRules: { timeLimitTicks: 45 } });
    await fast.listen(port);
    fastUrl = `http://127.0.0.1:${port}`;
  });
  afterAll(async () => { await fast.gracefullyShutdown(false); });
  const fhost = async () => { const p = probe(await new Client(fastUrl).create('match', { dataVersion: DATA_VERSION })); clients.push(p.room); return p; };
  const fguest = async (code: string) => { const p = probe(await new Client(fastUrl).joinById(code, { dataVersion: DATA_VERSION })); clients.push(p.room); return p; };

  it('sends the server result after the match, then rematch returns to a lobby with seats and rules kept', async () => {
    const a = await fhost();
    const b = await fguest(a.room.roomId);
    a.room.send('addBot', { defId: 'pyra' });
    a.room.send('rules', { rules: { stocks: 4 } });
    await until(() => a.last('lobby')?.seats.length === 3 && a.last('lobby').rules.stocks === 4, 3000, 'rules');
    a.room.send('ready', { ready: true });
    b.room.send('ready', { ready: true });
    await until(() => a.last('lobby')?.seats.length === 3 && a.last('lobby').rules.stocks === 4 && a.last('lobby').seats.every((s: any) => s.ready), 3000, 'ready');
    a.room.send('begin', {});
    await until(() => !!a.last('results') && !!b.last('results'), 5000, 'results');
    const res: ResultsMsg = a.last('results');
    expect(res.result.reason).toBe('time');
    expect(res.result.endTick).toBe(45);
    expect(res.result.standings).toHaveLength(3);
    expect(b.last('results')).toEqual(res);
    expect(a.last('lobby').phase).toBe('results');
    // the clients' own replay of the match from the relayed inputs reaches the same result
    const start: MatchStart = a.last('start');
    const { registry, stages } = loadGameData();
    const sm = new ServerMatch(start, stageById({ stages }, start.stageId), registry);
    for (const t of a.msgs.tick as any[]) {
      sm.receive(0, { fromTick: t.tick, frames: [t.inputs[0]] }); sm.receive(1, { fromTick: t.tick, frames: [t.inputs[1]] });
      sm.receive(2, { fromTick: t.tick, frames: [t.inputs[2]] });
      sm.step();
      if (sm.world.result) break;
    }
    expect(sm.world.result).toEqual(res.result);

    await b.room.leave(true);
    await until(() => a.last('lobby').seats[1].bot === true, 2000, 'b taken over');
    a.room.send('rematch', {});
    await until(() => a.last('lobby').phase === 'lobby', 2000, 'back to lobby');
    const l: LobbyMsg = a.last('lobby');
    expect(l.seats.map((s) => [s.seat, s.bot, s.ready])).toEqual([[0, false, false], [1, true, true]]);
    expect(l.seats[1]!.defId).toBe('pyra');
    expect(l.rules.stocks).toBe(4);
    const c = await fguest(a.room.roomId); // room unlocked again
    await until(() => a.last('lobby').seats.length === 3, 2000, 'new guest joins rematch lobby');
    const seed0 = start.seed;
    a.room.send('ready', { ready: true }); c.room.send('ready', { ready: true });
    await until(() => a.last('lobby').seats.every((s: any) => s.ready), 2000, 'ready again');
    a.msgs.start = [];
    a.room.send('begin', {});
    await until(() => (a.msgs.start ?? []).length > 0 && a.last('start').seed !== seed0, 3000, 'second match starts');
  });

  it('a player who dropped before the rematch shows as away, and gets the lobby on reconnect', async () => {
    const a = await fhost();
    const b = await fguest(a.room.roomId);
    a.room.send('ready', { ready: true }); b.room.send('ready', { ready: true });
    await until(() => a.last('lobby')?.seats.length === 2 && a.last('lobby').seats.every((s: any) => s.ready), 2000, 'ready');
    a.room.send('begin', {});
    await until(() => !!a.last('results') && !!b.last('results'), 5000, 'results');
    const token = b.room.reconnectionToken;
    b.room.reconnection.enabled = false;
    await b.room.leave(false);
    await until(() => a.last('lobby').seats[1].connected === false, 2000, 'b away');
    a.room.send('rematch', {});
    await until(() => a.last('lobby').phase === 'lobby', 2000, 'back to lobby');
    expect(a.last('lobby').seats[1].connected).toBe(false);
    const back = probe(await new Client(fastUrl).reconnect(token)); clients.push(back.room);
    await until(() => back.last('lobby')?.phase === 'lobby', 2000, 'lobby after reconnect');
    expect(back.last('lobby').seats[1].connected).toBe(true);
  });
});

describe('botAi', () => {
  const { registry, stage } = yard();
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
    const specials = frames.filter((f) => (f & Button.Defend) && (f & (Button.Attack | Button.Jump))).length; // D?A and D?J commands
    expect(specials).toBeGreaterThanOrEqual(3);
    expect(specials).toBeLessThanOrEqual(8);
  });
});

describe('data', () => {
  it('every stage has 8 distinct valid spawns inside bounds; the yard keeps its first two', () => {
    const { stages, registry } = loadGameData();
    expect(stages.map((s) => s.id)).toEqual(['ember-shrine', 'harbour-docks', 'hollow-keep', 'hollow-throne', 'old-market', 'training-yard', 'watchtower-road']);
    for (const stage of stages) {
      expect(validateStage(stage).ok, stage.id).toBe(true);
      expect(stage.spawns, stage.id).toHaveLength(8);
      for (const s of stage.spawns) { expect(s.x).toBeGreaterThan(0); expect(s.x).toBeLessThan(stage.width); expect(s.z).toBeGreaterThanOrEqual(0); expect(s.z).toBeLessThanOrEqual(stage.depth); }
      for (const c of stage.crates) { expect(c.x).toBeGreaterThan(0); expect(c.x).toBeLessThan(stage.width); expect(c.z).toBeGreaterThanOrEqual(0); expect(c.z).toBeLessThanOrEqual(stage.depth); }
      expect(new Set(stage.spawns.map((s) => `${s.x},${s.z}`)).size, stage.id).toBe(8);
      // the camera shows the whole floor plus a margin on a 540 px screen
      expect(stage.horizonY + stage.depth, stage.id).toBeLessThanOrEqual(520);
    }
    expect(stageById({ stages }, 'training-yard').spawns.slice(0, 2)).toEqual([{ x: 400, z: 110 }, { x: 1200, z: 110 }]);
    expect(Object.keys(registry).sort()).toContain('kael');
  });
});

describe('online tournament (1.5 s bouts)', () => {
  let fast: GameServer, fastUrl: string;
  beforeAll(async () => {
    const port = await freePort();
    fast = buildServer({ forceRules: { timeLimitTicks: 45 }, boutPauseMs: 60 });
    await fast.listen(port);
    fastUrl = `http://127.0.0.1:${port}`;
  });
  afterAll(async () => { await fast.gracefullyShutdown(false); });
  const open = async (code?: string) => {
    const c = new Client(fastUrl), opts = { dataVersion: DATA_VERSION };
    const p = probe(await (code ? c.joinById(code, opts) : c.create('match', opts)));
    clients.push(p.room);
    return p;
  };
  /** Two players in a room set to `side` a side, both ready; `setup` runs before the host begins. */
  const begin = async (side: 1 | 2, setup: (a: Probe, b: Probe) => Promise<void> = async () => {}) => {
    const a = await open(), b = await open(a.room.roomId);
    a.room.send('tourney', { side });
    await until(() => a.last('lobby')?.tourney === side && a.last('lobby').seats.length === 2, 2000, 'tournament on');
    await setup(a, b);
    for (const p of [a, b]) p.room.send('ready', { ready: true });
    await until(() => a.last('lobby').seats.every((s: any) => s.ready), 2000, 'ready');
    a.room.send('begin', {});
    await until(() => !!a.last('bracket'), 2000, 'bracket');
    return { a, b };
  };
  const over = (p: Probe) => until(() => p.last('lobby')?.phase === 'results', 20000, 'tournament over');

  it('a tournament starts at one stock, the host can raise it, and the arena gets its own setting back', async () => {
    const a = await open();
    const stocks = (n: number) => until(() => a.last('lobby')?.rules.stocks === n, 2000, `${n} stocks`);
    a.room.send('rules', { rules: { stocks: 4 } }); await stocks(4);
    a.room.send('tourney', { side: 1 }); await stocks(1);
    a.room.send('rules', { rules: { stocks: 2 } }); await stocks(2);
    a.room.send('tourney', { side: 2 }); await until(() => a.last('lobby').tourney === 2, 2000, '2v2');
    expect(a.last('lobby').rules.stocks).toBe(2);
    a.room.send('coop', { difficulty: 'easy' }); await stocks(4);
  });

  it('1v1: bots fill the bracket, everyone sees every player bout, and one champion is left; then back to the same lobby', async () => {
    const { a, b } = await begin(1);
    const first: BracketMsg = a.last('bracket');
    expect(first.rounds.map((r) => r.length)).toEqual([4, 2, 1]);
    expect(first.rounds[0]!.indexOf(0) >> 1).not.toBe(first.rounds[0]!.indexOf(1) >> 1); // the two players start in different bouts
    await over(a); await over(b);
    const last: BracketMsg = a.last('bracket');
    expect(last.next).toBeNull();
    expect([0, 1, 2, 3].filter((e) => !isBeaten(last, e))).toEqual([champion(last)]);
    const starts: MatchStart[] = a.msgs.start!;
    expect(b.msgs.start).toEqual(starts); // whoever is not in a bout watches it
    expect(starts.length).toBeGreaterThanOrEqual(2);
    for (const s of starts) {
      expect(s.seats.map((x) => x.team)).toEqual(boutSides(last, s.bout!));
      expect(s.bout!.from.some((seat) => seat < 2)).toBe(true); // bots-only bouts are not shown
    }
    b.room.send('rematch');
    await until(() => a.last('lobby').phase === 'lobby', 2000, 'lobby');
    expect(a.last('lobby')).toMatchObject({ tourney: 1 });
    expect(a.last('lobby').seats).toHaveLength(2); // the bots that filled up are gone
  }, 30000);

  it('2v2: seats pair up, a pair of three cannot begin, and pairs fight side by side', async () => {
    const { a } = await begin(2, async (a, b) => {
      expect(a.last('lobby').seats.map((s: any) => s.team)).toEqual([0, 0]);
      b.room.send('team', { team: 3 });
      await until(() => a.last('lobby').seats[1].team === 3, 2000, 'own pair');
      b.room.send('team', { team: 4 }); // there are only four pairs
      await sleep(50);
      expect(a.last('lobby').seats[1].team).toBe(3);
    });
    await over(a);
    const seats = a.last('lobby').seats;
    expect([0, 1, 2, 3].map((t) => seats.filter((s: any) => s.team === t).length)).toEqual([2, 2, 2, 2]);
    for (const s of a.msgs.start as MatchStart[]) {
      const [x, y] = boutSides(a.last('bracket'), s.bout!);
      expect(s.seats.map((q) => q.team)).toEqual([x, y, x, y]);
      expect(s.rules!.mode).toBe('teams');
    }
  }, 30000);

  it('inputs move only the sender\'s own fighter, and a spectator moves nobody', async () => {
    const { a, b } = await begin(1);
    await until(() => (a.msgs.tick?.length ?? 0) > 10, 8000, 'first bout');
    const start: MatchStart = a.last('start'), mine = start.bout!.from.indexOf(0), player = mine >= 0 ? a : b, other = mine >= 0 ? b : a;
    const at = start.bout!.from.findIndex((s) => s < 2), t = a.last('tick').tick;
    player.room.send('input', { fromTick: t + 1, frames: Array(30).fill(Button.Defend) });
    other.room.send('input', { fromTick: t + 1, frames: Array(30).fill(Button.Jump) });
    await until(() => a.msgs.tick!.some((m) => m.inputs[at] === Button.Defend), 3000, 'input arrives');
    expect(a.msgs.tick!.some((m) => m.inputs.includes(Button.Jump) && m.inputs[at] === Button.Jump)).toBe(false);
  }, 20000);

  it('a player who leaves is played by a bot and the tournament still finishes; nobody can join it halfway', async () => {
    const { a, b } = await begin(1);
    await expect(open(a.room.roomId)).rejects.toThrow();
    await b.room.leave();
    await over(a);
    expect(a.last('lobby').seats[1]).toMatchObject({ bot: true });
    expect(champion(a.last('bracket'))).not.toBeNull();
  }, 30000);
});
