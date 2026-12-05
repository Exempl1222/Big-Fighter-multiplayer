import { describe, expect, it } from 'vitest';
import {
  Button, CLASSIC_RULES, DEFAULT_RULES, MAX_STOCKS, MAX_TIME_LIMIT_TICKS, MIN_TIME_LIMIT_TICKS, RESPAWN_DELAY_TICKS,
  RESPAWN_DROP_Y, RESPAWN_INVULN_TICKS, addFighter, createMatchWorld, createWorld, isOut, onKo,
  restoreWorld, safestSpawn, snapshotWorld, standings, step, validateRules, RANDOM_STAGE, resolveStage,
  type ArenaRules, type Hitbox, type MoveDef, type MoveFrame, type World,
} from '../src';
import { isInvulnerable } from '../src/fighter';
import { testChar, testStage } from './fixtures';

const A = Button.Attack;
const HB: Hitbox = { x: 20, y: 40, w: 40, h: 30, damage: 30, knockback: [3, 0], hitstun: 10, fall: 20 };
const quiet: MoveFrame = { ticks: 1, pose: 'idle' };
const attack3f: MoveDef = { frames: [quiet, { ticks: 1, pose: 'idle', hitbox: HB }, quiet] };
const hitter = () => testChar({ moves: { ...testChar().moves, attack1: attack3f, attack2: attack3f } });

const rules = (over: Partial<ArenaRules> = {}): ArenaRules => ({ ...CLASSIC_RULES, stocks: 3, ...over });

/** a (team 0) at x=400 facing right, b (team 1) at x=440 facing left, same z. */
function duel(r: ArenaRules = rules()) {
  const w = createWorld(testStage(), 1, r);
  const a = addFighter(w, hitter(), 0, 0);
  const b = addFighter(w, testChar(), 1, 1);
  b.x = 440; b.facing = -1;
  return { w, a, b };
}
const tick = (w: World, a = 0, b = 0) => step(w, { 0: a, 1: b });

/** Puts b in reach with 10 hp and lands one attack1 on it (KO). Returns the world tick at which the KO step began. */
function koB(w: World): number {
  const a = w.fighters[0]!, b = w.fighters[1]!;
  b.x = a.x + 40; b.z = a.z; b.y = 0; b.facing = -1; b.hp = 10;
  tick(w, A);
  const at = w.tick;
  tick(w);
  expect(b.state).toBe('ko');
  return at;
}

