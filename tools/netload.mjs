// Phase 2 exit test: 7 headless bot clients + 1 real browser in one room at simulated lag, with a mid-match reconnect.
// Starts everything it needs (server, bots, vite preview, Chromium) and kills all of it on exit, even on failure.
//   npm run netload                 full run (main pass + 50/100 ms extra passes), needs `npm run build` done or does it
//   NETLOAD_SECONDS=60 NETLOAD_EXTRA_SECONDS=20 NETLOAD_LAG=150 NETLOAD_JSON=path.json
// Playwright is the preinstalled one (not a repo dependency); never install browsers.
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { statSync, writeFileSync, mkdirSync } from 'node:fs';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/')('playwright'));
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = (k, d) => (process.env[k] !== undefined ? Number(process.env[k]) : d);
const SECONDS = env('NETLOAD_SECONDS', 60);
const EXTRA_SECONDS = env('NETLOAD_EXTRA_SECONDS', 20);
const LAG = env('NETLOAD_LAG', 150);
const JITTER = env('NETLOAD_JITTER', 30);
const LOSS = env('NETLOAD_LOSS', 0.02);
const DROP_AT = env('NETLOAD_DROP_AT', 20);
const EXTRA_LAGS = process.env.NETLOAD_EXTRA_LAGS ? process.env.NETLOAD_EXTRA_LAGS.split(',').map(Number) : [50, 100];
const IMG_DIR = path.join(root, 'docs/playtests/img');

// thresholds (Phase 2 plan, Task 8)
const T = { tickP95Ms: 10, downKBps: 10, reconnectMs: 1000, consoleErrors: 0 };

// ---- process bookkeeping ------------------------------------------------------------------------------------------
const children = new Set();
let browser = null;
let cleaned = false;
function killTree(child) {
  try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ }
}
function killAllSync() {
  for (const c of children) killTree(c);
  children.clear();
}
async function cleanup() {
  if (cleaned) return;
  cleaned = true;
  if (browser) await browser.close().catch(() => {});
  killAllSync();
}
process.on('exit', killAllSync);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { cleanup().finally(() => process.exit(130)); });

function launch(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: true, ...opts });
  children.add(child);
  child.on('exit', () => children.delete(child));
  return child;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
    srv.on('error', reject);
  });
}
async function waitPort(port, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const ok = await new Promise((r) => { const s = net.connect(port, '127.0.0.1', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); });
    if (ok) return;
    await sleep(150);
  }
  throw new Error(`port ${port} did not open`);
}
function lines(child, onLine) {
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); }
  });
  child.stderr.on('data', () => {});
}

// ---- stats helpers ------------------------------------------------------------------------------------------------
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.max(0, Math.ceil(p * s.length) - 1)]; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const f = (n, d = 1) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(d) : String(n));

// ---- server -------------------------------------------------------------------------------------------------------
async function startServer() {
  const port = await freePort();
  const child = launch(process.execPath, ['--import', 'tsx', 'src/main.ts'], { cwd: path.join(root, 'server'), env: { ...process.env, PORT: String(port) } });
  let tick = null;
  lines(child, (l) => { if (l.startsWith('TICKSTATS ')) tick = JSON.parse(l.slice(10)); });
  await waitPort(port, 30000);
  return {
    port, child,
    async tickStats() {
      tick = null;
      child.kill('SIGUSR2');
      for (let i = 0; i < 50 && !tick; i++) await sleep(100);
      return tick;
    },
  };
}

// ---- per-client counting TCP proxy: wire bytes (after permessage-deflate), one listener per client ---------------------
function countingProxy(serverPort) {
  const p = { down: 0, up: 0, port: 0, socks: new Set() };
  const srv = net.createServer((c) => {
    const u = net.connect(serverPort, '127.0.0.1');
    p.socks.add(c); p.socks.add(u);
    c.on('data', (d) => { p.up += d.length; });
    u.on('data', (d) => { p.down += d.length; });
    c.pipe(u); u.pipe(c);
    const end = () => { c.destroy(); u.destroy(); p.socks.delete(c); p.socks.delete(u); };
    c.on('error', end); u.on('error', end); c.on('close', end); u.on('close', end);
  });
  return new Promise((res) => srv.listen(0, '127.0.0.1', () => {
    p.port = srv.address().port;
    p.close = () => { srv.close(); for (const x of p.socks) x.destroy(); };
    res(p);
  }));
}

