import { BOT_DIFFICULTIES, type BotDifficulty, type TeamMode } from '@bf/shared';
import { ROSTER } from './roster';
import { RANDOM_TILE, TILE_COUNT, tileDef, tileIndex } from './select';
import { TEAM_NAMES } from './teams';

/** Who fights in a local match, free of Phaser so it can be unit tested. Seats: the local players first, then the bots. */

/** every stage has 8 spawns */
export const LOCAL_MAX_FIGHTERS = 8;
export const LOCAL_LIVES: readonly number[] = [1, 2, 3, 5];

/** ffa: everyone for themselves. coop: the players against the bots. two/three/four: that many teams, seats dealt out in
 *  turn, so P1 and P2 are opponents. */
type TeamPreset = 'ffa' | 'coop' | 'two' | 'three' | 'four';
/** A preset, or custom: the team picked per fighter. */
export type LocalTeams = TeamPreset | 'custom';
const TEAM_CHOICES: readonly TeamPreset[] = ['ffa', 'coop', 'two', 'three', 'four'];
const TEAM_COUNT: Record<TeamPreset, number> = { ffa: 0, coop: 2, two: 2, three: 3, four: 4 };

/** How a bot plays: an arena bot, or a training dummy that stands still or blocks. */
export type BotKind = BotDifficulty | 'stand' | 'block';
export const BOT_KINDS: readonly BotKind[] = [...BOT_DIFFICULTIES, 'stand', 'block'];
const MAX_BOTS = LOCAL_MAX_FIGHTERS - 1;

export interface LocalSetup {
  players: 1 | 2;
  bots: number;
  /** select tile per bot (RANDOM_TILE = drawn when the match starts); entries past `bots` are remembered, not used */ botPicks: number[];
  /** per bot, like botPicks */ botKinds: BotKind[];
  teams: LocalTeams;
  /** teams = custom: team per slot (P1, P2, then the bots, so adding a player does not shift the bots' teams) */ slotTeams: number[];
  /** no KOs, health and MP refill (ArenaRules.practice); lives do not count */ practice: boolean;
  lives: number;
}

export const newLocalSetup = (): LocalSetup => ({
  players: 1, bots: 1, botPicks: Array.from({ length: MAX_BOTS }, () => RANDOM_TILE),
  botKinds: Array.from({ length: MAX_BOTS }, () => 'normal'), teams: 'ffa', slotTeams: [], practice: false, lives: 1,
});

/** The current setup, remembered between visits: setup, character select, stage select and the match all read it. */
export const LOCAL_SETUP: LocalSetup = newLocalSetup();

export type SetupRow = 'players' | 'bots' | 'level' | 'teams' | 'practice' | 'lives' | `p${1 | 2}` | `bot${number}` | 'next';
/** What Left / Right changes on a row: option rows have one value, fighter rows up to three. */
export type SetupCell = 'value' | 'fighter' | 'kind' | 'team';

/** The rows that matter for this setup, top to bottom. */
export function setupRows(s: LocalSetup): SetupRow[] {
  const many = s.players + s.bots > 2; // two fighters are always opponents: no teams to pick
  return [
    'players', 'bots', ...(s.bots > 1 ? ['level' as const] : []), ...(many ? ['teams' as const] : []), 'practice',
    ...(s.practice ? [] : ['lives' as const]), ...(many ? (['p1', 'p2'] as const).slice(0, s.players) : []),
    ...Array.from({ length: s.bots }, (_, i) => `bot${i}` as const), 'next',
  ];
}

export function rowCells(s: LocalSetup, row: SetupRow): SetupCell[] {
  if (row === 'next') return [];
  const team: SetupCell[] = s.players + s.bots > 2 ? ['team'] : [];
  if (row === 'p1' || row === 'p2') return team;
  return isBotRow(row) ? ['fighter', 'kind', ...team] : ['value'];
}

const isBotRow = (row: SetupRow): boolean => row.startsWith('bot') && row !== 'bots';
/** The seat a fighter row stands for. */
export const seatOfRow = (s: LocalSetup, row: SetupRow): number => (isBotRow(row) ? s.players + Number(row.slice(3)) : Number(row.slice(1)) - 1);
const slotOf = (s: LocalSetup, seat: number): number => (seat < s.players ? seat : 2 + seat - s.players);

const cycle = <T>(list: readonly T[], cur: T, dir: 1 | -1): T => list[(Math.max(0, list.indexOf(cur)) + dir + list.length) % list.length]!;

/** Bots per player count: a lone player needs at least one. */
const minBots = (s: LocalSetup): number => (s.players === 1 ? 1 : 0);
const maxBots = (s: LocalSetup): number => LOCAL_MAX_FIGHTERS - s.players;

