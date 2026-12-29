import type { World } from './world';

/** A knockout bracket, for the local and the online tournament alike. Entrants are plain numbers; what they stand for is the owner's business. */
export interface Bracket {
  /** rounds[0] = every entrant (bouts are neighbours: 0-1, 2-3...), rounds[r + 1] = the winners of round r, the last one = the champion; null = not decided */
  rounds: (number | null)[][];
}
export interface BoutId { round: number; bout: number }

export const shuffled = <T>(list: readonly T[], rng: () => number): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
};

/**
 * Draw the first round: the people as far apart as the bracket allows (two can only meet in the final), the bots in the gaps.
 * Both together must be a power of two.
 */
export function drawBracket(people: readonly number[], bots: readonly number[], rng: () => number): Bracket {
  const n = people.length + bots.length;
  let slots = [0];
  while (slots.length < n) slots = [...slots, ...slots.map((s) => s + n / (slots.length * 2))]; // 0, 4, 2, 6, 1, 5, 3, 7
  const turn = Math.floor(rng() * n); // xor swaps whole branches, so it moves everyone without changing who can meet when
  const first = Array<number | null>(n).fill(null);
  [...shuffled(people, rng), ...shuffled(bots, rng)].forEach((e, i) => { first[slots[i]! ^ turn] = e; });
  const rounds = [first];
  while (rounds[rounds.length - 1]!.length > 1) rounds.push(Array<null>(rounds[rounds.length - 1]!.length / 2).fill(null));
  return { rounds };
}

export const boutSides = (t: Bracket, b: BoutId): [number, number] => [t.rounds[b.round]![b.bout * 2]!, t.rounds[b.round]![b.bout * 2 + 1]!];

/** The next bout to fight, round by round, the ones without a player first; null once there is a champion. */
export function nextBout(t: Bracket, hasPlayer: (entrant: number) => boolean): (BoutId & { players: boolean }) | null {
  const round = t.rounds.findIndex((r) => r.includes(null)) - 1;
  if (round < 0) return null;
  const open = t.rounds[round + 1]!.flatMap((w, bout) => (w === null ? [{ round, bout, players: boutSides(t, { round, bout }).some(hasPlayer) }] : []));
  return open.find((b) => !b.players) ?? open[0]!;
}

/** `side`: 0 or 1, the winner of the pair. */
export function recordBout(t: Bracket, b: BoutId, side: number): void {
  t.rounds[b.round + 1]![b.bout] = boutSides(t, b)[side]!;
}

export const champion = (t: Bracket): number | null => t.rounds[t.rounds.length - 1]![0]!;

/** Whether entrant `i` has lost a bout. */
export const isBeaten = (t: Bracket, i: number): boolean => t.rounds.some((r, k) => {
  const at = r.indexOf(i), won = at < 0 ? undefined : t.rounds[k + 1]?.[Math.floor(at / 2)];
  return won !== undefined && won !== null && won !== i;
});

export const roundName = (t: Bracket, round: number): string => ({ 2: 'Final', 4: 'Semi-final', 8: 'Quarter-final' })[t.rounds[round]!.length] ?? 'Champion';

/** Which of two teams won a finished bout: a bout cannot be drawn, so on a draw it is the one that dealt more damage. */
export function boutWinner(w: World, teams: readonly [number, number]): 0 | 1 {
  if (w.result?.winnerTeam === teams[0]) return 0;
  if (w.result?.winnerTeam === teams[1]) return 1;
  const dealt = teams.map((team) => w.fighters.filter((f) => f.team === team).reduce((n, f) => n + f.stats.damageDealt, 0));
  return dealt[1]! > dealt[0]! ? 1 : 0;
}
