import { listen } from '@colyseus/tools';
import { buildServer } from './server';
import { marks, tickStats } from './tickstats';

const port = Number(process.env.PORT || 2567);
await listen(buildServer(), port);
// netload asks for the server tick-time summary with SIGUSR2
process.on('SIGUSR2', () => console.log(`TICKSTATS ${JSON.stringify({ ...tickStats.summary(), rejoinAt: marks.rejoinAt })}`));
