import type { BoutId } from './bracket';
import type { Difficulty } from './campaign';
import type { LobbyRulesState } from './lobby';
import type { ArenaRules } from './rules';
import type { Rng } from './rng';
import type { WorldSnapshot } from './snapshot';

/** Clients run ahead of the server by one-way latency + this margin (ticks). */
export const LEAD_MARGIN_TICKS = 2;
export const SNAPSHOT_EVERY = 30;
export const CHECKSUM_EVERY = 10;
export const REDUNDANT_INPUTS = 8;
/** Ticks between pressing a button and the tick it is applied to (Ruling R4). Tunable per client. */
export const DEFAULT_INPUT_DELAY = 1;
export const MAX_SEATS = 8;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * TICK CONVENTION (binding for client and server).
 * `world.tick` is the number of ticks simulated so far. With world.tick === T, `step()` simulates tick T+1
 * using the input stored for tick T+1, then world.tick becomes T+1. "Tick t" is therefore the t-th step.
 * A tick is "already simulated" iff t <= world.tick; inputs for such ticks are dropped by the server.
 * Everything tagged with a tick (TickInputs, ChecksumMsg, SnapshotMsg) refers to the world AFTER that tick
 * was simulated, i.e. world.tick === msg.tick.
 */

/** client -> server. frames[k] is this seat's input for tick `fromTick + k` (last REDUNDANT_INPUTS frames,
 *  ending at fromTick + frames.length - 1). Bits are Button flags, masked to 0..127 by the server. */
export interface ClientInput { fromTick: number; frames: number[]; /** which of the sender's local seats (default 0) */ local?: number }

/** Most human seats one connection may own (two players on one keyboard / two pads). The wire field `local`
 *  (0 = the connection's first seat, 1 = its second) picks which seat a pick / ready / team / input message is for. */
export const MAX_LOCAL_SEATS = 2;

/** server -> client: `seat` is the connection's first seat; `seats[local]` lists every seat it owns, in local order. */
export interface SeatMsg { seat: number; seats: number[] }

/** server -> all. `inputs[i]` is the input used for tick `tick` by seat i (seat index = fighter id).
 *  `lateSeats` lists seats whose input for `tick` had not arrived (their previous input was repeated). */
export interface TickInputs { tick: number; inputs: number[]; lateSeats: number[] }

export interface ChecksumMsg { tick: number; sum: number }

/** World state AFTER `tick` was simulated. */
export interface SnapshotMsg { tick: number; snap: WorldSnapshot }

export interface MatchStart {
  seed: number; stageId: string; seats: { seat: number; defId: string; team: number }[]; startTick: 0;
  /** Omitted = CLASSIC_RULES (one life, no timer). */
  rules?: ArenaRules;
  /** Online co-op: this match is campaign stage `stage` (stageId is that stage's arena); every seat is a player (team 0). */
  campaign?: CampaignMatch;
  /** Online tournament: this match is one bout. `from[i]` = the lobby seat that plays match seat i; everyone else watches. */
  bout?: BoutId & { from: number[] };
}

/** A co-op campaign stage played online. `lives` = shared lives carried in (omitted = the difficulty's starting lives). */
export interface CampaignMatch { stage: number; difficulty: Difficulty; lives?: number }

/** 4 letters from ROOM_CODE_ALPHABET (no I, no O), drawn from the supplied seeded RNG. */
export function makeRoomCode(rng: Rng): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += ROOM_CODE_ALPHABET[Math.floor(rng.next() * ROOM_CODE_ALPHABET.length)];
  return s;
}

/** server -> clients on every lobby change. `host` is the seat number of the host, always a human; only the host may add
 *  bots and begin. It starts as the creator and passes to the first remaining human when the host leaves. */
export interface LobbySeat { seat: number; name: string; defId: string; team: number; ready: boolean; connected: boolean; bot: boolean }
export interface LobbyMsg extends LobbyRulesState { code: string; host: number; seats: LobbySeat[] }
