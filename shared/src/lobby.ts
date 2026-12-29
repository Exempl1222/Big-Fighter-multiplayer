import type { BotDifficulty } from './bot';
import type { BoutId, Bracket } from './bracket';
import type { Difficulty } from './campaign';
import type { MatchResult } from './arena';
import type { ArenaRules, TeamMode } from './rules';

/** Lobby helpers shared by the server (authority) and the client (button states), so the two cannot disagree. */

export type TeamPreset = 'ffa' | 'two-teams' | 'four-teams';
export const TEAM_PRESETS: readonly TeamPreset[] = ['ffa', 'two-teams', 'four-teams'];

export type LobbyPhase = 'lobby' | 'match' | 'results';

/** Team for `seat` under a preset: ffa = own team, two-teams = seat % 2, four-teams = seat % 4. */
export function presetTeam(preset: TeamPreset, seat: number): number {
  return preset === 'two-teams' ? seat % 2 : preset === 'four-teams' ? seat % 4 : seat;
}

export const presetMode = (preset: TeamPreset): TeamMode => (preset === 'ffa' ? 'ffa' : 'teams');

/**
 * Team for a new bot at `seat`. ffa: its own seat. teams: the smallest of the teams in use (lowest team on a tie);
 * with fewer than two teams in use, the lowest team number nobody is on yet.
 */
export function nextBotTeam(seats: readonly { team: number }[], mode: TeamMode, seat: number): number {
  if (mode === 'ffa') return seat;
  const count = new Map<number, number>();
  for (const s of seats) count.set(s.team, (count.get(s.team) ?? 0) + 1);
  if (count.size < 2) { let t = 0; while (count.has(t)) t++; return t; }
  return [...count.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0])[0]![0];
}

/** Most players in an online co-op campaign. */
export const MAX_COOP_SEATS = 4;

/** Online tournament: fighters per side. */
export type TourneySide = 1 | 2;
/** 2v2: four pairs, every fighter with a seat of its own. A pair is a team number, 0..3. */
export const TOURNEY_PAIRS = 4;
/** Sides in the bracket: 1v1 has room for everyone seated (bots fill the rest), 2v2 is always the four pairs. */
export const tourneySides = (side: TourneySide, seats: number): 4 | 8 => (side === 1 && seats > 4 ? 8 : 4);
/** 2v2: the first pair with room. */
export function nextPair(seats: readonly { team: number }[]): number {
  for (let t = 0; t < TOURNEY_PAIRS; t++) if (seats.filter((s) => s.team === t).length < 2) return t;
  return 0;
}

/** Why the host cannot begin yet, or null if they can. ffa counts every seat as its own team. A co-op campaign (`coop` set)
 *  needs 1 to MAX_COOP_SEATS seats and ignores teams.
 *  A tournament (`tourney` set) fills up with bots, so one seat is enough; in 2v2 no pair may hold three. */
export function beginBlocker(seats: readonly { ready: boolean; bot: boolean; team: number }[], mode: TeamMode, coop: Difficulty | null = null, tourney: TourneySide | null = null): string | null {
  if (coop !== null) {
    if (seats.length > MAX_COOP_SEATS) return `Campaign: ${MAX_COOP_SEATS} players max`;
    if (!seats.every((s) => s.bot || s.ready)) return 'Waiting for everyone to be ready';
    return null;
  }
  if (tourney !== null) {
    if (tourney === 2 && seats.some((s) => seats.filter((o) => o.team === s.team).length > 2)) return 'Two fighters per team: change teams (T)';
    return seats.every((s) => s.bot || s.ready) ? null : 'Waiting for everyone to be ready';
  }
  if (seats.length < 2) return 'Needs 2+ seats';
  if (!seats.every((s) => s.bot || s.ready)) return 'Waiting for everyone to be ready';
  if (mode === 'teams' && new Set(seats.map((s) => s.team)).size < 2) return 'Needs 2+ teams';
  return null;
}

/** server -> clients once the match has ended and the server has run its grace ticks.
 *  `campaign`: set for a co-op run (cleared = every stage beaten; `stage` = the stage it ended on). */
export interface ResultsMsg { result: MatchResult; campaign?: { cleared: boolean; stage: number; of: number } }

/** server -> clients during a tournament, whenever the bracket changes. Entrants are team numbers of the lobby's seats.
 *  `next`: the bout coming up (null = there is a champion); `startsIn`: seconds until it starts (null = bots only, fought unseen, or
 *  already running); `live`: the bout is being fought right now (sent to someone who reconnects). */
export interface BracketMsg extends Bracket { side: TourneySide; next: (BoutId & { players: boolean }) | null; startsIn: number | null; live: boolean }

/** `coop`: the room plays the co-op campaign at this difficulty instead of an arena match (null = arena).
 *  `tourney`: it plays a knockout tournament instead, 1v1 or 2v2 (null = none; never set together with `coop`). */
export interface LobbyRulesState { rules: ArenaRules; botDifficulty: BotDifficulty; phase: LobbyPhase; coop: Difficulty | null; tourney: TourneySide | null }