/** Left / Right on a row (on `cell` of a fighter row). */
export function changeSetup(s: LocalSetup, row: SetupRow, dir: 1 | -1, cell: SetupCell = rowCells(s, row)[0]!): void {
  if (row === 'next') return;
  if (cell === 'team') {
    // the first pick turns the preset into a custom line-up that starts from it
    if (teamsInUse(s) !== 'custom') {
      const now = setupTeams(s);
      s.slotTeams = Array.from({ length: MAX_BOTS + 2 }, (_, i) => i % TEAM_NAMES.length);
      now.forEach((t, seat) => { s.slotTeams[slotOf(s, seat)] = t; });
      s.teams = 'custom';
    }
    const slot = slotOf(s, seatOfRow(s, row));
    s.slotTeams[slot] = (s.slotTeams[slot]! + dir + TEAM_NAMES.length) % TEAM_NAMES.length;
  } else if (row === 'players') {
    s.players = s.players === 1 ? 2 : 1;
    s.bots = Math.min(maxBots(s), Math.max(minBots(s), s.bots));
  } else if (row === 'bots') {
    const lo = minBots(s), n = maxBots(s) - lo + 1;
    s.bots = lo + ((s.bots - lo + dir + n) % n);
  } else if (row === 'level') s.botKinds.fill(cycle(BOT_KINDS, s.botKinds[0]!, dir));
  else if (row === 'teams') s.teams = cycle<LocalTeams>(teamChoices(s), teamsInUse(s), dir);
  else if (row === 'practice') s.practice = !s.practice;
  else if (row === 'lives') s.lives = cycle(LOCAL_LIVES, s.lives, dir);
  else {
    const i = Number(row.slice(3));
    if (cell === 'kind') s.botKinds[i] = cycle(BOT_KINDS, s.botKinds[i]!, dir);
    else s.botPicks[i] = (s.botPicks[i]! + dir + TILE_COUNT) % TILE_COUNT;
  }
}

/** Teams need more fighters than teams; with fewer it is a free-for-all. */
const teamChoices = (s: LocalSetup): TeamPreset[] => TEAM_CHOICES.filter((t) => s.players + s.bots > TEAM_COUNT[t]);
/** The team choice that applies: a remembered one that no longer fits the number of fighters counts as free-for-all. */
export const teamsInUse = (s: LocalSetup): LocalTeams =>
  (s.teams === 'custom' ? (s.players + s.bots > 2 ? 'custom' : 'ffa') : teamChoices(s).includes(s.teams) ? s.teams : 'ffa');
export const setupMode = (s: LocalSetup): TeamMode => (teamsInUse(s) === 'ffa' ? 'ffa' : 'teams');
/** Why the match cannot start yet, or null. */
export const setupProblem = (s: LocalSetup): string | null => (new Set(setupTeams(s)).size < 2 ? 'Everyone is on one team: move someone to another team' : null);
/** How every bot plays, or null when they differ. */
export const commonKind = (s: LocalSetup): BotKind | null => (new Set(s.botKinds.slice(0, s.bots)).size === 1 ? s.botKinds[0]! : null);

/** Team number per seat. */
export function setupTeams(s: LocalSetup): number[] {
  const t = teamsInUse(s);
  return Array.from({ length: s.players + s.bots }, (_, i) => (t === 'custom' ? s.slotTeams[slotOf(s, i)]! : t === 'ffa' ? i : t === 'coop' ? (i < s.players ? 0 : 1) : i % TEAM_COUNT[t]));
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

/** ?test=1 boot: `bots=<id,id>` (an unknown id is Random), `level=` (one BotKind, or one per bot: hard,stand),
 *  `teams=` (a preset, or a team number per fighter: 0,0,1), `lives=`, `practice=1`. No bots: the classic two players. */
export function bootSetup(search: string): LocalSetup {
  const q = new URLSearchParams(search);
  const s = newLocalSetup();
  const ids = (q.get('bots') ?? '').split(',').filter((id) => id !== '');
  s.players = q.get('p2') !== null || ids.length === 0 ? 2 : 1;
  s.bots = Math.min(ids.length, maxBots(s));
  ids.slice(0, s.bots).forEach((id, i) => { const t = tileIndex(id); s.botPicks[i] = t < 0 ? RANDOM_TILE : t; });
  const kinds = (q.get('level') ?? '').split(',').map((k) => BOT_KINDS.find((b) => b === k) ?? 'normal');
  s.botKinds = s.botKinds.map((_, i) => kinds[Math.min(i, kinds.length - 1)]!);
  const teams = q.get('teams') ?? '';
  s.teams = TEAM_CHOICES.find((t) => t === teams) ?? s.teams;
  const nums = teams.split(',').map(Number);
  if (nums.length === s.players + s.bots && nums.every((n) => Number.isInteger(n) && n >= 0 && n < TEAM_NAMES.length)) {
    s.teams = 'custom';
    nums.forEach((n, seat) => { s.slotTeams[slotOf(s, seat)] = n; });
  }
  s.practice = q.get('practice') === '1';
  s.lives = LOCAL_LIVES.find((n) => n === Number(q.get('lives'))) ?? s.lives;
  return s;
}
