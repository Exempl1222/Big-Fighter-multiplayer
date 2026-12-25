import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  BOT_DIFFICULTIES, Button, MP_REGEN_PER_TICK, addFighter, botInput, createBotMind, createRng, campaignRegistry, createCampaignWorld, createWorld, restoreWorld, snapshotWorld,
  step, summonPool, validateBoss, validateCampaign, validateCharacter, validateRig, validateStage,
  type CampaignDef, type CharacterDef, type CharacterRegistry, type MoveDef, type World,
} from '../src';
import { testChar } from './fixtures';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const rig = rigR.value;
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;

const files = (dir: string) => readdirSync(new URL(`../../data/${dir}/`, import.meta.url)).filter((f) => f.endsWith('.json')).sort();
const roster: CharacterDef[] = files('characters').map((f) => {
  const r = validateCharacter(load(`../../data/characters/${f}`), rig);
  if (!r.ok) throw new Error(`${f}: ${r.errors.join('\n')}`);
  return r.value;
});
const npcs: CharacterDef[] = files('npcs').map((f) => {
  const r = validateCharacter(load(`../../data/npcs/${f}`), rig);
  if (!r.ok) throw new Error(`${f}: ${r.errors.join('\n')}`);
  return r.value;
});
const bossJson = (id: string) => load(`../../data/bosses/${id}.json`);
const bossDefs = (id: string): CharacterDef[] => {
  const r = validateBoss(bossJson(id), rig);
  if (!r.ok) throw new Error(`${id}: ${r.errors.join('\n')}`);
  return r.value;
};
const allBossDefs = files('bosses').flatMap((f) => bossDefs(f.replace('.json', '')));
const registry: CharacterRegistry = Object.fromEntries([...roster, ...npcs, ...allBossDefs].map((c) => [c.id, c]));

const D = Button.Defend, A = Button.Attack, J = Button.Jump, R = Button.Right, UP = Button.Up, DN = Button.Down;
const cmd = (dir: number, btn: number) => [D, D | dir, D | dir | btn];

const dmg = (d: CharacterDef, m: string) => (d.moves[m]?.frames ?? []).reduce((s, f) => s + (f.hitbox?.damage ?? 0), 0);
const combo = (d: CharacterDef) => dmg(d, 'attack1') + dmg(d, 'attack2') + dmg(d, 'attack3');
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** A boss (id 0) at x 300 facing a sturdy dummy (id 1) at 340. */
function duel(boss: string, dummyHp = 5000): { w: World; b: ReturnType<typeof addFighter>; t: ReturnType<typeof addFighter> } {
  const w = createWorld(stage, 11, undefined, registry);
  const b = addFighter(w, registry[boss]!, 0, 0);
  const t = addFighter(w, testChar({ stats: { hp: dummyHp } }), 1, 1);
  b.x = 300; b.z = 100; b.facing = 1;
  t.x = 340; t.z = 100; t.facing = -1;
  return { w, b, t };
}

