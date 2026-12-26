import { WebSocketTransport, defineRoom, defineServer } from 'colyseus';
import { loadGameData } from './data';
import type { ArenaRules } from '@bf/shared';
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

/** Inbound message cap. Colyseus defaults to 4 KB; real client messages (lobby actions, <= 64 input frames) are far smaller
 *  than this, so it only bounds what a misbehaving client can make the server parse. */
export const WS_MAX_PAYLOAD = 64 * 1024;

/** `forceRules` is a test hook (see MatchRoomData). */
export function buildServer(options: { forceRules?: Partial<ArenaRules> } = {}) {
  const data = { ...loadGameData(), ...(options.forceRules ? { forceRules: options.forceRules } : {}) };
  class ConfiguredMatchRoom extends MatchRoom { protected override data = data; }
  return defineServer({
    transport: new WebSocketTransport({ maxPayload: WS_MAX_PAYLOAD, perMessageDeflate: { ...WS_DEFLATE, zlibDeflateOptions: { ...WS_DEFLATE.zlibDeflateOptions } } }),
    rooms: { match: defineRoom(ConfiguredMatchRoom) },
  });
}
export type GameServer = ReturnType<typeof buildServer>;
