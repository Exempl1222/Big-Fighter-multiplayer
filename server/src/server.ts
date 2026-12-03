import { defineRoom, defineServer } from 'colyseus';
import { loadGameData } from './data';
import { MatchRoom } from './MatchRoom';

export function buildServer() {
  const data = loadGameData();
  class ConfiguredMatchRoom extends MatchRoom { protected data = data; }
  return defineServer({ rooms: { match: defineRoom(ConfiguredMatchRoom) } });
}
export type GameServer = ReturnType<typeof buildServer>;
