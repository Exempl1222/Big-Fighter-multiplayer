import { listen } from '@colyseus/tools';
import { buildServer } from './server';

const port = Number(process.env.PORT || 2567);
await listen(buildServer(), port);
