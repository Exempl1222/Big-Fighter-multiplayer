import { listen } from '@colyseus/tools';
import { buildServer } from './server';
import { marks, tickStats } from './tickstats';

const port = Number(process.env.PORT || 2567);
await listen(buildServer(), port);
// netload asks for the server tick-time summary by writing "stats" to stdin (BF_STATS_STDIN=1). Not a signal: Colyseus
// treats SIGINT, SIGTERM and SIGUSR2 as graceful-shutdown signals, so SIGUSR2 also closed every room.
if (process.env.BF_STATS_STDIN === '1') {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d: string) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line === 'stats') console.log(`TICKSTATS ${JSON.stringify({ ...tickStats.summary(), rejoinAt: marks.rejoinAt })}`);
    }
  });
}
