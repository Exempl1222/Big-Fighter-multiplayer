// Smoke test: boots the versus scene in Chromium, lets P1 punch P2, checks P2 took damage.
// Playwright is the preinstalled global one (not a dependency of this repo).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  // fall back to the global tools install
  ({ chromium } = createRequire('/opt/node-tools/')('playwright'));
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitFor(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`server at ${url} did not start`);
}

let server = null;
let browser = null;
async function cleanup() {
  if (browser) await browser.close().catch(() => {});
  if (server) server.kill();
}

async function main() {
  let base = process.env.SMOKE_URL;
  if (!base) {
    const port = await freePort();
    server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--bypass-lock', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
      cwd: path.join(root, 'client'),
      stdio: 'ignore',
    });
    base = `http://127.0.0.1:${port}/`;
    await waitFor(base, 30000);
  }
  const url = new URL(base);
  url.searchParams.set('test', '1');
  url.searchParams.set('p1', 'kael');
  url.searchParams.set('p2', 'brakka');

  const opts = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {};
  browser = await chromium.launch(opts);
  const page = await browser.newPage();
  // a fake standard gamepad in slot 0 (all released), driven by window.__pad(button, pressed)
  await page.addInitScript(() => {
    const pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [pad, null, null, null];
    window.__pad = (i, down) => { pad.buttons[i] = { pressed: down, value: down ? 1 : 0 }; };
  });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(url.toString());
  await page.waitForFunction(() => window.__bf && window.__bf.world, null, { timeout: 15000 });
  // Blur must release held keys: hold KeyD for P1, blur, and P1 must stop moving.
  await page.evaluate(() => window.__bf.place(0, 200, 30));
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(200);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(300);
  const x1 = await page.evaluate(() => window.__bf.world.fighters[0].x);
  await page.waitForTimeout(300);
  const x2 = await page.evaluate(() => window.__bf.world.fighters[0].x);
  await page.keyboard.up('KeyD');
  const blurOk = x1 > 200 && x1 === x2;

  await page.evaluate(() => window.__bf.place(0, 400, 110));
  await page.evaluate(() => window.__bf.place(1, 440, 110));
  await page.keyboard.down('KeyJ');
  await page.waitForTimeout(1000);
  await page.keyboard.up('KeyJ');
  const hp = await page.evaluate(() => window.__bf.world.fighters[1].hp);
  const ids = await page.evaluate(() => window.__bf.world.fighters.map((f) => f.def.id).join(','));
  const idsOk = ids === 'kael,brakka';

  // Esc mid-match pauses (the sim stops), Esc again resumes.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const p0 = await page.evaluate(() => window.__bf.world.tick);
  await page.waitForTimeout(500);
  const p1 = await page.evaluate(() => window.__bf.world.tick);
  if (process.env.SMOKE_SHOT) await page.screenshot({ path: process.env.SMOKE_SHOT });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const p2 = await page.evaluate(() => window.__bf.world.tick);
  const pauseOk = p0 === p1 && p2 > p1;

  // Gamepad: Start pauses; Down + A picks "Restart match"; the A still held must not jump the fighter.
  const tap = async (b) => { await page.evaluate((i) => window.__pad(i, true), b); await page.waitForTimeout(80); await page.evaluate((i) => window.__pad(i, false), b); await page.waitForTimeout(80); };
  await tap(9);
  const g0 = await page.evaluate(() => window.__bf.world.tick);
  await page.waitForTimeout(300);
  const g1 = await page.evaluate(() => window.__bf.world.tick);
  await tap(13);
  await page.evaluate(() => window.__pad(0, true));
  await page.waitForTimeout(400);
  const g2 = await page.evaluate(() => ({ tick: window.__bf.world.tick, state: window.__bf.world.fighters[0].state, y: window.__bf.world.fighters[0].y }));
  await page.evaluate(() => window.__pad(0, false));
  const padOk = g0 === g1 && g2.tick > 0 && g2.tick < g1 && g2.y === 0 && g2.state !== 'jump';

  // Esc after KO returns to select (even though the URL still carries p1/p2).
  const selBefore = await page.evaluate(() => !!window.__bfSelect);
  await page.evaluate(() => { window.__bf.world.over = true; });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__bfSelect, null, { timeout: 5000 });
  await page.waitForTimeout(500);
  const escOk = !selBefore && await page.evaluate(() => !!window.__bfSelect);

  // Select screen: P1 moves right and locks Brakka; P2 moves right and locks Morrow.
  await page.keyboard.press('KeyD');
  await page.keyboard.press('KeyJ');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Comma');
  // Stage select follows: P1 moves right once (Training Yard -> Old Market) and confirms.
  await page.waitForFunction(() => window.__bfStage, null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyD');
  await page.waitForTimeout(100);
  await page.keyboard.press('KeyJ');
  // __bf from the earlier match lingers, so wait for the new picks themselves
  await page.waitForFunction(() => window.__bf?.world?.fighters.map((f) => f.def.id).join(',') === 'brakka,morrow', null, { timeout: 15000 }).catch(() => {});
  const picked = await page.evaluate(() => `${window.__bf.world.fighters.map((f) => f.def.id).join(',')}@${window.__bf.world.stage.id}`);
  const selectOk = picked === 'brakka,morrow@old-market';

  // Local match with bots: one player and an ally bot against two; the bots act on their own, the player's fighter does not.
  const bu = new URL(base);
  for (const [k, v] of Object.entries({ test: '1', p1: 'kael', bots: 'brakka,wren,pyra', teams: 'two' })) bu.searchParams.set(k, v);
  const pv = await browser.newPage();
  pv.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  pv.on('pageerror', (e) => errors.push(String(e)));
  await pv.goto(bu.toString());
  await pv.waitForFunction(() => window.__bf?.world?.tick > 45, null, { timeout: 15000 }).catch(() => {});
  const vb4 = await pv.evaluate(() => window.__bf.world.fighters.map((f) => ({ team: f.team, moved: f.x !== window.__bf.world.stage.spawns[f.id].x })));
  const botsOk = vb4.map((f) => f.team).join('') === '0101' && !vb4[0].moved && vb4.slice(1).every((f) => f.moved);
  await pv.close();

  // Campaign: boots stage 1 directly and the first wave of NPC enemies arrives.
  const cu = new URL(base);
  cu.searchParams.set('test', '1');
  cu.searchParams.set('campaign', 'easy');
  cu.searchParams.set('p1', 'kael');
  const pc = await browser.newPage();
  pc.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  pc.on('pageerror', (e) => errors.push(String(e)));
  await pc.goto(cu.toString());
  await pc.waitForFunction(() => window.__bfCampaign?.world?.campaign?.phase === 'fight', null, { timeout: 15000 }).catch(() => {});
  await pc.waitForTimeout(2500);
  const camp = await pc.evaluate(() => {
    const w = window.__bfCampaign.world;
    return { wave: w.campaign.wave, enemies: w.fighters.filter((f) => f.team === 1 && f.ai).length, npc: w.fighters[1]?.def.id ?? '' };
  });
  const campaignOk = camp.wave === 0 && camp.enemies >= 1 && camp.npc === 'npc-scrapper';
  await pc.close();

  // Online step (opt-in): needs `npm run dev:server` already running at SMOKE_SERVER (default ws://localhost:2567).
  let onlineOk = true;
  let onlineNote = 'skipped';
  if (process.env.SMOKE_ONLINE === '1') {
    const server = process.env.SMOKE_SERVER ?? 'ws://localhost:2567';
    const ou = new URL(base);
    ou.searchParams.set('debug', '1');
    ou.searchParams.set('server', server);
    const pa = await browser.newPage();
    const pb = await browser.newPage();
    for (const p of [pa, pb]) {
      p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      p.on('pageerror', (e) => errors.push(String(e)));
      await p.goto(ou.toString());
      await p.waitForFunction(() => window.__bfTitle, null, { timeout: 30000 }); // the menu takes keys only once the art has loaded
    }
    // title menu: Campaign, Local match, Tournament, Host online, Join, Moves, Controls
    for (let i = 0; i < 3; i++) { await pa.keyboard.press('ArrowDown'); await pa.waitForTimeout(200); }
    await pa.keyboard.press('Enter');
    await pa.waitForFunction(() => window.__bfLobby, null, { timeout: 10000 });
    const code = await pa.evaluate(() => window.__bfLobby.code);
    for (let i = 0; i < 4; i++) { await pb.keyboard.press('ArrowDown'); await pb.waitForTimeout(200); }
    await pb.keyboard.press('Enter');
    await pb.waitForTimeout(200);
    await pb.keyboard.type(code);
    await pb.keyboard.press('Enter');
    await pb.waitForFunction(() => window.__bfLobby, null, { timeout: 10000 });
    // Ready is ignored until the server has told the page which seat it owns: wait for both seats first
    for (const p of [pa, pb]) await p.waitForFunction(() => window.__bfLobby?.seat != null, null, { timeout: 10000 });
    await pa.keyboard.press('KeyR');
    await pb.keyboard.press('KeyR');
    await pa.waitForTimeout(500);
    await pa.keyboard.press('Enter');
    await pa.waitForFunction(() => window.__bfOnline, null, { timeout: 10000 }).catch(async (e) => {
      if (process.env.SMOKE_DEBUG) { await pa.screenshot({ path: path.join(root, 'smoke-online-fail.png') }); console.log(errors.join('\n')); }
      throw e;
    });
    await pb.waitForFunction(() => window.__bfOnline, null, { timeout: 10000 });
    await pa.keyboard.down('KeyD');
    await pa.waitForTimeout(1500);
    await pa.keyboard.up('KeyD');
    const view = (p) => p.evaluate(() => ({ tick: window.__bfOnline.world.tick, conf: window.__bfOnline.confirmedTick, n: window.__bfOnline.world.fighters.length }));
    const [va, vb] = [await view(pa), await view(pb)];
    onlineOk = va.tick > 20 && vb.tick > 20 && va.conf > 10 && vb.conf > 10 && va.n === 2 && vb.n === 2;
    onlineNote = `${onlineOk ? 'ok' : 'bad'} a=${JSON.stringify(va)} b=${JSON.stringify(vb)}`;
    // co-op campaign: a solo host switches the room to Campaign easy (key 6) and begins; NPC waves must arrive
    await pa.close(); await pb.close();
    const pc2 = await browser.newPage();
    pc2.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    pc2.on('pageerror', (e) => errors.push(String(e)));
    await pc2.goto(ou.toString());
    await pc2.waitForFunction(() => window.__bfTitle, null, { timeout: 30000 });
    for (let i = 0; i < 3; i++) { await pc2.keyboard.press('ArrowDown'); await pc2.waitForTimeout(200); }
    await pc2.keyboard.press('Enter');
    await pc2.waitForFunction(() => window.__bfLobby, null, { timeout: 10000 }).catch(async (e) => {
      await pc2.screenshot({ path: path.join(root, 'smoke-coop-fail.png') });
      throw e;
    });
    await pc2.waitForFunction(() => window.__bfLobby?.seat != null, null, { timeout: 10000 }); // as above: no seat, no Ready
    await pc2.keyboard.press('Digit6');
    await pc2.keyboard.press('KeyR');
    await pc2.waitForTimeout(500);
    await pc2.keyboard.press('Enter');
    await pc2.waitForFunction(() => window.__bfOnline && window.__bfOnline.world.fighters.length > 1, null, { timeout: 15000 });
    const vc = await pc2.evaluate(() => {
      const w = window.__bfOnline.world;
      return { stage: w.campaign?.stageId, wave: w.campaign?.wave, n: w.fighters.length, npc: w.fighters[1]?.def.id };
    });
    const coopOk = vc.stage === 'c1' && vc.n > 1 && String(vc.npc).startsWith('npc-');
    // tournament: the same host in a new room (key 6 four times: past the three campaign levels to 1v1) must get from the bracket into a bout
    await pc2.goto(ou.toString());
    await pc2.waitForFunction(() => window.__bfTitle, null, { timeout: 30000 });
    for (let i = 0; i < 3; i++) { await pc2.keyboard.press('ArrowDown'); await pc2.waitForTimeout(200); }
    await pc2.keyboard.press('Enter');
    await pc2.waitForFunction(() => window.__bfLobby?.seat != null, null, { timeout: 10000 });
    for (let i = 0; i < 4; i++) { await pc2.keyboard.press('Digit6'); await pc2.waitForTimeout(250); }
    await pc2.keyboard.press('KeyR');
    await pc2.waitForTimeout(500);
    await pc2.keyboard.press('Enter');
    const tourneyOk = await pc2.waitForFunction(() => window.__bfOnline?.world.fighters.length === 2 && !window.__bfOnline.world.campaign && window.__bfOnline.confirmedTick > 10, null, { timeout: 25000 }).then(() => true, () => false);
    onlineOk = onlineOk && coopOk && tourneyOk;
    onlineNote += ` coop=${coopOk ? 'ok' : 'bad'} ${JSON.stringify(vc)} tourney=${tourneyOk ? 'ok' : 'bad'}`;
  }

  const ok = campaignOk && botsOk && onlineOk && blurOk && pauseOk && padOk && escOk && idsOk && selectOk && hp < 600 && errors.length === 0;
  console.log(`smoke: ${ok ? 'PASS' : 'FAIL'} p2.hp=${hp} blur=${blurOk} pause=${pauseOk} pad=${padOk}${padOk ? '' : ` (${g0},${g1},${JSON.stringify(g2)})`} esc=${escOk} ids=${ids} select=${picked} bots=${botsOk ? 'ok' : JSON.stringify(vb4)} campaign=${JSON.stringify(camp)} online=${onlineNote} errors=${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
  return ok;
}

let ok = false;
try {
  ok = await main();
} catch (e) {
  console.log(`smoke: FAIL ${e.message}`);
  if (process.env.SMOKE_DEBUG) console.log(e.stack);
}
await cleanup();
process.exit(ok ? 0 : 1);