describe('boss data', () => {
  it('both bosses validate, with every phase def', () => {
    expect(bossDefs('malcor').map((d) => d.id)).toEqual(['malcor', 'malcor@2']);
    expect(bossDefs('solstice').map((d) => d.id)).toEqual(['solstice', 'solstice@2']);
    for (const d of allBossDefs) {
      expect(d.boss).toBe(true);
      expect(d.phases?.length).toBeGreaterThan(0);
      // overlays only add or replace: every base move survives into each phase
      const base = registry[d.id.split('@')[0]!]!;
      for (const m of Object.keys(base.moves)) expect(d.moves[m], `${d.id}.${m}`).toBeDefined();
    }
  });

  it('bosses are stronger than the cast: HP, basic combo, best hit, MP regen, juggle cap', () => {
    const fist = roster.filter((c) => combo(c) > 0); // Wren's basics are arrows
    const hp = mean(roster.map((c) => c.stats.hp));
    const c = mean(fist.map(combo));
    const maxC = Math.max(...fist.map(combo));
    for (const b of ['malcor', 'solstice'].map((id) => registry[id]!)) {
      expect(b.stats.hp, b.id).toBeGreaterThanOrEqual(2 * hp);
      expect(combo(b), b.id).toBeGreaterThan(maxC);
      expect(combo(b), b.id).toBeGreaterThanOrEqual(1.2 * c);
      expect(b.stats.mpRegen!, b.id).toBeGreaterThan(MP_REGEN_PER_TICK);
      expect(b.stats.juggleMax, b.id).toBe(2);
      expect(b.rigScale, b.id).toBeGreaterThan(Math.max(...roster.map((r) => r.rigScale)));
    }
    expect(registry.malcor!.stats.hp).toBeGreaterThanOrEqual(3 * hp - 5);
  });

  it('each boss has its own strings: branches, cancels and a jump-cancel launcher', () => {
    for (const id of ['malcor', 'solstice']) {
      const d = registry[id]!;
      const branches = Object.values(d.moves).flatMap((m) => m.branches ?? []);
      expect(branches.length, id).toBeGreaterThanOrEqual(3);
      expect(Object.values(d.moves).some((m) => m.cancel?.jump), id).toBe(true);
      expect(Object.values(d.moves).filter((m) => m.cancel).length, id).toBeGreaterThanOrEqual(4);
    }
  });

  it('the validator rejects broken boss files', () => {
    const bad = (mut: (j: any) => void) => { const j = bossJson('malcor'); mut(j); return validateBoss(j, rig).ok; };
    expect(bad(() => {})).toBe(true);
    expect(bad((j) => { delete j.phaseKits['malcor@2']; })).toBe(false);
    expect(bad((j) => { j.phases.push({ below: 0.7, def: 'malcor@2', transition: 'phaseRoar' }); })).toBe(false); // not descending
    expect(bad((j) => { j.phases[0].transition = 'nope'; })).toBe(false);
    expect(bad((j) => { j.phases[0].def = 'solstice@2'; })).toBe(false);
    expect(bad((j) => { j.phaseKits.extra = {}; })).toBe(false);
    expect(bad((j) => { j.stats.juggleMax = 0; })).toBe(false);
    expect(bad((j) => { j.stats.mpRegen = -1; })).toBe(false);
    expect(bad((j) => { j.phaseKits['malcor@2'].moves.royalDecree.frames[1].summon.count = 0; })).toBe(false);
  });

  it('a scroll never summons a boss', () => {
    const w = createWorld(stage, 1, undefined, registry);
    const pool = summonPool(w);
    expect(pool.some((id) => registry[id]!.boss)).toBe(false);
    expect(pool).toContain('kael');
  });
});

describe('boss phases', () => {
  it('below a threshold the boss becomes the phase def and roars, invulnerable, HP unchanged', () => {
    const { w, b } = duel('malcor');
    b.hp = Math.round(b.def.stats.hp * 0.51);
    step(w, {});
    expect(b.def.id).toBe('malcor'); // still above 50%
    b.hp = Math.round(b.def.stats.hp * 0.49);
    const hp = b.hp;
    step(w, {});
    expect(b.def.id).toBe('malcor@2');
    expect(b.phase).toBe(1);
    expect(b.moveId).toBe('phaseRoar');
    expect(b.hp).toBe(hp);
    expect(w.events).toContainEqual({ type: 'phase', id: 0, phase: 1 });
    expect(b.def.moves.phaseRoar!.frames.every((f) => f.invuln)).toBe(true);
    // the roar's first frame fires on entry, like a special: the armour is on the same tick
    expect(b.statuses.some((x) => x.kind === 'armor')).toBe(true);
    expect(b.def.stats.mpRegen).toBe(1);
  });

  it('Malcor: 5 specials from the start; below 50% Collapse unlocks and the other five get stronger', () => {
    const p1 = registry.malcor!, p2 = registry['malcor@2']!;
    expect(Object.keys(p1.commands).length).toBe(5);
    expect(p1.commands.DvJ).toBeUndefined();
    expect(Object.keys(p2.commands).length).toBe(6);
    expect(p2.commands.DvJ).toBe('collapse');
    const total = (d: CharacterDef, m: string) => d.moves[m]!.frames.reduce((n, f) => n + (f.hitbox?.damage ?? 0)
      + (f.spawn ? (d.projectiles![f.spawn.projectile]!.hit?.damage ?? 0) * (f.spawn.count ?? 1) : 0), 0);
    for (const m of ['crownLances', 'sovereignStep', 'crownRise', 'hollowGrasp']) expect(total(p2, m), m).toBeGreaterThan(total(p1, m));
    expect(p2.moves.sovereignStep!.frames.some((f) => f.helper)).toBe(true); // afterimage
    expect(p1.moves.royalDecree!.frames.find((f) => f.summon)!.summon!.def).toBe('npc-scrapper');
    expect(p2.moves.royalDecree!.frames.find((f) => f.summon)!.summon!.def).toBe('npc-bruiser');
  });

  it('waits while the boss is in hitstun, then swaps', () => {
    const { w, b } = duel('solstice');
    b.hp = 300; b.state = 'hurt'; b.stun = 5;
    step(w, {});
    expect(b.def.id).toBe('solstice');
    for (let i = 0; i < 20 && b.phase === 0; i++) step(w, {});
    expect(b.def.id).toBe('solstice@2');
  });

  it('rollback: a snapshot after the swap restores the phase def', () => {
    const { w, b } = duel('malcor');
    b.hp = 600;
    step(w, {});
    const snap = snapshotWorld(w);
    const back = restoreWorld(snap, stage, { ...registry, test: w.fighters[1]!.def });
    expect(back.fighters[0]!.def.id).toBe('malcor@2');
    expect(back.fighters[0]!.phase).toBe(1);
    for (let i = 0; i < 20; i++) { step(w, {}); step(back, {}); }
    expect(snapshotWorld(back)).toEqual(snapshotWorld(w));
  });

  it('a respawning boss starts again from its base def', () => {
    const w = createWorld(stage, 3, { mode: 'teams', stocks: 2, timeLimitTicks: 0, stageId: stage.id, items: false }, registry);
    const b = addFighter(w, registry.malcor!, 0, 0);
    addFighter(w, testChar(), 1, 1);
    b.hp = 100;
    step(w, {});
    expect(b.def.id).toBe('malcor@2');
    b.hp = 0; b.state = 'ko'; b.stocks = 2; b.respawnAt = w.tick + 1;
    for (let i = 0; i < 5; i++) step(w, {});
    expect(b.state).not.toBe('ko');
    expect(b.def.id).toBe('malcor');
    expect(b.phase).toBe(0);
  });
});

