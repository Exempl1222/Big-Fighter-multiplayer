import { TICK_HZ, type MatchResult } from '@bf/shared';

export interface ResultRow {
  place: number; seat: number; name: string; fighter: string; team: number;
  kos: number; falls: number; damage: number; winner: boolean;
}

/**
 * Results table rows: every fighter with its team's place, sorted by place, then team, then seat.
 * `names[seat]` is the lobby name; `fighterName(defId)` the display name of the character.
 */
export function resultRows(r: MatchResult, names: readonly (string | undefined)[], fighterName: (defId: string) => string): ResultRow[] {
  const placeOf = new Map(r.standings.map((s) => [s.team, s.place]));
  return r.fighters
    .map((f) => ({
      place: placeOf.get(f.team) ?? r.standings.length, seat: f.id, name: names[f.id] ?? `P${f.id + 1}`, fighter: fighterName(f.defId),
      team: f.team, kos: f.kos, falls: f.falls, damage: f.damageDealt, winner: r.winnerTeam === f.team,
    }))
    .sort((a, b) => a.place - b.place || a.team - b.team || a.seat - b.seat);
}

/** Ticks as m:ss. */
export const clockText = (ticks: number): string => {
  const secs = Math.round(ticks / TICK_HZ);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
};

export const ordinal = (n: number): string => {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
};
