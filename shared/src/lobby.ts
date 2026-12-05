import type { BotDifficulty } from './bot';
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

/** Why the host cannot begin yet, or null if they can. ffa counts every seat as its own team. A co-op campaign (`coop` set)
 *  needs 1 to MAX_COOP_SEATS seats and ignores teams. */
export function beginBlocker(seats: readonly { ready: boolean; bot: boolean; team: number }[], mode: TeamMode, coop: Difficulty | null = null): string | null {
  if (coop !== null) {
    if (seats.length > MAX_COOP_SEATS) return `Campaign: ${MAX_COOP_SEATS} players max`;
    if (!seats.every((s) => s.bot || s.ready)) return 'Waiting for everyone to be ready';
    return null;
  }
  if (seats.length < 2) return 'Needs 2+ seats';
  if (!seats.every((s) => s.bot || s.ready)) return 'Waiting for everyone to be ready';
  if (mode === 'teams' && new Set(seats.map((s) => s.team)).size < 2) return 'Needs 2+ teams';
  return null;
}

/** server -> clients once the match has ended and the server has run its grace ticks. */
/** `campaign`: set for a co-op run (cleared = every stage beaten; `stage` = the stage it ended on). */
export interface ResultsMsg { result: MatchResult; campaign?: { cleared: boolean; stage: number; of: number } }

/** `coop`: the room plays the co-op campaign at this difficulty instead of an arena match (null = arena). */
export interface LobbyRulesState { rules: ArenaRules; botDifficulty: BotDifficulty; phase: LobbyPhase; coop: Difficulty | null }