describe('boss knobs', () => {
  it('mpRegen sets the MP refill rate', () => {
    const { w, b, t } = duel('solstice');
    b.mp = 0; t.mp = 0;
    step(w, {});
    expect(b.mp).toBe(0.75);
    expect(t.mp).toBe(MP_REGEN_PER_TICK);
  });

  it('juggleMax 2: the third air hit deals half damage', () => {
    const loop: MoveDef = { loop: true, frames: [{ ticks: 1, pose: 'idle', hitbox: { x: -100, y: -50, w: 300, h: 600, damage: 20, knockback: [0, 8], hitstun: 10, fall: 60, rehit: 1 } }] };
    const base = testChar({ stats: { hp: 5000 } });
    const w = createWorld(stage, 9);
    const a = addFighter(w, { ...base, id: 'juggler', moves: { ...base.moves, attack1: loop } }, 0, 0);
    const t = addFighter(w, testChar({ id: 'tough', stats: { hp: 5000, juggleMax: 2 } }), 1, 1);
    a.x = 300; a.z = 100; t.x = 340; t.z = 100;
    step(w, { 0: A });
    const dealt: number[] = [];
    for (let i = 0; i < 4; i++) {
      t.y = 100; t.vy = -1; t.state = 'fall'; t.hitstop = 0; a.hitstop = 0;
      step(w, {});
      const hit = w.events.find((e) => e.type === 'hit');
      dealt.push(hit?.type === 'hit' ? hit.damage : 0);
    }
    expect(dealt).toEqual([20, 20, 10, 10]);
  });

  it('behindFarthest: Sovereign Step lands behind the farther of two foes', () => {
    const w = createWorld(stage, 5, undefined, registry);
    const b = addFighter(w, registry.malcor!, 0, 0);
    const near = addFighter(w, testChar(), 1, 1);
    const far = addFighter(w, testChar(), 1, 1);
    b.x = 300; b.z = 100; b.facing = 1;
    near.x = 360; near.z = 100; far.x = 900; far.z = 60; far.facing = -1;
    for (const f of cmd(R, J)) step(w, { 0: f });
    for (let i = 0; i < 12 && b.moveId === 'sovereignStep'; i++) step(w, {});
    expect(w.fighters[0]!.x).toBeGreaterThan(900);
    expect(Math.abs(b.z - far.z)).toBeLessThan(5);
  });

  it('Royal Decree (from the start) summons two Scrappers on his side, never more than two alive', () => {
    const { w, b } = duel('malcor');
    const scrappers = () => w.fighters.filter((f) => f.def.id === 'npc-scrapper' && f.state !== 'ko');
    const decree = () => {
      b.mp = 300;
      for (const f of cmd(UP, J)) step(w, { 0: f });
      for (let i = 0; i < 40 && b.moveId === 'royalDecree'; i++) step(w, {});
    };
    decree();
    expect(scrappers().length).toBe(2);
    expect(scrappers().every((s) => s.team === b.team && s.summonedBy === b.id && s.ai !== null)).toBe(true);
    decree();
    expect(scrappers().length).toBe(2);
  });

  it('Collapse hits a grounded foe anywhere on the stage and misses a jumping one', () => {
    const run = (y: number) => {
      const { w, b, t } = duel('malcor');
      for (const f of cmd(DN, J)) step(w, { 0: f });
      expect(b.moveId).not.toBe('collapse'); // locked above 50% HP
      for (let i = 0; i < 40 && b.moveId !== null; i++) step(w, {});
      b.hp = 100;
      step(w, {});
      for (let i = 0; i < 40 && b.moveId !== null; i++) step(w, {});
      t.x = stage.width - 10; t.z = 0;
      b.mp = 300;
      for (const f of cmd(DN, J)) step(w, { 0: f });
      expect(b.moveId).toBe('collapse');
      let hit = false;
      for (let i = 0; i < 40; i++) {
        if (y > 0) { t.y = y; t.vy = 0; t.state = 'jump'; }
        step(w, {});
        if (w.events.some((e) => e.type === 'hit' && e.target === t.id)) hit = true;
      }
      return hit;
    };
    expect(run(0)).toBe(true);
    expect(run(60)).toBe(false);
  });

  it('Solstice: Rime Lock freezes, the Flare Step cancel shatters it for the bonus', () => {
    const { w, b, t } = duel('solstice');
    b.mp = 300;
    // A, A, forward+A: attack1, attack2, Rime Lock (each press queues the next part of the string)
    step(w, { 0: A }); step(w, {}); step(w, { 0: A });
    for (let i = 0; i < 20 && b.moveId !== 'attack2'; i++) step(w, {});
    step(w, {}); step(w, { 0: R | A });
    for (let i = 0; i < 30 && b.moveId !== 'rimeLock'; i++) step(w, {});
    expect(b.moveId).toBe('rimeLock');
    for (let i = 0; i < 20 && !t.statuses.some((s) => s.kind === 'freeze'); i++) step(w, {});
    expect(t.statuses.some((s) => s.kind === 'freeze')).toBe(true);
    let shattered = false;
    for (const f of cmd(R, J)) { step(w, { 0: f }); }
    for (let i = 0; i < 20; i++) { step(w, {}); if (w.events.some((e) => e.type === 'shatter')) shattered = true; if (shattered) break; }
    expect(shattered).toBe(true);
  });
});

