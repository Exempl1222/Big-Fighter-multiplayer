// Pose contact sheet screenshot. Usage: node tools/pose_sheet.mjs <url-base> <out.png> [poses]
// Env: HELD=sword|spear|boomerang (draw the pickup in hand), FRAMES=1 (draw sprite frames where a fighter has them), ONLY=<fighter id> (one row), NOGEAR=1 (no scarf/gear, to measure the body), GROUND=1 (solid floor + 88 px standing-height guide), DSF=2 (sharper), NPCS=1.
// If 'playwright' does not resolve from the repo, run with NODE_PATH=/opt/node-tools/node_modules
// (this script falls back to that location automatically).
import { createRequire } from 'node:module';

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/')('playwright'));
}

const [base, out, poses] = process.argv.slice(2);
if (!base || !out) {
  console.error('usage: node tools/pose_sheet.mjs <url-base> <out.png> [poses]');
  process.exit(2);
}
const url = `${base.replace(/\/$/, '')}/?scene=sheet${process.env.NPCS ? '&npcs=1' : ''}${process.env.ONLY ? `&only=${encodeURIComponent(process.env.ONLY)}` : ''}${process.env.GROUND ? '&ground=1' : ''}${process.env.NOGEAR ? '&nogear=1' : ''}${process.env.FRAMES ? '&frames=1' : ''}${process.env.HELD ? `&held=${process.env.HELD}` : ''}${poses ? `&poses=${encodeURIComponent(poses)}` : ''}`;
const browser = await chromium.launch();
let failed = false;
try {
  const page = await browser.newPage({ deviceScaleFactor: Number(process.env.DSF ?? 1) });
  page.on('console', (m) => { if (m.type() === 'error') console.error('console error:', m.text()); });
  page.on('pageerror', (e) => { failed = true; console.error('page error:', e.message); });
  await page.goto(url);
  await page.waitForFunction(() => window.__sheetReady === true, null, { timeout: 30000 });
  const canvas = page.locator('canvas');
  const box = await canvas.boundingBox();
  await page.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
  await page.waitForTimeout(100);
  await canvas.screenshot({ path: out });
  console.log('wrote', out);
} catch (e) {
  failed = true;
  console.error(e.message);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
