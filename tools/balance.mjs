// Bot balance round-robin. Runs shared/test/balance.test.ts under vitest (the shared code is TS; no tool imports it directly).
// Env: SEEDS=20 PROFILE=normal TICK_CAP=5400 STOCKS=1 OUT=tools/balance-out.json
import { spawnSync } from 'node:child_process';
const r = spawnSync('npx', ['vitest', 'run', 'shared/test/balance.test.ts'], {
  stdio: 'inherit', env: { ...process.env, BALANCE: '1' },
});
process.exit(r.status ?? 1);
