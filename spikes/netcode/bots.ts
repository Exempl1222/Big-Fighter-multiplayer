import { Client } from '@colyseus/sdk';

const arg = (n: string, d: number) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? Number(process.argv[i + 1]) : d;
};
const N = arg('clients', 8);
const SECONDS = arg('seconds', 20);
const URL = process.env.SPIKE_URL ?? 'ws://localhost:2567';

const gaps: number[] = [];
const rooms: any[] = [];

async function main() {
  const client = new Client(URL);
  for (let i = 0; i < N; i++) {
    const room = await client.joinOrCreate('spike');
    rooms.push(room);
  }
  console.log(`joined ${rooms.length}/${N} clients`);
  const sendTimers = rooms.map((room) =>
    setInterval(() => room.send('input', Math.floor(Math.random() * 16)), 100),
  );
  // measure after a 1 s warm-up (initial full-state sync is not a patch)
  const start = performance.now();
  rooms.forEach((room) => {
    let last = 0;
    room.onStateChange(() => {
      const now = performance.now();
      if (now - start > 1000) {
        if (last) gaps.push(now - last);
        last = now;
      }
    });
  });
  await new Promise((r) => setTimeout(r, SECONDS * 1000));
  sendTimers.forEach(clearInterval);
  await Promise.all(rooms.map((r) => r.leave()));
  gaps.sort((a, b) => a - b);
  const q = (p: number) => gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))];
  const ok = rooms.length === N && q(0.95) <= 75 && gaps[gaps.length - 1] <= 150;
  console.log(
    `clients=${rooms.length} p50=${q(0.5).toFixed(1)}ms p95=${q(0.95).toFixed(1)}ms max=${gaps[gaps.length - 1].toFixed(1)}ms samples=${gaps.length}`,
  );
  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error('bots failed:', e?.message ?? e);
  process.exit(1);
});