// ---- bots ---------------------------------------------------------------------------------------------------------
function spawnBot(port, args) {
  const child = launch(process.execPath, ['--import', 'tsx', 'src/bots.ts', '--url', `ws://127.0.0.1:${port}`, ...args], { cwd: path.join(root, 'server') });
  const bot = { child, name: args[args.indexOf('--name') + 1], code: null, started: false, synced: null, report: null, error: null, log: [] };
  bot.codeP = new Promise((res) => { bot.gotCode = res; });
  bot.startedP = new Promise((res) => { bot.gotStarted = res; });
  bot.doneP = new Promise((res) => { bot.done = res; });
  lines(child, (l) => {
    bot.log.push(l);
    if (l.startsWith('CODE ')) { bot.code = l.slice(5); bot.gotCode(bot.code); }
    else if (l === 'STARTED') { bot.started = true; bot.gotStarted(); }
    else if (l.startsWith('REPORT ')) { bot.report = JSON.parse(l.slice(7)); bot.done(); }
    else if (l.startsWith('ERROR ')) { bot.error = l.slice(6); bot.done(); }
  });
  child.on('exit', () => { if (!bot.report && !bot.error) bot.error = 'exited without a report'; bot.done(); });
  return bot;
}

const lagArgs = (lag) => ['--lag', String(lag), '--jitter', String(JITTER), '--loss', String(LOSS)];

// ---- browser ------------------------------------------------------------------------------------------------------
async function startPreview() {
  const port = await freePort();
  const child = launch(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--bypass-lock', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.join(root, 'client') });
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});
  await waitPort(port, 30000);
  return Object.assign(child, { port });
}

