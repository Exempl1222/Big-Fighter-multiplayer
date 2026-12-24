// Playtest screenshots for a fighter's sprites: boots the built client (vite preview), starts a local match and captures
// idle, walk, jump, basic attacks, every special (typed as its D-command) and the get-up roll, then a video of the walk and run (locomotion.webm).
//   node tools/sprite_playtest.mjs <fighter id> <out dir> [opponent id]      (needs `npm run build` first; Playwright is the global one)
// Writes <out>/<name>_<n>.png (full 960x540 frames) and prints each shot's move id; montage them with PIL (see docs/art/SPRITE-PIPELINE.md).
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
const [id = 'tide', out = '/tmp/sprite-playtest', foe = 'kael'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const port = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--bypass-lock', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.join(root, 'client'), stdio: 'ignore' });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch { /* not up */ } await new Promise((r) => setTimeout(r, 200)); }
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${port}/?test=1&p1=${id}&p2=${foe}&stage=training-yard`);
await page.waitForFunction(() => window.__bf && window.__bf.world, null, { timeout: 20000 });

const wait = (ms) => page.waitForTimeout(ms);
const reset = async () => { await page.evaluate(() => { const f = window.__bf.world.fighters; f[0].x = 300; f[0].z = 110; f[0].mp = 300; f[0].hp = 9999; f[0].state = 'idle'; f[0].moveId = null; f[0].y = 0; f[0].vy = 0; f[1].x = 560; f[1].z = 110; f[1].hp = 9999; f[1].state = 'idle'; f[1].moveId = null; }); await wait(250); };
const info = () => page.evaluate(() => { const f = window.__bf.world.fighters[0]; return `${f.state}/${f.moveId ?? '-'}/vy${f.vy.toFixed(1)}`; });
const tap = async (k) => { await page.keyboard.down(k); await wait(45); await page.keyboard.up(k); await wait(25); };
const KEY = { D: 'KeyL', '>': 'KeyD', v: 'KeyS', '^': 'KeyW', A: 'KeyJ', J: 'KeyK' };
const shots = async (name, n, gap = 70) => { const log = []; for (let i = 0; i < n; i++) { await page.screenshot({ path: path.join(out, `${name}_${i}.png`) }); log.push(await info()); await wait(gap); } console.log(name.padEnd(12), log.join('  ')); };

await reset(); await shots('idle', 1, 0);
await page.keyboard.down('KeyD'); await wait(300); await shots('walk', 2, 120); await page.keyboard.up('KeyD'); await reset();
await tap('KeyK'); await shots('jump', 5, 80); await wait(500); await reset();
await tap('KeyJ'); await shots('attack1', 4, 60); await wait(400); await reset();
for (const [name, seq] of [['attack2', 'AA'], ['attack3', 'AAA']]) { for (const c of seq) { await tap(KEY[c]); await wait(60); } await shots(name, 4, 60); await wait(500); await reset(); }
await tap('KeyD'); await wait(40); await page.keyboard.down('KeyD'); await wait(500); await shots('run', 2, 100); await page.keyboard.up('KeyD'); await reset(); // run = double tap forward (each tap held past one 30 Hz tick)
const commands = await page.evaluate(() => window.__bf.world.fighters[0].def.commands);
for (const [cmd, move] of Object.entries(commands)) {
  await reset();
  for (const c of cmd) { await tap(KEY[c]); }
  await shots(`sp_${move}`, 8, 75); await wait(600);
}
// get-up roll: put the fighter on the floor holding forward
await reset();
await page.evaluate(() => { const f = window.__bf.world.fighters[0]; f.state = 'lying'; f.stateTick = 0; f.moveId = null; });
await page.keyboard.down('KeyD');
await page.waitForFunction(() => window.__bf.world.fighters[0].state === 'getUp', null, { timeout: 5000 }); // the roll itself is ~10 ticks: shoot back to back
await shots('roll', 8, 0); await page.keyboard.up('KeyD');
// walk and run on video at full speed: slide, shake and frozen arms show in motion, not in stills (docs/art/SPRITE-REVIEW.md)
const vctx = await browser.newContext({ viewport: { width: 960, height: 540 }, recordVideo: { dir: out, size: { width: 960, height: 540 } } });
const vpage = await vctx.newPage();
vpage.on('pageerror', (e) => errors.push(String(e)));
await vpage.goto(`http://127.0.0.1:${port}/?test=1&p1=${id}&p2=${foe}&stage=training-yard`);
await vpage.waitForFunction(() => window.__bf && window.__bf.world, null, { timeout: 20000 });
await vpage.evaluate(() => { const f = window.__bf.world.fighters; f[0].x = 150; f[0].z = 110; f[1].x = 2000; f[1].z = 20; });
await vpage.waitForTimeout(400);
await vpage.keyboard.down('KeyD'); await vpage.waitForTimeout(2000); await vpage.keyboard.up('KeyD'); await vpage.waitForTimeout(400);
await vpage.evaluate(() => { const f = window.__bf.world.fighters[0]; f.x = 150; f.state = 'idle'; });
// double tap: each tap is held past one 30 Hz tick, or the sim never sees it (keyboard.press is too short and the clip only walked)
await vpage.keyboard.down('KeyD'); await vpage.waitForTimeout(90); await vpage.keyboard.up('KeyD'); await vpage.waitForTimeout(90);
await vpage.keyboard.down('KeyD'); await vpage.waitForTimeout(400);
const runState = await vpage.evaluate(() => window.__bf.world.fighters[0].state);
await vpage.waitForTimeout(2100); await vpage.keyboard.up('KeyD');
console.log('video run state:', runState);
await vpage.waitForTimeout(300);
const vid = vpage.video();
await vctx.close();
if (vid) { const { renameSync } = await import('node:fs'); renameSync(await vid.path(), path.join(out, 'locomotion.webm')); console.log('video: ' + path.join(out, 'locomotion.webm')); }
console.log('console errors:', errors.length, errors.slice(0, 3));
await browser.close(); server.kill();
