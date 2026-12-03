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

  const opts = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {};
  browser = await chromium.launch(opts);
  const page = await browser.newPage();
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
  const ok = blurOk && hp < 600 && errors.length === 0;
  console.log(`smoke: ${ok ? 'PASS' : 'FAIL'} p2.hp=${hp} blur=${blurOk} errors=${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
  return ok;
}

let ok = false;
try {
  ok = await main();
} catch (e) {
  console.log(`smoke: FAIL ${e.message}`);
}
await cleanup();
process.exit(ok ? 0 : 1);
