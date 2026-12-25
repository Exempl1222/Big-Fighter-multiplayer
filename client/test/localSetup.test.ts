import { describe, it, expect } from 'vitest';
import { addFighter, botInput, CLASSIC_RULES, createBotMind, createRng, createWorld, step } from '@bf/shared';
import { LOCAL_REGISTRY, STAGES } from '../src/gameData';
import {
  bootSetup, changeSetup, LOCAL_MAX_FIGHTERS, matchPicks, newLocalSetup, setupMode, setupProblem, setupRows, setupSummary, setupTeams, type LocalSetup,
} from '../src/localSetup';
import { BOSS_TILE0, isBossTile, RANDOM_TILE, resolveDefs } from '../src/select';

const mk = (o: Partial<LocalSetup>): LocalSetup => ({ ...newLocalSetup(), ...o });

describe('local setup', () => {
  it('starts as one player against one bot', () => {
    expect(setupSummary(newLocalSetup())).toBe('P1  vs  BOT 1');
    expect(setupTeams(newLocalSetup())).toEqual([0, 1]);
  });
  it('a lone player always has a bot; two players may have none', () => {
    const s = newLocalSetup();
    changeSetup(s, 'bots', -1);
    expect(s.bots).toBe(7); // wraps from 1 to the most, never 0
    changeSetup(s, 'players', 1);
    expect([s.players, s.bots]).toEqual([2, 6]);
    changeSetup(s, 'bots', 1);
    expect(s.bots).toBe(0);
    changeSetup(s, 'players', 1);
    expect([s.players, s.bots]).toEqual([1, 1]);
  });
  it('shows only the rows that matter', () => {
    expect(setupRows(mk({ players: 2, bots: 0 }))).toEqual(['players', 'bots', 'practice', 'lives', 'next']);
    expect(setupRows(mk({ bots: 2 }))).toEqual(['players', 'bots', 'level', 'teams', 'practice', 'lives', 'p1', 'bot0', 'bot1', 'next']);
  });
  it('teams: free for all, players against bots, or split evenly', () => {
    const s = { players: 2 as const, bots: 2 };
    expect(setupTeams(mk({ ...s, teams: 'ffa' }))).toEqual([0, 1, 2, 3]);
    expect(setupTeams(mk({ ...s, teams: 'coop' }))).toEqual([0, 0, 1, 1]);
    expect(setupTeams(mk({ ...s, teams: 'two' }))).toEqual([0, 1, 0, 1]);
    expect(setupSummary(mk({ ...s, teams: 'two' }))).toBe('P1 + BOT 1  vs  P2 + BOT 2');
  });
  it('splits up to 4 teams, and offers a split only when there are more fighters than teams', () => {
    expect(setupTeams(mk({ bots: 7, teams: 'three' }))).toEqual([0, 1, 2, 0, 1, 2, 0, 1]);
    expect(setupTeams(mk({ bots: 7, teams: 'four' }))).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    expect(setupSummary(mk({ bots: 4, teams: 'four' }))).toBe('P1 + BOT 4  vs  BOT 1  vs  BOT 2  vs  BOT 3');
    const s = mk({ bots: 3 }), seen: string[] = [];
    for (let i = 0; i < 4; i++) { changeSetup(s, 'teams', 1); seen.push(s.teams); }
    expect(seen).toEqual(['coop', 'two', 'three', 'ffa']);
    expect(setupMode(mk({ bots: 3, teams: 'four' }))).toBe('ffa'); // remembered from a bigger match
  });
  it('two players alone are opponents even if a team choice is remembered', () => {
    const s = mk({ players: 2, bots: 0, teams: 'coop' });
    expect(setupTeams(s)).toEqual([0, 1]);
    expect(setupMode(s)).toBe('ffa');
  });
  it('a team per fighter: starts from the preset, survives adding a player, allows uneven sides', () => {
    const s = mk({ players: 1, bots: 3, teams: 'two' }); // 0 1 0 1
    changeSetup(s, 'bot2', 1, 'team');
    expect([s.teams, setupTeams(s)]).toEqual(['custom', [0, 1, 0, 2]]);
    changeSetup(s, 'players', 1);
    expect(setupTeams(s).slice(2)).toEqual([1, 0, 2]); // the bots keep theirs
    while (setupTeams(s)[1] !== 0) changeSetup(s, 'p2', 1, 'team');
    expect(setupSummary(s)).toBe('P1 + P2 + BOT 2  vs  BOT 1  vs  BOT 3');
    changeSetup(s, 'teams', 1);
    expect(s.teams).not.toBe('custom'); // the Teams row goes back to a preset
  });
  it('will not start with everyone on one team', () => {
    const s = bootSetup('?p1=kael&bots=echo,wren&teams=3,3,3');
    expect(setupProblem(s)).toMatch(/one team/);
    changeSetup(s, 'bot0', 1, 'team');
    expect(setupProblem(s)).toBeNull();
  });
  it('sets every bot at once, or one on its own; practice hides the lives', () => {
    const s = mk({ bots: 3 });
    changeSetup(s, 'level', 1);
    changeSetup(s, 'bot1', 1, 'kind');
    expect(s.botKinds.slice(0, 3)).toEqual(['hard', 'stand', 'hard']);
    changeSetup(s, 'practice', 1);
    expect(setupRows(s)).not.toContain('lives');
  });
  it('random bots draw fighters nobody has, never a boss', () => {
    for (let r = 0; r < 1; r += 0.09) {
      const p = matchPicks(mk({ bots: 7 }), [3], () => r);
      expect(p).toHaveLength(LOCAL_MAX_FIGHTERS);
      expect(new Set(p).size).toBe(LOCAL_MAX_FIGHTERS);
      expect(p.some((t) => isBossTile(t) || t === RANDOM_TILE)).toBe(false);
    }
  });
  it('reads the ?test=1 params', () => {
    expect(bootSetup('?p1=kael&p2=brakka')).toMatchObject({ players: 2, bots: 0, lives: 1 });
    const s = bootSetup('?p1=kael&bots=malcor,zzz&level=hard&teams=coop&lives=3');
    expect(s).toMatchObject({ players: 1, bots: 2, teams: 'coop', lives: 3, practice: false });
    expect(s.botKinds.slice(0, 2)).toEqual(['hard', 'hard']);
    const c = bootSetup('?p1=kael&p2=tide&bots=echo,wren&level=block,stand&teams=0,0,1,2&practice=1');
    expect(setupTeams(c)).toEqual([0, 0, 1, 2]);
    expect([c.botKinds[0], c.botKinds[1], c.practice]).toEqual(['block', 'stand', true]);
    expect(s.botPicks.slice(0, 2)).toEqual([BOSS_TILE0, RANDOM_TILE]);
  });
});

describe('a full local match', () => {
  it.each(STAGES.map((s) => [s.id, s] as const))('8 fighters fight to a result on %s', (_id, stage) => {
    const s = mk({ bots: 7, teams: 'four' });
    const w = createWorld(stage, 1, { ...CLASSIC_RULES, mode: setupMode(s), items: true }, LOCAL_REGISTRY);
    const teams = setupTeams(s);
    resolveDefs(matchPicks(s, [0], () => 0)).forEach((d, i) => addFighter(w, d, teams[i]!, i));
    const minds = w.fighters.map((_, i) => createBotMind(createRng(i + 1), 'normal'));
    for (let t = 0; t < 30 * 240 && !w.over; t++) step(w, Object.fromEntries(minds.map((m, i) => [i, botInput(w, i, m)])));
    expect(w.result?.reason).toBe('last-team');
  });
});
