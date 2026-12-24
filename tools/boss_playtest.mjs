// Plays a campaign stage's boss wave for real (its own AI) and photographs it: node tools/boss_playtest.mjs <boss> <stage index> <out dir>
// (needs `npm run build` first). Earlier waves are skipped by zeroing their HP. Shots: phase 1, the health line crossed, phase 2, both facings.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/')('playwright')); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [boss = 'solstice', stage = '3', out = '/tmp/boss'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const port = 4300 + Math.floor(Math.random() * 500);
const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--bypass-lock', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.join(root, 'client'), stdio: 'ignore' });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch { /* not up */ } await new Promise((r) => setTimeout(r, 200)); }
const browser = await chromium.launch(), errors = [], bad = new Set();
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => errors.push(String(e)));
page.on('response', (r) => { if (r.status() >= 400) bad.add(r.url()); });
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?test=1&campaign=normal&p1=kael&cstage=${stage}&res=2`);
await page.waitForFunction(() => window.__bfCampaign?.world?.campaign, null, { timeout: 60000 });
console.log('loaded in', Date.now() - t0, 'ms');
const poke = () => page.evaluate((id) => {
  const w = window.__bfCampaign.world, b = w.fighters.find((f) => f.def.id.split('@')[0] === id);
  w.fighters[0].hp = w.fighters[0].def.stats.hp;
  if (!b) for (const f of w.fighters) if (f.ai && f.team === 1) f.hp = Math.min(f.hp, 0.5);
  if (!b) for (const f of w.fighters) if (f.ai && f.team === 1 && f.state !== 'ko') { f.hp = 0; f.state = 'ko'; f.stateTick = 0; f.moveId = null; }
  return b ? { def: b.def.id, state: b.state, move: b.moveId, facing: b.facing, hp: b.hp, phase: b.phase, x: Math.round(b.x) } : { wave: w.campaign.wave, phase: w.campaign.phase, n: w.fighters.length };
}, boss);
let s;
for (let i = 0; i < 240; i++) { s = await poke(); if (s.def) break; await page.waitForTimeout(250); }
console.log('boss wave:', JSON.stringify(s));
const seen = new Set();
const watch = async (tag, n) => { for (let i = 0; i < n; i++) { s = await poke(); if (s.move) seen.add(`${s.def} ${s.move} ${s.facing > 0 ? 'right' : 'left'}`); await page.screenshot({ path: path.join(out, `${tag}_${String(i).padStart(2, '0')}.png`) }); await page.waitForTimeout(120); } };
if (s.def) {
  // the player walks from one side of the boss to the other, so both facings show
  const cross = (dx) => page.evaluate(([id, d]) => { const w = window.__bfCampaign.world, b = w.fighters.find((f) => f.def.id.split('@')[0] === id); w.fighters[0].x = Math.max(60, Math.min(w.stage.width - 60, b.x + d)); w.fighters[0].z = b.z; }, [boss, dx]);
  await cross(-160); await watch('p1left', 14); await cross(160); await watch('p1right', 14);
  await page.evaluate((id) => { const b = window.__bfCampaign.world.fighters.find((f) => f.def.id === id); b.hp = Math.floor(b.def.stats.hp * b.def.phases[0].below) - 1; }, boss);
  await watch('change', 14); await cross(-160); await watch('p2left', 14); await cross(160); await watch('p2right', 14);
}
console.log([...seen].sort().join('\n'));
console.log('last:', JSON.stringify(s), 'errors:', errors.length, errors.slice(0, 3), 'missing files:', [...bad]);
await browser.close(); server.kill();