async function runBrowser(previewPort, serverPort, code, lag, hooks) {
  const opts = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {};
  browser = await chromium.launch(opts);
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  const bytes = { down: 0, up: 0 };
  page.on('websocket', (ws) => {
    ws.on('framereceived', (e) => { bytes.down += typeof e.payload === 'string' ? Buffer.byteLength(e.payload) : e.payload.length; });
    ws.on('framesent', (e) => { bytes.up += typeof e.payload === 'string' ? Buffer.byteLength(e.payload) : e.payload.length; });
  });
  // requestAnimationFrame deltas, independent of Phaser's own loop
  await page.addInitScript(() => {
    window.__frames = [];
    let last = 0;
    const loop = (t) => { if (last) window.__frames.push([t, t - last]); last = t; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  const url = `http://127.0.0.1:${previewPort}/?debug=1&join=${code}&server=ws://127.0.0.1:${serverPort}&lag=${lag}&jitter=${JITTER}&loss=${LOSS}`;
  await page.goto(url);
  await page.waitForFunction(() => window.__bfLobby, null, { timeout: 20000 });
  // pick a fighter a few steps along the grid, then ready up
  for (let i = 0; i < 3; i++) { await page.keyboard.press('KeyD'); await sleep(60); }
  await page.keyboard.press('KeyJ');
  await sleep(150);
  await hooks.lobby?.(page);
  await page.keyboard.press('KeyR');
  return { page, errors, bytes };
}

/** Random-ish human-like key script until `stop()` says so. */
async function drive(page, stop) {
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const held = new Set();
  const set = async (keys) => {
    for (const k of [...held]) if (!keys.has(k)) { await page.keyboard.up(k); held.delete(k); }
    for (const k of keys) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
  };
  while (!stop()) {
    const keys = new Set();
    const h = rnd();
    if (h < 0.4) keys.add('KeyA'); else if (h < 0.8) keys.add('KeyD');
    const v = rnd();
    if (v < 0.25) keys.add('KeyW'); else if (v < 0.5) keys.add('KeyS');
    if (rnd() < 0.12) keys.add('KeyL');
    await set(keys);
    const taps = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < taps && !stop(); i++) {
      await page.keyboard.press(rnd() < 0.2 ? 'KeyK' : 'KeyJ');
      await sleep(70 + rnd() * 90);
    }
    await sleep(120 + rnd() * 300);
  }
  await set(new Set());
}

// ---- one scenario -------------------------------------------------------------------------------------------------
async function scenario({ label, lag, seconds, withBrowser, dropAt, screenshots }) {
  const log = (m) => console.log(`[${label}] ${m}`);
  const server = await startServer();
  log(`server on ${server.port}`);
  const total = 8;
  const bots = [];
  const proxies = [];
  const proxyFor = async () => { const p = await countingProxy(server.port); proxies.push(p); return p; };
  let preview = null;
  try {
    const nBots = withBrowser ? 7 : 8;
    const dropIdx = dropAt !== undefined ? 3 : -1;
    const botProxy = [];
    const mk = async (i, extra) => { const px = await proxyFor(); botProxy[i] = px; return spawnBot(px.port, ['--name', `Bot${i}`, '--seed', String(101 + i * 17), '--seconds', String(seconds), ...lagArgs(lag), ...extra]); };
    const host = await mk(0, ['--host', '--expect', String(total)]);
    bots.push(host);
    const code = await Promise.race([host.codeP, sleep(30000).then(() => { throw new Error('host bot produced no room code: ' + host.log.join(' | ')); })]);
    log(`room ${code}`);
    for (let i = 1; i < nBots; i++) {
      bots.push(await mk(i, ['--join', code, ...(i === dropIdx ? ['--dropAt', String(dropAt)] : [])]));
      await sleep(250);
    }

    let tStart = null;
    let browserCtx = null;
    let browserProxy = null;
    if (withBrowser) {
      preview = await startPreview();
      const shots = [];
      browserProxy = await proxyFor();
      browserCtx = await runBrowser(preview.port, browserProxy.port, code, lag, {
        lobby: async (page) => { if (screenshots) shots.push(await shot(page, 'p2-lobby.png')); },
      });
      browserCtx.shots = shots;
    }
    await Promise.race([host.startedP, sleep(45000).then(() => { throw new Error('match did not start: ' + bots.map((b) => b.log.slice(-2).join('/')).join(' | ')); })]);
    tStart = Date.now();
    log('match started');
    const wireAtStart = [...botProxy, browserProxy].filter(Boolean).map((p) => ({ down: p.down, up: p.up }));

    let frameFrom = 0;
    let onlineAt = 0;
    let brStart = null;
    if (browserCtx) {
      const { page } = browserCtx;
      await page.waitForFunction(() => window.__bfOnline, null, { timeout: 20000 });
      onlineAt = Date.now();
      brStart = await page.evaluate(() => ({ t: performance.now(), tick: window.__bfOnline.world.tick, stats: { ...window.__bfOnline.stats }, stalls: window.__bfOnline.stalls, counters: { ...window.__bfOnline.counters } }));
      frameFrom = brStart.t;
      browserCtx.bytesAtStart = { ...browserCtx.bytes };
      let stopDrive = false;
      browserCtx.driving = drive(page, () => stopDrive).catch(() => {});
      browserCtx.stopDrive = () => { stopDrive = true; };
      if (screenshots) {
        const plan = [[8, 'p2-match-early.png'], [Math.min(dropAt + 6, seconds - 10), 'p2-match-after-reconnect.png'], [Math.max(seconds - 5, 12), 'p2-match-late.png']];
        for (const [at, name] of plan) {
          setTimeout(() => { shot(page, name).then((s) => browserCtx.shots.push(s)).catch(() => {}); }, Math.max(0, at * 1000 - (Date.now() - tStart)));
        }
      }
    }

    // server tick stats just before the bots finish
    await sleep(Math.max(0, seconds * 1000 - 600 - (Date.now() - tStart)));
    const tickStats = await server.tickStats();
    const wireSecs = (Date.now() - tStart) / 1000;
    const wire = [...botProxy, browserProxy].filter(Boolean).map((p, i) => ({ down: (p.down - wireAtStart[i].down) / wireSecs, up: (p.up - wireAtStart[i].up) / wireSecs }));
    let browserFinal = null;
    if (browserCtx) {
      const { page } = browserCtx;
      browserCtx.stopDrive();
      browserFinal = await page.evaluate(() => {
        const o = window.__bfOnline;
        return { t: performance.now(), tick: o.world.tick, confirmedTick: o.confirmedTick, over: o.world.over, stats: { ...o.stats }, stalls: o.stalls, needsSnapshot: o.needsSnapshot, counters: { ...o.counters }, frames: window.__frames.slice() };
      });
      browserFinal.bytes = { down: browserCtx.bytes.down - browserCtx.bytesAtStart.down, up: browserCtx.bytes.up - browserCtx.bytesAtStart.up };
    }
    await Promise.race([Promise.all(bots.map((b) => b.doneP)), sleep(30000)]);

    // ---- assemble ----
    const clients = bots.map((b) => {
      const r = b.report;
      return r ? { kind: 'bot', ...r, error: b.error } : { kind: 'bot', name: b.name, error: b.error ?? 'no report' };
    });
    clients.forEach((c, i) => { if (c.kind === 'bot') { c.appDownPerSec = c.downPerSec; c.appUpPerSec = c.upPerSec; c.downPerSec = wire[i].down; c.upPerSec = wire[i].up; } });
    if (browserFinal) {
      const secs = (browserFinal.t - brStart.t) / 1000;
      const dRoll = browserFinal.stats.rollbacks - brStart.stats.rollbacks;
      const dResim = browserFinal.counters.resimTicks - brStart.counters.resimTicks;
      const dReb = browserFinal.counters.rebuilds - brStart.counters.rebuilds;
      const dts = browserFinal.frames.filter(([t]) => t >= frameFrom).map(([, d]) => d);
      clients.push({
        kind: 'browser', name: 'Browser', matchSeconds: secs, matchOver: browserFinal.over,
        confirmedTick: browserFinal.confirmedTick, presentTick: browserFinal.tick,
        stats: browserFinal.stats, needsSnapshot: browserFinal.needsSnapshot,
        rollbacksPerSec: dRoll / secs, rebuilds: dReb, resimTicks: dResim, resimPerSec: dResim / secs, meanDepth: dReb ? dResim / dReb : 0,
        stalls: browserFinal.stalls - brStart.stalls, bytesDown: browserFinal.bytes.down, bytesUp: browserFinal.bytes.up,
        appDownPerSec: browserFinal.bytes.down / secs, appUpPerSec: browserFinal.bytes.up / secs,
        downPerSec: wire[wire.length - 1].down, upPerSec: wire[wire.length - 1].up,
        frame: { count: dts.length, meanMs: mean(dts), p95Ms: pct(dts, 0.95), maxMs: Math.max(0, ...dts), over50: dts.filter((d) => d > 50).length },
        consoleErrors: browserCtx.errors, shots: browserCtx.shots,
      });
    }
    // cross-client confirmed-state checksum agreement
    const byTick = new Map();
    for (const c of clients) for (const [t, s] of c.checks ?? []) { const a = byTick.get(t) ?? []; a.push([c.name, s]); byTick.set(t, a); }
    let compared = 0, disagree = [];
    for (const [t, a] of byTick) {
      if (a.length < 2) continue;
      compared++;
      if (new Set(a.map((x) => x[1])).size > 1) disagree.push(t);
    }
    return { label, lag, seconds, tickStats, clients, crossCheck: { ticksCompared: compared, disagreeing: disagree } };
  } finally {
    await closeBrowser();
    for (const b of bots) killTree(b.child);
    for (const px of proxies) px.close();
    killTree(server.child);
    if (preview) killTree(preview);
  }
}
async function closeBrowser() { if (browser) { await browser.close().catch(() => {}); browser = null; } }

async function shot(page, name) {
  mkdirSync(IMG_DIR, { recursive: true });
  const file = path.join(IMG_DIR, name);
  await page.screenshot({ path: file });
  return { name, bytes: statSync(file).size };
}

// ---- evaluation ---------------------------------------------------------------------------------------------------
function evaluate(main) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok, detail });
  const bad = main.clients.filter((c) => c.error);
  add('all clients reported', bad.length === 0, bad.length ? bad.map((c) => `${c.name}: ${c.error}`).join('; ') : `${main.clients.length}/8`);
  const short = main.clients.filter((c) => !c.error && (c.matchOver || c.matchSeconds < main.seconds - 1));
  add('match ran the full duration (not over early)', short.length === 0, short.length ? short.map((c) => `${c.name} over=${c.matchOver} ${f(c.matchSeconds)}s`).join('; ') : `${main.seconds}s`);
  const unrepaired = main.clients.filter((c) => c.needsSnapshot);
  const mism = main.clients.reduce((a, c) => a + (c.stats?.mismatches ?? 0), 0);
  add('unrepaired desyncs = 0', unrepaired.length === 0 && main.crossCheck.disagreeing.length === 0,
    `needsSnapshot at end: ${unrepaired.length}; cross-client checksum disagreements: ${main.crossCheck.disagreeing.length}/${main.crossCheck.ticksCompared} ticks compared; detected+repaired mismatches: ${mism}`);
  add(`server tick p95 < ${T.tickP95Ms} ms`, !!main.tickStats && main.tickStats.p95Ms < T.tickP95Ms, main.tickStats ? `p95 ${f(main.tickStats.p95Ms, 2)} ms, mean ${f(main.tickStats.meanMs, 2)}, max ${f(main.tickStats.maxMs, 2)} (${main.tickStats.count} ticks)` : 'no stats');
  const worstDown = Math.max(...main.clients.map((c) => c.downPerSec ?? 0)) / 1024;
  add(`down <= ${T.downKBps} KB/s per client`, worstDown <= T.downKBps, `worst ${f(worstDown, 2)} KB/s, mean ${f(mean(main.clients.map((c) => c.downPerSec ?? 0)) / 1024, 2)} KB/s`);
  const dropper = main.clients.find((c) => c.dropped);
  add(`reconnect in sync < ${T.reconnectMs} ms`, !!dropper && dropper.reconnectSyncMs !== null && dropper.reconnectSyncMs < T.reconnectMs, dropper ? `${dropper.name}: ${dropper.reconnectSyncMs === null ? 'never synced' : f(dropper.reconnectSyncMs, 0) + ' ms'}` : 'no bot dropped');
  const br = main.clients.find((c) => c.kind === 'browser');
  add(`browser console errors = ${T.consoleErrors}`, !!br && br.consoleErrors.length === T.consoleErrors, br ? `${br.consoleErrors.length}${br.consoleErrors.length ? ': ' + br.consoleErrors.join(' | ').slice(0, 300) : ''}` : 'no browser');
  return checks;
}

