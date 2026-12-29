import {
  CLASSIC_RULES, TICK_HZ, addFighter, botInput, createBotMind, createRng, createWorld, step, type BotDifficulty,
} from '@bf/shared';
import { LOCAL_REGISTRY, STAGE_IDS, loadStage } from './gameData';
import { newLocalSetup, tileName, type LocalSetup } from './localSetup';
import { ROSTER } from './roster';
import { resolveDefs } from './select';

/** A local knockout tournament, free of Phaser so it can be unit tested. Bouts with a player in them are fought in VersusScene; bot bouts are fought here, by the same sim. */

export interface TourneySetup {
  /** fighters per side: 1v1 or 2v2 */ side: 1 | 2;
  sides: 4 | 8;
  players: 1 | 2;
  /** 2v2 with two players: on one side, or on two */ together: boolean;
  /** roster index per player */ picks: [number, number];
  /** 2v2: roster index of each player's bot partner */ mates: [number, number];
  level: BotDifficulty;
  /** per fighter, in the players' bouts */ lives: number;
}
export const newTourneySetup = (): TourneySetup => ({ side: 1, sides: 8, players: 1, together: true, picks: [0, 1], mates: [2, 3], level: 'normal', lives: 1 });

export interface Entrant { fighters: { tile: number; player: 0 | 1 | null }[] }
export interface Tourney {
  setup: TourneySetup;
  entrants: Entrant[];
  /** rounds[0] = every entrant (bouts are neighbours: 0-1, 2-3...), rounds[r + 1] = the winners of round r, the last one = the champion; null = not decided */
  rounds: (number | null)[][];
  /** stage per round */ stages: string[];
}

/** The tournament being played: the setup screen, the bracket and the bouts all read it. */
export const TOURNEY: { setup: TourneySetup; run: Tourney | null } = { setup: newTourneySetup(), run: null };

const shuffled = <T>(list: readonly T[], rng: () => number): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
};

/** Draw the bracket. Two players on different sides sit in opposite halves, so they can only meet in the final. */
export function newTourney(s: TourneySetup, rng: () => number): Tourney {
  const setup: TourneySetup = { ...s, picks: [...s.picks], mates: [...s.mates] };
  const person = (p: 0 | 1) => ({ tile: s.picks[p], player: p });
  const mate = (p: 0 | 1) => (s.side === 2 ? [{ tile: s.mates[p], player: null }] : []);
  const humans: Entrant[] = s.players === 1 ? [{ fighters: [person(0), ...mate(0)] }]
    : s.side === 2 && s.together ? [{ fighters: [person(0), person(1)] }]
      : [{ fighters: [person(0), ...mate(0)] }, { fighters: [person(1), ...mate(1)] }];
  // the bots draw from the fighters nobody has yet; once everyone is taken, the whole roster again
  const all = ROSTER.map((_, i) => i), taken = humans.flatMap((e) => e.fighters.map((f) => f.tile));
  let pool = shuffled(all.filter((i) => !taken.includes(i)), rng);
  const draw = (not: number | undefined): number => {
    if (!pool.some((t) => t !== not)) pool = [...pool, ...shuffled(all, rng)];
    return pool.splice(pool.findIndex((t) => t !== not), 1)[0]!;
  };
  const bots = Array.from({ length: s.sides - humans.length }, (): Entrant => {
    const a = draw(undefined);
    return { fighters: [{ tile: a, player: null }, ...(s.side === 2 ? [{ tile: draw(a), player: null }] : [])] };
  });
  const half = s.sides / 2;
  const halves = [[...humans.slice(0, 1), ...bots.slice(0, half - 1)], [...humans.slice(1), ...bots.slice(half - 1)]];
  const entrants = shuffled(halves.map((h) => shuffled(h, rng)), rng).flat();
  const rounds: (number | null)[][] = [entrants.map((_, i) => i)];
  while (rounds[rounds.length - 1]!.length > 1) rounds.push(Array<null>(rounds[rounds.length - 1]!.length / 2).fill(null));
  return { setup, entrants, rounds, stages: shuffled(STAGE_IDS, rng).slice(0, rounds.length - 1) };
}

export interface BoutId { round: number; bout: number }
export const hasPlayer = (e: Entrant): boolean => e.fighters.some((f) => f.player !== null);
export const boutSides = (t: Tourney, b: BoutId): [number, number] => [t.rounds[b.round]![b.bout * 2]!, t.rounds[b.round]![b.bout * 2 + 1]!];

