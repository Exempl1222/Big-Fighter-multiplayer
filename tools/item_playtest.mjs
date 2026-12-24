// Item art check in a real match: every item on the floor (plain, then badly cracked), and each fighter holding each weapon, facing both ways and mid-swing.
//   node tools/item_playtest.mjs <out dir> [fighter ids, comma separated]      (needs `npm run build` first; Playwright is the global one)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/')('playwright')); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [out = '/tmp/item-playtest', ids = 'kael,brakka,vesh,sable,echo,pyra,tide,morrow,wren,rook'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const port = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--bypass-lock', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.join(root, 'client'), stdio: 'ignore' });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch { /* not up */ } await new Promise((r) => setTimeout(r, 200)); }
const browser = await chromium.launch();
const errors = [];
const open = async (id) => {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push(`${id}: ${e}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${id}: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${port}/?test=1&p1=${id}&p2=${id}&stage=training-yard`);
  await page.waitForFunction(() => window.__bf && window.__bf.world, null, { timeout: 30000 });
  return page;
};
const floor = async () => {
  const page = await open('kael');
  await page.evaluate(() => {
    window.__bf.place(0, 250, 60); window.__bf.place(1, 1000, 60);
    ['crate', 'barrel', 'rock', 'ball', 'shuriken', 'net', 'potion'].forEach((k, i) => window.__bf.item(k, 330 + i * 90, 60));
    ['beer', 'milk', 'scroll', 'boomerang', 'sword', 'spear'].forEach((k, i) => window.__bf.item(k, 330 + i * 105, 130));
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, 'floor.png') });
  await page.evaluate(() => { for (const c of window.__bf.world.items) c.wear = c.kind === 'crate' || c.kind === 'barrel' ? 1 : c.kind === 'boomerang' ? 6 : 9; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'floor_worn.png') });
  await page.close();
};
const hold = async (id) => {
  const page = await open(id);
  for (const kind of ['sword', 'spear', 'boomerang']) {
    await page.evaluate((k) => {
      const w = window.__bf.world, f = w.fighters;
      for (const c of w.items) { c.gone = true; c.heldBy = null; }
      f.forEach((p, i) => {
        window.__bf.item(k, 0, 0);
        const c = w.items.at(-1);
        c.heldBy = p.id; p.heldItemId = c.id;
        p.x = 400 + i * 200; p.z = 80; p.facing = i ? -1 : 1; p.hp = 9999; p.state = 'idle'; p.moveId = null;
      });
    }, kind);
    await page.waitForTimeout(250);
    const clip = { x: 200, y: 150, width: 560, height: 260 };
    await page.screenshot({ path: path.join(out, `hold_${id}_${kind}_0.png`), clip });
    await page.keyboard.down('KeyJ'); await page.waitForTimeout(60); await page.keyboard.up('KeyJ');
    await page.waitForTimeout(90);
    await page.screenshot({ path: path.join(out, `hold_${id}_${kind}_1.png`), clip });
    await page.waitForTimeout(600);
  }
  await page.close();
};
const jobs = [floor, ...ids.split(',').map((id) => () => hold(id))];
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await j(); }));
console.log('console errors:', errors.length, errors.slice(0, 5));
await browser.close(); server.kill();