function printClients(title, clients) {
  console.log(`\n${title}`);
  console.log('client   seat fighter  roll/s maxD mism  stalls resim/s meanD  wire dn KB/s up KB/s  app dn  reconn');
  for (const c of clients) {
    if (c.error && !c.stats) { console.log(`${c.name.padEnd(8)} ERROR ${c.error}`); continue; }
    console.log(`${c.name.padEnd(8)} ${String(c.seat ?? '-').padStart(3)} ${String(c.defId ?? '').padEnd(8)} ${f(c.rollbacksPerSec).padStart(6)} ${String(c.stats.maxDepth).padStart(4)} ${String(c.stats.mismatches).padStart(4)} ${String(c.stalls).padStart(7)} ${f(c.resimPerSec).padStart(7)} ${f(c.meanDepth).padStart(6)} ${f(c.downPerSec / 1024, 2).padStart(10)} ${f(c.upPerSec / 1024, 2).padStart(7)} ${f((c.appDownPerSec ?? 0) / 1024, 1).padStart(7)}  ${c.dropped ? (c.reconnectSyncMs === null ? 'never' : f(c.reconnectSyncMs, 0) + ' ms') : ''}`);
  }
}

// ---- main ---------------------------------------------------------------------------------------------------------
async function main() {
  if (!process.env.NETLOAD_NO_BUILD) {
    console.log('building client...');
    const r = spawnSync('npm', ['run', 'build', '-w', '@bf/client'], { cwd: root, stdio: 'ignore' });
    if (r.status !== 0) throw new Error('client build failed (run npm run build to see why)');
  }
  const out = { main: null, extra: [] };
  console.log(`netload: 7 bots + 1 browser, lag ${LAG} ms (one way) jitter ${JITTER} loss ${LOSS}, ${SECONDS} s, bot 3 drops at ${DROP_AT} s`);
  out.main = await scenario({ label: `main ${LAG}ms`, lag: LAG, seconds: SECONDS, withBrowser: true, dropAt: DROP_AT, screenshots: !process.env.NETLOAD_NO_SHOTS });
  printClients(`MAIN PASS (${LAG} ms)`, out.main.clients);
  const br = out.main.clients.find((c) => c.kind === 'browser');
  if (br) {
    console.log(`\nbrowser frame time (rAF): n=${br.frame.count} mean ${f(br.frame.meanMs)} ms p95 ${f(br.frame.p95Ms)} ms max ${f(br.frame.maxMs)} ms frames>50ms ${br.frame.over50}`);
    console.log(`screenshots: ${br.shots.map((s) => `${s.name} ${(s.bytes / 1024).toFixed(0)} KB`).join(', ')}`);
  }
  console.log(`server tick: ${JSON.stringify(out.main.tickStats)}`);
  const checks = evaluate(out.main);

  for (const lag of EXTRA_LAGS) {
    const r = await scenario({ label: `extra ${lag}ms`, lag, seconds: EXTRA_SECONDS, withBrowser: false });
    out.extra.push(r);
    printClients(`EXTRA PASS bots only (${lag} ms, ${EXTRA_SECONDS} s)`, r.clients);
    const ok = r.clients.filter((c) => !c.error);
    console.log(`  summary: stalls mean ${f(mean(ok.map((c) => c.stalls)))} max ${Math.max(...ok.map((c) => c.stalls))}; resim/s mean ${f(mean(ok.map((c) => c.resimPerSec)))} max ${f(Math.max(...ok.map((c) => c.resimPerSec)))}; mean depth ${f(mean(ok.map((c) => c.meanDepth)))}; down worst ${f(Math.max(...ok.map((c) => c.downPerSec)) / 1024, 2)} KB/s; server tick p95 ${f(r.tickStats?.p95Ms, 2)} ms; unrepaired ${ok.filter((c) => c.needsSnapshot).length}, cross-check disagreements ${r.crossCheck.disagreeing.length}`);
    if (ok.length !== 8) checks.push({ name: `extra ${lag} ms pass: all bots reported`, ok: false, detail: `${ok.length}/8` });
    if (r.crossCheck.disagreeing.length || ok.some((c) => c.needsSnapshot)) checks.push({ name: `extra ${lag} ms pass: in sync`, ok: false, detail: 'desync' });
  }

  console.log('\nCHECKS');
  for (const c of checks) console.log(`  ${c.ok ? 'PASS' : 'FAIL'}  ${c.name}: ${c.detail}`);
  const ok = checks.every((c) => c.ok);
  if (process.env.NETLOAD_JSON) {
    const strip = (r) => ({ ...r, clients: r.clients.map(({ checks: _c, frame, ...rest }) => ({ ...rest, ...(frame ? { frame } : {}) })) });
    writeFileSync(process.env.NETLOAD_JSON, JSON.stringify({ main: strip(out.main), extra: out.extra.map(strip), checks }, null, 1));
  }
  console.log(`\nnetload: ${ok ? 'PASS' : 'FAIL'}`);
  return ok;
}

let ok = false;
const guard = setTimeout(() => { console.log('netload: FAIL overall timeout'); cleanup().finally(() => process.exit(1)); }, (SECONDS + EXTRA_SECONDS * EXTRA_LAGS.length + 240) * 1000);
try {
  ok = await main();
} catch (e) {
  console.log(`netload: FAIL ${e.stack ?? e.message}`);
}
clearTimeout(guard);
await cleanup();
process.exit(ok ? 0 : 1);
