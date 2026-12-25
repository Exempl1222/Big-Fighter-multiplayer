import { BOT_DIFFICULTIES, type BotDifficulty, type TeamMode } from '@bf/shared';
import { ROSTER } from './roster';
import { RANDOM_TILE, TILE_COUNT, tileDef, tileIndex } from './select';

/** Who fights in a local match, free of Phaser so it can be unit tested. Seats: the local players first, then the bots. */

/** every stage has 8 spawns */
export const LOCAL_MAX_FIGHTERS = 8;
export const LOCAL_LIVES: readonly number[] = [1, 2, 3, 5];

/** ffa: everyone for themselves. coop: the players against the bots. two/three/four: that many teams, seats dealt out in
 *  turn, so P1 and P2 are opponents. */
export type LocalTeams = 'ffa' | 'coop' | 'two' | 'three' | 'four';
const TEAM_CHOICES: readonly LocalTeams[] = ['ffa', 'coop', 'two', 'three', 'four'];
const TEAM_COUNT: Record<LocalTeams, number> = { ffa: 0, coop: 2, two: 2, three: 3, four: 4 };

export interface LocalSetup {
  players: 1 | 2;
  bots: number;
  /** select tile per bot (RANDOM_TILE = drawn when the match starts); entries past `bots` are remembered, not used */ botPicks: number[];
  level: BotDifficulty;
  teams: LocalTeams;
  lives: number;
}

export const newLocalSetup = (): LocalSetup => ({
  players: 1, bots: 1, botPicks: Array.from({ length: LOCAL_MAX_FIGHTERS - 1 }, () => RANDOM_TILE), level: 'normal', teams: 'ffa', lives: 1,
});

/** The current setup, remembered between visits: setup, character select, stage select and the match all read it. */
export const LOCAL_SETUP: LocalSetup = newLocalSetup();

export type SetupRow = 'players' | 'bots' | 'level' | 'teams' | 'lives' | `bot${number}` | 'next';

/** The rows that matter for this setup, top to bottom. */
export function setupRows(s: LocalSetup): SetupRow[] {
  return [
    'players', 'bots', ...(s.bots > 0 ? ['level' as const] : []), ...(s.players + s.bots > 2 ? ['teams' as const] : []), 'lives',
    ...Array.from({ length: s.bots }, (_, i) => `bot${i}` as const), 'next',
  ];
}

const cycle = <T>(list: readonly T[], cur: T, dir: 1 | -1): T => list[(Math.max(0, list.indexOf(cur)) + dir + list.length) % list.length]!;

/** Bots per player count: a lone player needs at least one. */
const minBots = (s: LocalSetup): number => (s.players === 1 ? 1 : 0);
const maxBots = (s: LocalSetup): number => LOCAL_MAX_FIGHTERS - s.players;

/** Left / Right on a row. */
export function changeSetup(s: LocalSetup, row: SetupRow, dir: 1 | -1): void {
  if (row === 'next') return;
  if (row === 'players') {
    s.players = s.players === 1 ? 2 : 1;
    s.bots = Math.min(maxBots(s), Math.max(minBots(s), s.bots));
  } else if (row === 'bots') {
    const lo = minBots(s), n = maxBots(s) - lo + 1;
    s.bots = lo + ((s.bots - lo + dir + n) % n);
  } else if (row === 'level') s.level = cycle(BOT_DIFFICULTIES, s.level, dir);
  else if (row === 'teams') s.teams = cycle(teamChoices(s), teamsInUse(s), dir);
  else if (row === 'lives') s.lives = cycle(LOCAL_LIVES, s.lives, dir);
  else {
    const i = Number(row.slice(3));
    s.botPicks[i] = (s.botPicks[i]! + dir + TILE_COUNT) % TILE_COUNT;
  }
}

/** Teams need more fighters than teams; with fewer it is a free-for-all. */
const teamChoices = (s: LocalSetup): LocalTeams[] => TEAM_CHOICES.filter((t) => s.players + s.bots > TEAM_COUNT[t]);
/** The team choice that applies: a remembered one that no longer fits the number of fighters counts as free-for-all. */
export const teamsInUse = (s: LocalSetup): LocalTeams => (teamChoices(s).includes(s.teams) ? s.teams : 'ffa');
export const setupMode = (s: LocalSetup): TeamMode => (teamsInUse(s) === 'ffa' ? 'ffa' : 'teams');

/** Team number per seat. */
export function setupTeams(s: LocalSetup): number[] {
  const t = teamsInUse(s);
  return Array.from({ length: s.players + s.bots }, (_, i) => (t === 'ffa' ? i : t === 'coop' ? (i < s.players ? 0 : 1) : i % TEAM_COUNT[t]));
}

/** Name per seat: P1, P2, BOT 1... */
export const seatNames = (s: LocalSetup): string[] =>
  Array.from({ length: s.players + s.bots }, (_, i) => (i < s.players ? `P${i + 1}` : `BOT ${i - s.players + 1}`));

/** Who fights whom, in one line. */
export function setupSummary(s: LocalSetup): string {
  const names = seatNames(s), teams = setupTeams(s);
  if (setupMode(s) === 'ffa') return names.length === 2 ? names.join('  vs  ') : `${names.length} fighters, everyone for themselves`;
  return [...new Set(teams)].map((t) => names.filter((_, i) => teams[i] === t).join(' + ')).join('  vs  ');
}

export const tileName = (tile: number): string => tileDef(tile)?.name ?? 'Random';

/** The tile per seat for a match: the players' picks, then the bots', each Random drawn from the fighters nobody has yet. */
export function matchPicks(s: LocalSetup, players: readonly number[], rng: () => number): number[] {
  const picks = [...players.slice(0, s.players), ...s.botPicks.slice(0, s.bots)];
  return picks.map((p, i) => {
    if (p !== RANDOM_TILE) return p;
    const free = ROSTER.map((_, k) => k).filter((k) => !picks.includes(k));
    return (picks[i] = free[Math.min(free.length - 1, Math.floor(rng() * free.length))]!);
  });
}

/** ?test=1 boot: `bots=<id,id>` (an unknown id is Random), `level=`, `teams=`, `lives=`. No bots: the classic two players. */
export function bootSetup(search: string): LocalSetup {
  const q = new URLSearchParams(search);
  const s = newLocalSetup();
  const ids = (q.get('bots') ?? '').split(',').filter((id) => id !== '');
  s.players = q.get('p2') !== null || ids.length === 0 ? 2 : 1;
  s.bots = Math.min(ids.length, maxBots(s));
  ids.slice(0, s.bots).forEach((id, i) => { const t = tileIndex(id); s.botPicks[i] = t < 0 ? RANDOM_TILE : t; });
  s.level = BOT_DIFFICULTIES.find((d) => d === q.get('level')) ?? s.level;
  s.teams = TEAM_CHOICES.find((t) => t === q.get('teams')) ?? s.teams;
  s.lives = LOCAL_LIVES.find((n) => n === Number(q.get('lives'))) ?? s.lives;
  return s;
}
