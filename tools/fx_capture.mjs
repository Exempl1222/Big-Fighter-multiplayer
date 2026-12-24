// Captures move effects for the before/after sheet: node tools/fx_capture.mjs <outDir> [scenario,...]
// Boots the dev server, triggers each signature move in a local match and screenshots the canvas at several delays.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/')('playwright')); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] ?? 'fx-shots');
const only = process.argv[3]?.split(',');
fs.mkdirSync(out, { recursive: true });

// keys: defend L, down S, jump K, attack J. D>J = L + D + K ; DvJ = L + S + K ; DvA = L + S + J
const SCEN = {
  glyph: { p1: 'morrow', p2: 'kael', keys: ['KeyL', 'KeyD', 'KeyK'], at: [[300, 120], [480, 120]], shots: [350, 700, 1300] },
  iaido: { p1: 'sable', p2: 'kael', keys: ['KeyL', 'KeyD', 'KeyK'], at: [[300, 120], [420, 120]], shots: [60, 150, 250, 450], charge: 400 },
  detonation: { p1: 'pyra', p2: 'kael', keys: ['KeyL', 'KeyS', 'KeyK'], at: [[300, 120], [380, 120]], shots: [100, 250, 400, 600] },
  thorns: { p1: 'wren', p2: 'kael', keys: ['KeyL', 'KeyS', 'KeyK'], at: [[300, 120], [700, 120]], shots: [250, 500, 900] },
  icepillars: { p1: 'tide', p2: 'kael', keys: ['KeyL', 'KeyS', 'KeyJ'], at: [[300, 120], [480, 120]], shots: [300, 500, 800] },
  tidalwave: { p1: 'tide', p2: 'kael', keys: ['KeyL', 'KeyD', 'KeyK'], at: [[300, 120], [700, 120]], shots: [250, 500, 800] },
  tornado: { p1: 'kael', p2: 'brakka', keys: ['KeyL', 'KeyS', 'KeyK'], at: [[300, 120], [560, 120]], shots: [300, 600, 1000] },
  tidalwave_left: { p1: 'tide', p2: 'kael', keys: ['KeyL', 'KeyA', 'KeyK'], at: [[700, 120], [300, 120]], shots: [250, 500, 800] },
  freeze_brakka: { p1: 'tide', p2: 'brakka', keys: ['KeyL', 'KeyS', 'KeyJ'], at: [[300, 120], [480, 120]], shots: [300, 500, 800] },
  // 2026-12-05 fixes (docs/CHARACTER-FIXES.md); run with FXQ='&boxes=1' to see the sim's boxes under the effects
  steamvent: { p1: 'rook', p2: 'kael', keys: ['KeyL', 'KeyS', 'KeyK'], at: [[400, 120], [560, 120]], shots: [200, 300, 450, 700] },
  nightfall: { p1: 'vesh', p2: 'kael', keys: ['KeyL', 'KeyW', 'KeyJ'], at: [[300, 120], [350, 120]], shots: [130, 200, 300, 500] },
  phoenix: { p1: 'pyra', p2: 'kael', keys: ['KeyL', 'KeyW', 'KeyJ'], at: [[300, 120], [360, 120]], shots: [130, 200, 300, 500] },
  kindle: { p1: 'pyra', p2: 'kael', keys: ['KeyL', 'KeyS', 'KeyJ'], at: [[300, 120], [380, 120]], shots: [150, 250, 400] },
  embers: { p1: 'pyra', p2: 'kael', keys: ['KeyL', 'KeyD', 'KeyJ'], at: [[300, 120], [600, 120]], shots: [250, 450, 700] },
  wildsong: { p1: 'wren', p2: 'kael', keys: ['KeyL', 'KeyW', 'KeyK'], at: [[300, 120], [400, 120]], shots: [700, 1000, 1400] },
  avalanche: { p1: 'brakka', p2: 'kael', keys: ['KeyL', 'KeyD', 'KeyK'], at: [[300, 120], [370, 120]], shots: [200, 400, 800] },
  dive: { p1: 'pyra', p2: 'kael', keys: ['KeyL', 'KeyD', 'KeyK'], at: [[300, 120], [480, 120]], shots: [340, 380, 420, 460, 500, 540, 580, 620] },
  ward: { p1: 'echo', p2: 'kael', keys: ['KeyL', 'KeyD', 'KeyK'], at: [[300, 120], [600, 120]], shots: [300, 700] },
};

const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.join(root, 'client'), stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;
for (let i = 0; i < 150; i++) { try { if ((await fetch(base)).ok) break; } catch { /* not up */ } await new Promise((r) => setTimeout(r, 200)); }
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [name, s] of Object.entries(SCEN)) {
    if (only && !only.includes(name)) continue;
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(`${base}?test=1&p1=${s.p1}&p2=${s.p2}&stage=training-yard${process.env.FXQ ?? ""}`);
    await page.waitForFunction(() => window.__bf?.world, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.evaluate(([a, b]) => { const w = window.__bf.world; window.__bf.place(0, a[0], a[1]); window.__bf.place(1, b[0], b[1]); w.fighters[0].facing = a[0] > b[0] ? -1 : 1; w.fighters[0].mp = 999; w.fighters[1].hp = 9999; w.fighters[1].mp = 0; }, s.at);
    for (const k of s.keys) await page.keyboard.down(k);
    await page.waitForTimeout(s.charge ?? 120);
    for (const k of [...s.keys].reverse()) await page.keyboard.up(k);
    let t = 0;
    for (const d of s.shots) {
      await page.waitForTimeout(d - t); t = d;
      await page.screenshot({ path: path.join(out, `${name}-${d}.png`) });
    }
    if (errs.length) console.log(name, 'ERRORS', errs);
    await page.close();
    console.log('shot', name);
  }
} finally { await browser.close(); server.kill(); }
