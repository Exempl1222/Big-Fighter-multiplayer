import {
  BOT_DIFFICULTIES, DIFFICULTIES, TICK_HZ, beginBlocker, type ArenaRules, type BotDifficulty, type Difficulty, type LobbyMsg, type LobbySeat, type TeamPreset, type TourneySide,
} from '@bf/shared';
import { ROOM_CODE_ALPHABET } from '@bf/shared';
import { stageName } from '../gameData';

export const CODE_LENGTH = 4;

export function sortedSeats(seats: readonly LobbySeat[]): LobbySeat[] {
  return [...seats].sort((a, b) => a.seat - b.seat);
}

/** True when `mySeat` is the host seat named by the lobby message (the host is always a human and can change). */
export function isHost(mySeat: number | null, hostSeat: number): boolean {
  return mySeat !== null && mySeat === hostSeat;
}

/** Mirrors the server's `begin` rule exactly (shared beginBlocker): host only, at least 2 seats (1 in a campaign or tournament), every seat ready (bots always
 *  count as ready), and in team mode at least 2 teams. */
export function canBegin(lobby: Pick<LobbyMsg, 'seats' | 'host' | 'rules'> & Partial<Pick<LobbyMsg, 'coop' | 'tourney'>>, mySeat: number | null): boolean {
  return isHost(mySeat, lobby.host) && beginBlocker(lobby.seats, lobby.rules.mode, lobby.coop ?? null, lobby.tourney ?? null) === null;
}

/** The preset the Mode button switches to next: FFA -> 2 teams -> 4 teams -> FFA. */
export function nextPreset(lobby: Pick<LobbyMsg, 'seats' | 'rules'>): TeamPreset {
  if (lobby.rules.mode === 'ffa') return 'two-teams';
  return new Set(lobby.seats.map((s) => s.team)).size <= 2 ? 'four-teams' : 'ffa';
}

export const STOCK_CHOICES = [1, 2, 3, 4, 5] as const;
/** 0 = no limit. */
export const TIME_CHOICES = [0, 120 * TICK_HZ, 180 * TICK_HZ, 300 * TICK_HZ] as const;

const cycle = <T>(list: readonly T[], cur: T): T => list[(list.indexOf(cur) + 1) % list.length]!;
export const nextStocks = (n: number): number => cycle<number>(STOCK_CHOICES, n);
export const nextTime = (t: number): number => cycle<number>(TIME_CHOICES, t);
export const nextDifficulty = (d: BotDifficulty): BotDifficulty => cycle(BOT_DIFFICULTIES, d);
/** What the room plays: a co-op campaign difficulty, a tournament with so many a side, or an arena match (null). */
export type RoomPlay = Difficulty | TourneySide | null;
export const roomPlay = (l: Pick<LobbyMsg, 'coop' | 'tourney'>): RoomPlay => l.coop ?? l.tourney;
/** Arena -> campaign on easy -> normal -> hard -> tournament 1v1 -> 2v2 -> arena. */
export const nextPlay = (p: RoomPlay): RoomPlay => cycle<RoomPlay>([null, ...DIFFICULTIES, 1, 2], p);
export const playLabel = (p: RoomPlay): string => (p === null ? 'Arena' : typeof p === 'number' ? `Tournament ${p}v${p}` : `Campaign ${p}`);

/** m:ss from ticks, rounding partial seconds up (a timer never shows 0:00 while time is left). */
export function formatClock(ticks: number): string {
  const secs = Math.max(0, Math.ceil(ticks / TICK_HZ));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

export function modeLabel(lobby: Pick<LobbyMsg, 'seats' | 'rules'>): string {
  return lobby.rules.mode === 'ffa' ? 'Free-for-all' : `${new Set(lobby.seats.map((s) => s.team)).size} teams`;
}

/** One-line rules summary for guests (the host sees the buttons). */
export function rulesSummary(lobby: Pick<LobbyMsg, 'seats' | 'rules' | 'botDifficulty'> & Partial<Pick<LobbyMsg, 'coop' | 'tourney'>>): string {
  if (lobby.coop) return `Co-op campaign (${lobby.coop}) | up to 4 players | bots ${lobby.botDifficulty}`;
  const r: ArenaRules = lobby.rules;
  const stocks = r.stocks === 1 ? '1 life' : `${r.stocks} stocks`;
  const time = r.timeLimitTicks === 0 ? 'no time limit' : formatClock(r.timeLimitTicks);
  return `${lobby.tourney ? playLabel(lobby.tourney) : modeLabel(lobby)} | ${stocks} | ${time} | ${stageName(r.stageId)} | bots ${lobby.botDifficulty}`;
}

/** One typed character -> an uppercase room-code letter, or null if it is not one. */
export function acceptCodeChar(ch: string): string | null {
  if (ch.length !== 1) return null;
  const c = ch.toUpperCase();
  return ROOM_CODE_ALPHABET.includes(c) ? c : null;
}

/** Apply a KeyboardEvent.key to the code being typed. */
export function typeCode(code: string, key: string): string {
  if (key === 'Backspace') return code.slice(0, -1);
  const c = acceptCodeChar(key);
  return c !== null && code.length < CODE_LENGTH ? code + c : code;
}

/** A gamepad press (as an arrow key code) applied to the code: Up / Down turns the last letter, Right adds one, Left removes one. Null: not a typing press. */
export function padCode(code: string, press: string): string | null {
  const abc = ROOM_CODE_ALPHABET;
  if (press === 'ArrowRight') return code.length < CODE_LENGTH ? code + abc[0] : code;
  if (press === 'ArrowLeft') return code.slice(0, -1);
  if (press !== 'ArrowUp' && press !== 'ArrowDown') return null;
  if (code === '') return abc[0]!;
  const i = abc.indexOf(code.at(-1)!) + (press === 'ArrowDown' ? 1 : -1);
  return code.slice(0, -1) + abc[(i + abc.length) % abc.length];
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => ROOM_CODE_ALPHABET.includes(c));
}

/** Label drawn above each fighter in an online match, by fighter id: "YOU" on mine ("YOU 1" / "YOU 2" when two players share
 *  this machine, in local order); "P<n>" on the others when there are 3+ seats (with 2 seats the other fighter needs no label). */
export function seatTags(mine: number | readonly number[], seats: number): string[] {
  const locals = typeof mine === 'number' ? [mine] : mine;
  return Array.from({ length: seats }, (_, i) => {
    const k = locals.indexOf(i);
    if (k >= 0) return locals.length > 1 ? `YOU ${k + 1}` : 'YOU';
    return seats > 2 ? `P${i + 1}` : '';
  });
}
