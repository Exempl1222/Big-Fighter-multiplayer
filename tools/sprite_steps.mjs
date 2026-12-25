// Step-exact sprite captures: freezes the page clock and advances one sim tick per shot, so no hit frame is missed (screenshots are slower
// than the 30 Hz sim). The foe is kept beside the fighter, so the camera holds still on both.
//   node tools/sprite_steps.mjs <fighter> <out dir> [scenario,...] [foe] [--left] [--phase2] [--gap=<px>]     (needs `npm run build` first; scenarios run in parallel pages)
// Writes <out>/<scenario>_<nn>.png (crops at 2x) and <out>/log.json with the state, move and frame index behind every shot.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/')('playwright')); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const flags = process.argv.filter((a) => a.startsWith('--')); // --left: the fighter faces left; --phase2: a boss in its second phase
const LEFT = flags.includes('--left'), PHASE2 = flags.includes('--phase2');
const GAP = Number(flags.find((f) => f.startsWith('--gap='))?.slice(6) ?? 170); // foe distance; a wide gap shows a whole projectile move, wider crop and 12 more shots
const [id = 'tide', out = '/tmp/sprite-steps', only = '', foe = 'kael'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
mkdirSync(out, { recursive: true });
const KEY = { '<': LEFT ? 'KeyD' : 'KeyA', D: 'KeyL', '>': LEFT ? 'KeyA' : 'KeyD', v: 'KeyS', '^': 'KeyW', A: 'KeyJ', J: 'KeyK' };
const NPC = id.startsWith('npc-'); // campaign enemies: data/npcs/<name>.json; not pickable, so the match starts as Kael and swaps the def in
const file = NPC ? path.join(root, `data/npcs/${id.slice(4)}.json`) : ['characters', 'bosses'].map((d) => path.join(root, `data/${d}/${id}.json`)).find(existsSync); // campaign bosses live in data/bosses
const def = JSON.parse(readFileSync(file, 'utf8'));
const kit = (PHASE2 && def.phaseKits?.[`${id}@2`]) || {}, cmds = { ...def.commands, ...kit.commands }; // moves only the second phase has

// each step: hold/release keys, tick n (no shot) or shoot n ticks
const tap = (k) => [['down', KEY[k]], ['tick', 2], ['up', KEY[k]], ['tick', 1]];
const cmd = (seq) => [...seq].flatMap(tap);
// combo follow-ups (branches): Attack `n` times, then the direction plus Attack
const branch = (n, dir) => [...Array.from({ length: n }, () => [...tap('A'), ['tick', 4]]).flat(), ['down', KEY[dir]], ['down', KEY.A], ['tick', 1], ['up', KEY.A], ['shoot', 18], ['up', KEY[dir]]];
const SCEN = {
  branchUp1: branch(1, '^'), branchForward2: branch(2, '>'), branchDown2: branch(2, 'v'),
  idle: [['shoot', 2]],
  walk: [['down', KEY['>']], ['tick', 6], ['shoot', 30]],
  run: [...tap('>'), ['down', KEY['>']], ['tick', 8], ['shoot', 24]],
  runLeft: [...tap('<'), ['down', KEY['<']], ['tick', 8], ['shoot', 12]],
  runSword: [['item', 'sword'], ['tick', 2], ...tap('A'), ['tick', 12], ...tap('>'), ['down', KEY['>']], ['tick', 8], ['shoot', 8]],
  jump: [['down', KEY.J], ['tick', 1], ['up', KEY.J], ['shoot', 22]],
  chain: [...tap('A'), ['shoot', 4], ...tap('A'), ['shoot', 5], ...tap('A'), ['shoot', 20]],
  runAttack: [...tap('>'), ['down', KEY['>']], ['tick', 6], ['down', KEY.A], ['shoot', 14]],
  jumpAttack: [['down', KEY.J], ['tick', 1], ['up', KEY.J], ['tick', 5], ['down', KEY.A], ['shoot', 12]],
  defend: [['down', KEY.D], ['shoot', 9], ['hitstop', 5], ['shoot', 8]],
  getUp: [['state', 'lying'], ['shoot', 2], ['until', 'getUp'], ['shoot', 14]],
  roll: [['state', 'lying'], ['down', KEY['>']], ['until', 'getUp'], ['shoot', 16]],
  sword: [['item', 'sword'], ['tick', 2], ...tap('A'), ['tick', 12], ['shoot', 1], ['down', KEY['>']], ['tick', 8], ['shoot', 8], ['up', KEY['>']], ['tick', 6], ...tap('A'), ['shoot', 10]],
  swordChain: [['item', 'sword'], ['tick', 2], ...tap('A'), ['tick', 14], ...tap('A'), ['shoot', 6], ...tap('A'), ['shoot', 8], ...tap('A'), ['shoot', 14]],
  spearJump: [['item', 'spear'], ['tick', 2], ...tap('A'), ['tick', 14], ['down', KEY.J], ['tick', 1], ['up', KEY.J], ['tick', 5], ['down', KEY.A], ['shoot', 12]],
  crate: [['item', 'crate'], ['tick', 2], ...tap('A'), ['tick', 14], ['shoot', 1], ['down', KEY['>']], ['tick', 8], ['shoot', 4], ['up', KEY['>']], ['tick', 6], ...tap('A'), ['shoot', 10]],
  crateWalk: [['item', 'crate'], ['tick', 2], ...tap('A'), ['tick', 14], ['down', KEY['>']], ['tick', 4], ['shoot', 32]],
  crateJump: [['item', 'crate'], ['tick', 2], ...tap('A'), ['tick', 14], ['down', KEY.J], ['tick', 1], ['up', KEY.J], ['tick', 5], ['down', KEY.A], ['shoot', 12]],
  rockRun: [['item', 'rock'], ['tick', 2], ...tap('A'), ['tick', 14], ['shoot', 1], ...tap('>'), ['down', KEY['>']], ['tick', 4], ['shoot', 12], ...tap('A'), ['shoot', 6]],
  ...(def.phases ? { phaseChange: [['shoot', 1], ['hp', def.phases[0].below - 0.01], ['shoot', 60]] } : {}), // the boss crosses its health line: roar, then the new look
  ...Object.fromEntries(Object.entries(cmds).map(([c, m]) => [`sp_${m}`, [...cmd(c), ['shoot', Math.max(22, ((kit.moves?.[m] ?? def.moves[m])?.frames ?? []).reduce((n, f) => n + f.ticks, 0) + (GAP > 170 ? 16 : 4))]]])),
};
for (const s of ['harbour-docks', 'watchtower-road', 'hollow-keep', 'ember-shrine']) SCEN[`stage_${s}`] = [['stage', s], ['z', 4], ['tick', 4], ['shoot', 1], ['z', 110], ['tick', 4], ['shoot', 1]];

const port = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--bypass-lock', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.join(root, 'client'), stdio: 'ignore' });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch { /* not up */ } await new Promise((r) => setTimeout(r, 200)); }
const browser = await chromium.launch();
const log = {};
const errors = [];

async function run(name) {
  const steps = SCEN[name];
  const stage = steps.find((s) => s[0] === 'stage')?.[1] ?? 'training-yard';
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  await page.clock.install();
  await page.goto(`http://127.0.0.1:${port}/?test=1&p1=${NPC ? 'kael' : id}&p2=${foe}&stage=${stage}&res=2`);
  await page.waitForFunction(() => window.__bf && window.__bf.world, null, { timeout: 30000 });
  if (NPC) await page.evaluate((d) => window.__bf.setChars(d, window.__bf.world.fighters[1].def), def);
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  let z = 110;
  const hold = () => page.evaluate(([zz, first, side, GAP]) => {
    const w = window.__bf.world; const [a, b] = w.fighters;
    if (first) { a.x = 700; a.z = zz; a.mp = 300; a.hp = 9999; a.state = 'idle'; a.moveId = null; w.items.length = 0; }
    b.x = a.x + GAP * side; b.z = zz; b.y = 0; b.hp = 9999; b.state = 'idle'; b.moveId = null;
    return w.tick;
  }, [z, false, LEFT ? -1 : 1, GAP]);
  const tick = async () => {
    const t0 = await hold();
    for (let i = 0; i < 12; i++) { await page.clock.runFor(17); if ((await page.evaluate(() => window.__bf.world.tick)) > t0) return; }
    throw new Error(`${name}: the sim did not step`);
  };
  await page.evaluate(() => { const w = window.__bf.world; const a = w.fighters[0]; a.x = 700; a.z = 110; a.mp = 300; a.hp = 9999; w.items.length = 0; });
  await page.evaluate(([side, p2]) => { const w = window.__bf.world; const a = w.fighters[0]; a.facing = side; if (p2) a.def = w.defs[p2]; }, [LEFT ? -1 : 1, PHASE2 ? `${id}@2` : null]);
  for (let i = 0; i < 45; i++) await tick(); // let the camera settle
  let n = 0;
  log[name] = [];
  for (const [op, v] of steps) {
    if (op === 'down') await page.keyboard.down(v);
    else if (op === 'up') await page.keyboard.up(v);
    else if (op === 'tick') for (let i = 0; i < v; i++) await tick();
    else if (op === 'z') { z = v; await page.evaluate((q) => { window.__bf.world.fighters[0].z = q; }, v); }
    else if (op === 'item') await page.evaluate((k) => { const a = window.__bf.world.fighters[0]; window.__bf.item(k, a.x + 12, a.z); }, v);
    else if (op === 'state') await page.evaluate((s) => { const f = window.__bf.world.fighters[0]; f.state = s; f.stateTick = 0; f.moveId = null; }, v);
    else if (op === 'hp') await page.evaluate((k) => { const f = window.__bf.world.fighters[0]; f.hp = f.def.stats.hp * k; }, v);
    else if (op === 'hitstop') await page.evaluate((k) => { window.__bf.world.fighters[0].hitstop = k; }, v); // the freeze a blocked hit causes
    else if (op === 'until') { for (let i = 0; i < 90 && (await page.evaluate(() => window.__bf.world.fighters[0].state)) !== v; i++) await tick(); }
    else if (op === 'shoot') for (let i = 0; i < v; i++) {
      await tick();
      await page.screenshot({ path: path.join(out, `${name}_${String(n++).padStart(2, '0')}.png`), clip: { x: GAP > 170 ? 180 : LEFT ? 330 : 230, y: name.startsWith('stage') ? 60 : 200, width: GAP > 170 ? 600 : 420, height: name.startsWith('stage') ? 440 : 300 } });
      log[name].push(await page.evaluate(() => { const f = window.__bf.world.fighters[0]; return [f.state, f.moveId, f.frame ?? f.moveFrame ?? null, Math.round(f.x), Math.round(f.y)]; }));
    }
  }
  await page.close();
}

const todo = (only ? only.split(',') : Object.keys(SCEN)).filter((n) => SCEN[n]);
await Promise.all(Array.from({ length: 4 }, async () => { while (todo.length) { const n = todo.shift(); try { await run(n); } catch (e) { errors.push(`${n}: ${e.message}`); } } }));
writeFileSync(path.join(out, 'log.json'), JSON.stringify(log));
for (const [n, l] of Object.entries(log)) console.log(n.padEnd(22), l.map((x) => x[1] ?? x[0]).filter((v, i, a) => v !== a[i - 1]).join(' > '), l.length);
console.log('errors:', errors.length, errors.slice(0, 5));
await browser.close();
server.kill();
