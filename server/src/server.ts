import { WebSocketTransport, defineRoom, defineServer } from 'colyseus';
import { loadGameData } from './data';
import { MatchRoom } from './MatchRoom';

/**
 * A snapshot (every 30 ticks) is ~70 KB of JSON with 8 fighters (mostly each fighter's 90-entry `history`), which is
 * ~60 KB/s per client uncompressed but ~2-3 KB compressed. Colyseus turns permessage-deflate off by default; turn it
 * on, without context takeover (bounded memory per client) and only for messages above the threshold, so the tiny
 * per-tick TickInputs/checksum messages are not compressed.
 */
export const WS_DEFLATE = {
  threshold: 512,
  serverNoContextTakeover: true,
  clientNoContextTakeover: true,
  zlibDeflateOptions: { level: 3 },
} as const;

export function buildServer() {
  const data = loadGameData();
  class ConfiguredMatchRoom extends MatchRoom { protected data = data; }
  return defineServer({
    transport: new WebSocketTransport({ perMessageDeflate: { ...WS_DEFLATE, zlibDeflateOptions: { ...WS_DEFLATE.zlibDeflateOptions } } }),
    rooms: { match: defineRoom(ConfiguredMatchRoom) },
  });
}
export type GameServer = ReturnType<typeof buildServer>;