describe('arena: stocks and respawn', () => {
  it('fighters start with the rules stocks and no pending respawn', () => {
    const { a, b } = duel(rules({ stocks: 4 }));
    expect([a.stocks, b.stocks]).toEqual([4, 4]);
    expect(a.respawnAt).toBe(-1);
  });

  it('classic rules (1 stock): a KO is final and wins, as in Phase 2', () => {
    const { w, b } = duel(CLASSIC_RULES);
    koB(w);
    expect(b.stocks).toBe(0);
    expect(isOut(b)).toBe(true);
    expect(w.over).toBe(true);
    expect(w.events).toContainEqual({ type: 'win', team: 0 });
  });

  it('a KO with stocks left spends one, credits the attacker and schedules a respawn', () => {
    const { w, a, b } = duel();
    const at = koB(w);
    expect(b.stocks).toBe(2);
    expect(b.stats.falls).toBe(1);
    expect(a.stats.kos).toBe(1);
    expect(b.respawnAt).toBe(at + RESPAWN_DELAY_TICKS);
    expect(isOut(b)).toBe(false);
    expect(w.over).toBe(false);
    expect(w.events.some((e) => e.type === 'win' || e.type === 'draw')).toBe(false);
  });

  it(`respawns exactly ${RESPAWN_DELAY_TICKS} ticks later, full hp, dropping in from above`, () => {
    const { w, b } = duel();
    b.mp = 0;
    koB(w);
    for (let i = 0; i < RESPAWN_DELAY_TICKS - 1; i++) tick(w);
    expect(b.state).toBe('ko');
    tick(w);
    expect(b.state).toBe('jump');
    expect(b.hp).toBe(b.def.stats.hp);
    expect(b.y).toBeGreaterThan(RESPAWN_DROP_Y - 10);
    expect(b.statuses).toEqual([]);
    expect(b.stats.lastHitBy).toBeNull();
    for (let i = 0; i < 60 && b.state !== 'idle'; i++) tick(w);
    expect(b.state).toBe('idle');
    expect(b.y).toBe(0);
  });

  it(`a respawned fighter cannot be hit for ${RESPAWN_INVULN_TICKS} ticks`, () => {
    const { w, a, b } = duel();
    koB(w);
    for (let i = 0; i < RESPAWN_DELAY_TICKS; i++) tick(w);
    expect(isInvulnerable(b)).toBe(true);
    while (b.state !== 'idle') tick(w);
    b.x = a.x + 40; b.z = a.z;
    const hp = b.hp;
    tick(w, A); tick(w); tick(w); tick(w); tick(w);
    expect(b.hp).toBe(hp);
    while (b.respawnInvuln > 0) tick(w);
    expect(isInvulnerable(b)).toBe(false);
    for (let i = 0; i < 10; i++) tick(w); // let a's move end
    b.x = a.x + 40; b.z = a.z;
    tick(w, A); tick(w);
    expect(b.hp).toBe(hp - 30);
  });

  it('the match ends when the last stock is spent', () => {
    const { w, b } = duel(rules({ stocks: 2 }));
    koB(w);
    expect(w.over).toBe(false);
    for (let i = 0; i < RESPAWN_DELAY_TICKS + RESPAWN_INVULN_TICKS + 5; i++) tick(w);
    koB(w);
    expect(b.stocks).toBe(0);
    expect(isOut(b)).toBe(true);
    expect(w.over).toBe(true);
    expect(w.events).toContainEqual({ type: 'win', team: 0 });
  });

  it('a team is still in while any member has a stock or a pending respawn', () => {
    const w = createWorld({ ...testStage(), spawns: [{ x: 400, z: 110 }, { x: 1200, z: 110 }, { x: 800, z: 50 }] }, 1, rules({ stocks: 1 }));
    addFighter(w, hitter(), 0, 0);
    const b = addFighter(w, testChar(), 1, 1);
    addFighter(w, testChar(), 1, 2);
    koB(w);
    expect(isOut(b)).toBe(true);
    expect(w.over).toBe(false);
  });
});

describe('arena: KO credit', () => {
  it('goes to the last opposing attacker only', () => {
    const w = createWorld(testStage(), 1, rules());
    const a = addFighter(w, testChar(), 0, 0);
    const b = addFighter(w, testChar(), 1, 1);
    const mate = addFighter(w, testChar(), 1, 0);
    b.state = 'ko';
    b.stats.lastHitBy = null;
    onKo(w, b);
    expect(a.stats.kos + mate.stats.kos).toBe(0);
    b.stats.lastHitBy = mate.id; // a teammate is never credited
    onKo(w, b);
    expect(mate.stats.kos).toBe(0);
    b.stats.lastHitBy = a.id;
    onKo(w, b);
    expect(a.stats.kos).toBe(1);
    expect(b.stats.falls).toBe(3);
  });
});

describe('arena: safest spawn', () => {
  const stage = { ...testStage(), spawns: [{ x: 400, z: 110 }, { x: 1200, z: 110 }, { x: 800, z: 110 }] };

  it('picks the spawn farthest from the nearest living enemy', () => {
    const w = createWorld(stage, 1, rules());
    const f = addFighter(w, testChar(), 0, 0);
    const e = addFighter(w, testChar(), 1, 1);
    e.x = 1150; e.z = 110;
    expect(safestSpawn(w, f)).toBe(0);
    e.x = 420;
    expect(safestSpawn(w, f)).toBe(1);
  });

  it('ignores teammates and KO\'d enemies; ties go to the lowest index', () => {
    const w = createWorld(stage, 1, rules());
    const f = addFighter(w, testChar(), 0, 0);
    const mate = addFighter(w, testChar(), 0, 1);
    const e = addFighter(w, testChar(), 1, 2);
    mate.x = 400; e.x = 400; e.state = 'ko';
    expect(safestSpawn(w, f)).toBe(0);
  });
});

