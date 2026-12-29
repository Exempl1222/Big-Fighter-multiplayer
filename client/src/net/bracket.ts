import type { LobbySeat } from '@bf/shared';

/** Entrants of an online tournament, read from the lobby's seats (an entrant is a team number). Pure. */
export const seatsOf = (seats: readonly LobbySeat[], entrant: number): LobbySeat[] => seats.filter((s) => s.team === entrant);

/** "Ann + Bo", with "You" (or "You 1" when two play here) for this machine's own seats; at most 14 letters a name. */
export function entrantLabel(seats: readonly LobbySeat[], entrant: number, mine: readonly number[], join = ' + '): string {
  return seatsOf(seats, entrant).map((s) => {
    const k = mine.indexOf(s.seat);
    return k < 0 ? s.name.slice(0, 14) : mine.length > 1 ? `You ${k + 1}` : 'You';
  }).join(join);
}