describe('boss animation cancels (jump cancels and wind-up jump outs, as on the cast)', () => {
  it('melee specials jump cancel after they connect; Attack-button wind-ups can be jumped out of', () => {
    const jc = (d: CharacterDef, m: string) => d.moves[m]!.cancel;
    expect(jc(registry.malcor!, 'crownRise')).toMatchObject({ into: [], jump: true });
    expect(jc(registry.malcor!, 'sovereignStep')).toMatchObject({ into: [], jump: true });
    expect(jc(registry['malcor@2']!, 'sovereignStep')).toMatchObject({ into: [], jump: true });
    expect(jc(registry.solstice!, 'flareStep')).toMatchObject({ into: [], jump: true });
    expect(jc(registry.solstice!, 'rimeRing')).toMatchObject({ into: [], jump: true });
    for (const [b, m] of [['malcor', 'crownRise'], ['malcor', 'crownLances'], ['malcor@2', 'hollowGrasp'], ['solstice', 'pillarOfAsh']] as const) {
      expect(registry[b]!.moves[m]!.jumpOut, `${b}.${m}`).toEqual({ until: 1 });
    }
  });

  it('Crown Rise: connect, then Jump chases into the air', () => {
    const { w, b, t } = duel('malcor');
    for (const f of cmd(UP, A)) step(w, { 0: f });
    expect(b.moveId).toBe('crownRise');
    for (let i = 0; i < 20 && t.hp === t.def.stats.hp; i++) step(w, {});
    expect(t.hp).toBeLessThan(t.def.stats.hp);
    for (let i = 0; i < 10 && b.state !== 'jump'; i++) { b.hitstop = 0; step(w, { 0: i % 2 ? 0 : J }); }
    expect(b.state).toBe('jump');
  });

  it('Crown Lances: Jump during the wind-up leaves it before any lance fires (a feint)', () => {
    const { w, b } = duel('malcor');
    for (const f of cmd(R, A)) step(w, { 0: f });
    expect(b.moveId).toBe('crownLances');
    step(w, { 0: J });
    expect(b.state).toBe('jump');
    for (let i = 0; i < 10; i++) step(w, {});
    expect(w.projectiles.length).toBe(0);
  });
});