describe('arena: rules', () => {
  const stages = ['training-yard', 'dock'];

  it('defaults: ffa, 3 stocks, 3 minutes', () => {
    expect(DEFAULT_RULES).toEqual({ mode: 'ffa', stocks: 3, timeLimitTicks: 5400, stageId: 'training-yard', items: true });
    expect(validateRules(undefined, stages)).toEqual(DEFAULT_RULES);
  });

  it('clamps stocks and time, keeps 0 = no limit, rejects unknown stage and mode', () => {
    expect(validateRules({ stocks: 99, timeLimitTicks: 10 }, stages)).toMatchObject({ stocks: MAX_STOCKS, timeLimitTicks: MIN_TIME_LIMIT_TICKS });
    expect(validateRules({ stocks: 0, timeLimitTicks: 1e9 }, stages)).toMatchObject({ stocks: 1, timeLimitTicks: MAX_TIME_LIMIT_TICKS });
    expect(validateRules({ stocks: 2.7, timeLimitTicks: 0 }, stages)).toMatchObject({ stocks: 2, timeLimitTicks: 0 });
    expect(validateRules({ stocks: Number.NaN, mode: 'chaos', stageId: 'nope' }, stages))
      .toEqual({ ...DEFAULT_RULES });
    expect(validateRules({ mode: 'teams', stageId: 'dock' }, stages)).toMatchObject({ mode: 'teams', stageId: 'dock' });
    expect(validateRules({}, ['dock']).stageId).toBe('dock');
  });

  it('random stage: accepted in a lobby, resolved to a real stage at Begin', () => {
    expect(validateRules({ stageId: RANDOM_STAGE }, stages).stageId).toBe(RANDOM_STAGE);
    expect(resolveStage('dock', stages, 0.99)).toBe('dock');
    expect(resolveStage(RANDOM_STAGE, stages, 0)).toBe('training-yard');
    expect(resolveStage(RANDOM_STAGE, stages, 0.999999)).toBe('dock');
    expect(resolveStage(RANDOM_STAGE, stages, 1)).toBe('dock');
  });

  it('MatchStart rules reach the world; omitted rules mean classic', () => {
    const reg = { kael: { ...testChar(), id: 'kael' } };
    const seats = [{ seat: 0, defId: 'kael', team: 0 }, { seat: 1, defId: 'kael', team: 1 }];
    const w = createMatchWorld({ seed: 1, stageId: 'test', seats, startTick: 0, rules: rules({ stocks: 5 }) }, testStage(), reg);
    expect(w.rules.stocks).toBe(5);
    expect(w.fighters[1]!.stocks).toBe(5);
    expect(createMatchWorld({ seed: 1, stageId: 'test', seats, startTick: 0 }, testStage(), reg).rules).toEqual(CLASSIC_RULES);
  });
});

describe('arena: snapshots', () => {
  const noise = (t: number, id: number) => ((Math.imul(t + 1, 0x9e3779b1) ^ Math.imul(id + 7, 0x85ebca6b)) >>> 0) % 128;

  it('restore mid-respawn then step 300 ticks equals the never-serialised world', () => {
    const { w } = duel(rules({ stocks: 3, timeLimitTicks: 3600 }));
    koB(w);
    for (let i = 0; i < 30; i++) tick(w);
    const reg = Object.fromEntries(w.fighters.map((f) => [f.def.id, f.def]));
    const copy = restoreWorld(JSON.parse(JSON.stringify(snapshotWorld(w))), w.stage, reg);
    expect(copy.rules).toEqual(w.rules);
    for (let t = 0; t < 300; t++) {
      const inputs = { 0: noise(w.tick, 0), 1: noise(w.tick, 1) };
      step(w, inputs); step(copy, inputs);
    }
    expect(snapshotWorld(copy)).toEqual(snapshotWorld(w));
    expect(w.fighters[1]!.stats.falls).toBeGreaterThanOrEqual(1);
  });
});