/** The next bout to fight, round by round, the bots' own first; null once there is a champion. */
export function nextBout(t: Tourney): (BoutId & { players: boolean }) | null {
  const round = t.rounds.findIndex((r) => r.includes(null)) - 1;
  if (round < 0) return null;
  const open = t.rounds[round + 1]!.flatMap((w, bout) => (w === null ? [{ round, bout, players: boutSides(t, { round, bout }).some((e) => hasPlayer(t.entrants[e]!)) }] : []));
  return open.find((b) => !b.players) ?? open[0]!;
}

/** `side`: 0 or 1, the winner of the pair. */
export function recordBout(t: Tourney, b: BoutId, side: number): void {
  t.rounds[b.round + 1]![b.bout] = boutSides(t, b)[side]!;
}

export const champion = (t: Tourney): number | null => t.rounds[t.rounds.length - 1]![0]!;
/** Whether entrant `i` has lost a bout. */
export const isBeaten = (t: Tourney, i: number): boolean => t.rounds.some((r, k) => {
  const at = r.indexOf(i), won = at < 0 ? undefined : t.rounds[k + 1]?.[Math.floor(at / 2)];
  return won !== undefined && won !== null && won !== i;
});
export const roundName = (t: Tourney, round: number): string => ({ 2: 'Final', 4: 'Semi-final', 8: 'Quarter-final' })[t.rounds[round]!.length] ?? 'Champion';
export const entrantName = (e: Entrant): string => e.fighters.map((f) => (f.player === null ? '' : `P${f.player + 1} `) + tileName(f.tile)).join(' + ');

/** What VersusScene needs to fight one bout. Seats: the players in it first, then the bots. */
export interface Bout {
  id: BoutId; setup: LocalSetup; stageId: string; title: string;
  /** the players' tiles */ picks: number[];
  /** which player's keys and pad drive seat i */ devices: (0 | 1)[];
  /** floating name per seat */ tags: string[];
  /** 0 or 1 per seat: which of the pair it fights for */ sides: number[];
  /** name of each of the pair */ names: [string, string];
}

export function boutOf(t: Tourney, id: BoutId): Bout {
  const pair = boutSides(t, id).map((i) => t.entrants[i]!) as [Entrant, Entrant];
  const seats = pair.flatMap((e, side) => e.fighters.map((f) => ({ ...f, side })));
  const people = seats.filter((f) => f.player !== null).sort((a, b) => a.player! - b.player!), bots = seats.filter((f) => f.player === null);
  const all = [...people, ...bots];
  const setup = newLocalSetup();
  setup.players = people.length === 2 ? 2 : 1;
  setup.bots = bots.length;
  bots.forEach((b, i) => { setup.botPicks[i] = b.tile; setup.botKinds[i] = t.setup.level; });
  setup.lives = t.setup.lives;
  if (all.length > 2) {
    setup.teams = 'custom';
    setup.slotTeams = [people[0]?.side ?? 0, people[1]?.side ?? 0, ...bots.map((b) => b.side)];
  }
  return {
    id, setup, stageId: t.stages[id.round]!, title: `Tournament: ${roundName(t, id.round)}`,
    picks: people.map((p) => p.tile), devices: people.map((p) => p.player!), sides: all.map((f) => f.side),
    tags: all.map((f) => (f.player === null ? 'BOT' : `P${f.player + 1}`)), names: [entrantName(pair[0]), entrantName(pair[1])],
  };
}

/** Bot bouts are one life each, two minutes at most. */
const SIM_TICKS = 120 * TICK_HZ;

/** Fight a bout between bots without showing it; returns the winning side (on a draw, the one that dealt more damage). */
export function fightBout(t: Tourney, id: BoutId, seed: number): 0 | 1 {
  const pair = boutSides(t, id).map((i) => t.entrants[i]!);
  const seats = pair.flatMap((e, side) => e.fighters.map((f) => ({ tile: f.tile, side })));
  const world = createWorld(loadStage(t.stages[id.round]!), seed, { ...CLASSIC_RULES, mode: 'teams', items: true, timeLimitTicks: SIM_TICKS }, LOCAL_REGISTRY);
  resolveDefs(seats.map((s) => s.tile)).forEach((def, i) => addFighter(world, def, seats[i]!.side, i));
  const minds = seats.map((_, i) => createBotMind(createRng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0 || 1), t.setup.level));
  while (!world.over && world.tick <= SIM_TICKS) step(world, Object.fromEntries(minds.map((m, i) => [i, botInput(world, i, m)])));
  const won = world.result?.winnerTeam;
  if (won === 0 || won === 1) return won;
  const dealt = [0, 1].map((side) => world.fighters.filter((f) => f.team === side).reduce((n, f) => n + f.stats.damageDealt, 0));
  return dealt[1]! > dealt[0]! ? 1 : 0;
}