describe('bosses in the campaign', () => {
  const def = load('../../data/campaign/campaign.json') as CampaignDef;
  const stageIds = files('stages').map((f) => f.replace('.json', ''));

  it('campaign.json names the bosses and validates', () => {
    expect(validateCampaign(def, Object.keys(registry), stageIds)).toEqual([]);
    const named = def.stages.flatMap((s) => s.waves.flatMap((w) => w.bosses ?? []));
    expect(named).toContain('solstice');
    expect(named).toContain('malcor');
  });

  it('a named boss keeps its kit, gets scaled HP on every phase def, and is never Hollowed', () => {
    const reg = campaignRegistry(registry, def, 'normal', 2);
    expect(reg.malcor!.stats.hp).toBe(Math.round(1480 * 1.6));
    expect(reg['malcor@2']!.stats.hp).toBe(reg.malcor!.stats.hp);
    expect(reg['hollow-malcor']).toBeUndefined();
    const st = def.stages.findIndex((s) => s.waves.some((w) => w.bosses?.includes('malcor')));
    const keep = validateStage(load(`../../data/stages/${def.stages[st]!.stage}.json`));
    if (!keep.ok) throw new Error('stage invalid');
    const w = createCampaignWorld({ def, stage: st, difficulty: 'normal', players: ['kael'], registry: campaignRegistry(registry, def, 'normal', 1), stageDef: keep.value, seed: 4 });
    expect(w.campaign!.waves.at(-1)!.bosses).toEqual(['malcor']);
  });

  it('boss AI uses combos (branches, cancels, chases)', () => {
    expect(def.boss.branchChance).toBeGreaterThan(0);
    expect(def.boss.cancelChance).toBeGreaterThan(0);
    expect(def.boss.chaseChance).toBeGreaterThan(0);
  });
});

describe('bots and Collapse', () => {
  /** Share of Collapses a seat bot of this difficulty is hit by: 100 seeded fights, the bot free to do as it likes until then. */
  const hitRate = (difficulty: (typeof BOT_DIFFICULTIES)[number]): number => {
    let hits = 0, struck = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const w = createWorld(stage, seed, undefined, registry);
      const b = addFighter(w, registry['malcor@2']!, 0, 0), t = addFighter(w, roster[seed % roster.length]!, 1, 1);
      const mind = createBotMind(createRng(seed * 7919), difficulty);
      Object.assign(b, { phase: 1, hp: 700 }); // past his roar already
      b.x = 500; b.z = 100; t.x = 560 + (seed % 5) * 60; t.z = 100;
      for (let i = 0; i < 30 + (seed % 17); i++) { t.hp = t.def.stats.hp; step(w, { 1: botInput(w, 1, mind) }); }
      Object.assign(b, { state: 'move', moveId: 'collapse', frameIndex: 0, frameTick: 0, y: 0, vx: 0, vy: 0, stun: 0, hitstop: 0, hp: 700 });
      let went = false;
      for (let i = 0; i < 40; i++) {
        t.hp = t.def.stats.hp;
        step(w, { 1: botInput(w, 1, mind) });
        if (b.moveId === 'collapse' && b.frameIndex === 1) went = true;
        if (w.events.some((e) => e.type === 'hit' && e.target === t.id && e.source === 'collapse')) { hits++; break; }
      }
      if (went) struck++;
    }
    expect(struck).toBeGreaterThan(85); // the rest were stopped by the bot in the wind-up
    return hits / struck;
  };

  it('better bots jump it more often, and none of them always do', () => {
    const [easy, normal, hard] = BOT_DIFFICULTIES.map(hitRate) as [number, number, number];
    expect(easy).toBeGreaterThan(normal);
    expect(normal).toBeGreaterThan(hard);
    expect(normal).toBeLessThan(0.5);
    expect(hard).toBeGreaterThan(0);
  });
});