describe('arena: time limit, standings, result', () => {
  const trio = (r: ArenaRules) => {
    const w = createWorld({ ...testStage(), spawns: [{ x: 400, z: 110 }, { x: 1200, z: 110 }, { x: 800, z: 30 }] }, 1, r);
    const a = addFighter(w, hitter(), 0, 0);
    const b = addFighter(w, testChar(), 1, 1);
    const c = addFighter(w, testChar(), 2, 2);
    return { w, a, b, c };
  };

  it('the time limit ends the match on exactly that tick, once', () => {
    const { w } = duel(rules({ timeLimitTicks: 100 }));
    for (let i = 0; i < 99; i++) tick(w);
    expect(w.over).toBe(false);
    expect(w.result).toBeNull();
    tick(w);
    expect(w.tick).toBe(100);
    expect(w.over).toBe(true);
    expect(w.events.map((e) => e.type)).toEqual(['timeUp', 'draw']);
    expect(w.result).toMatchObject({ endTick: 100, reason: 'time', winnerTeam: null });
    const frozen = JSON.stringify(w.result);
    tick(w); tick(w);
    expect(JSON.stringify(w.result)).toBe(frozen);
    expect(w.events.some((e) => e.type === 'timeUp')).toBe(false);
  });

  it('time-out ranks by stocks, then hp fraction', () => {
    const { w, a, b, c } = trio(rules({ stocks: 3, timeLimitTicks: 10 }));
    a.stocks = 2; b.stocks = 3; c.stocks = 3;
    b.hp = 100; c.hp = 400;
    for (let i = 0; i < 10; i++) tick(w);
    const r = w.result!;
    expect(r.reason).toBe('time');
    expect(r.winnerTeam).toBe(2);
    expect(r.standings.map((s) => [s.team, s.place])).toEqual([[2, 1], [1, 2], [0, 3]]);
    expect(w.events).toContainEqual({ type: 'win', team: 2 });
  });

  it('equal stocks and hp at time-out share first place and draw', () => {
    const { w } = trio(rules({ timeLimitTicks: 5 }));
    w.fighters[0]!.stocks = 1;
    for (let i = 0; i < 5; i++) tick(w);
    expect(w.result!.winnerTeam).toBeNull();
    expect(w.result!.standings.map((s) => [s.team, s.place])).toEqual([[1, 1], [2, 1], [0, 3]]);
  });

  it('free-for-all places by elimination order', () => {
    const { w, a, b, c } = trio(rules({ stocks: 1 }));
    // c goes out first, then b: a wins, b second, c third
    c.x = a.x + 40; c.z = a.z; c.hp = 10;
    tick(w, A); tick(w);
    expect(isOut(c)).toBe(true);
    expect(w.over).toBe(false);
    for (let i = 0; i < 20; i++) tick(w);
    koB(w);
    const r = w.result!;
    expect(r).toMatchObject({ reason: 'last-team', winnerTeam: 0 });
    expect(r.standings.map((s) => [s.team, s.place])).toEqual([[0, 1], [1, 2], [2, 3]]);
    expect(r.standings[2]!.outAt).toBeLessThan(r.standings[1]!.outAt);
    expect(b.outAt).toBe(r.endTick - 1);
  });

  it('team standings sum their members', () => {
    const w = createWorld({ ...testStage(), spawns: [{ x: 400, z: 110 }, { x: 1200, z: 110 }] }, 1, rules({ stocks: 2 }));
    const a = addFighter(w, testChar(), 0, 0), a2 = addFighter(w, testChar(), 0, 1);
    const b = addFighter(w, testChar(), 1, 1);
    a.hp = 250; a2.stocks = 1; b.hp = 500;
    const s = standings(w);
    expect(s[0]).toMatchObject({ team: 0, seats: [0, 1], stocks: 3, hpFrac: 1.5, place: 1 });
    expect(s[1]).toMatchObject({ team: 1, seats: [2], stocks: 2, hpFrac: 1, place: 2 });
  });

  it('damage dealt counts hp removed from opponents only, without overkill', () => {
    const { w, a, b } = duel();
    b.x = a.x + 40;
    tick(w, A); tick(w);
    expect(a.stats.damageDealt).toBe(30);
    for (let i = 0; i < 30; i++) tick(w);
    b.x = a.x + 40; b.z = a.z; b.y = 0; b.hp = 12;
    tick(w, A); tick(w);
    expect(b.state).toBe('ko');
    expect(a.stats.damageDealt).toBe(42);
    expect(b.stats.damageDealt).toBe(0);
  });

  it('result survives snapshot and restore', () => {
    const { w } = duel(rules({ timeLimitTicks: 20 }));
    for (let i = 0; i < 25; i++) tick(w);
    const reg = Object.fromEntries(w.fighters.map((f) => [f.def.id, f.def]));
    const copy = restoreWorld(JSON.parse(JSON.stringify(snapshotWorld(w))), w.stage, reg);
    expect(copy.result).toEqual(w.result);
  });
});
