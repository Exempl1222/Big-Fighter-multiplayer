import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  HAZARDS, RollbackClient, ServerMatch, botInput, botLivesLeft, onKo, campaignRegistry, matchRegistry, checksumWorld, createBotMind, createCampaignWorld, createRng, hazardHits, restoreWorld, snapshotWorld, step,
  validateBoss, validateCampaign, validateCharacter, validateRig, validateStage,
  type BotMind, type CampaignDef, type MatchStart, type CharacterDef, type CharacterRegistry, type Difficulty, type HazardKind, type MomentKind, type StageDef, type World,
} from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig');
const chars = (dir: string): CharacterDef[] => readdirSync(new URL(`../../data/${dir}/`, import.meta.url)).sort().map((n) => {
  const r = validateCharacter(load(`../../data/${dir}/${n}`), rigR.value);
  if (!r.ok) throw new Error(`${dir}/${n}: ${r.errors.join('; ')}`);
  return r.value;
});
const roster = chars('characters');
const npcs = chars('npcs');
const bosses: CharacterDef[] = readdirSync(new URL('../../data/bosses/', import.meta.url)).sort().flatMap((n) => {
  const r = validateBoss(load(`../../data/bosses/${n}`), rigR.value);
  if (!r.ok) throw new Error(`bosses/${n}: ${r.errors.join('; ')}`);
  return r.value;
});
const base: CharacterRegistry = Object.fromEntries([...roster, ...npcs, ...bosses].map((c) => [c.id, c]));
const stages: StageDef[] = readdirSync(new URL('../../data/stages/', import.meta.url)).map((n) => {
  const r = validateStage(load(`../../data/stages/${n}`));
  if (!r.ok) throw new Error(n);
  return r.value;
});
const def = load('../../data/campaign/campaign.json') as CampaignDef;

function world(stage: number, difficulty: Difficulty, players: string[], seed = 5, lives?: number): World {
  const registry = campaignRegistry(base, def, difficulty, players.length);
  const st = def.stages[stage]!;
  return createCampaignWorld({ def, stage, difficulty, players, registry, stageDef: stages.find((s) => s.id === st.stage)!, seed, ...(lives === undefined ? {} : { lives }) });
}

describe('campaign data', () => {
  it('npc characters and campaign.json are valid', () => {
    expect(npcs.map((n) => n.id)).toEqual(['npc-bruiser', 'npc-duelist', 'npc-lancer', 'npc-marksman', 'npc-scrapper']);
    expect(validateCampaign(def, Object.keys(base), stages.map((s) => s.id))).toEqual([]);
  });
  it('Hollowed bosses get roster HP x 1.5, scaled by difficulty and players', () => {
    expect(campaignRegistry(base, def, 'normal', 1)['hollow-brakka']!.stats.hp).toBe(900);
    expect(campaignRegistry(base, def, 'normal', 2)['hollow-brakka']!.stats.hp).toBe(1440);
    expect(campaignRegistry(base, def, 'easy', 1)['hollow-brakka']!.stats.hp).toBe(720);
  });
});

describe('campaign director', () => {
  it('runs intro, waves with co-op scaled counts, then the boss', () => {
    const w = world(0, 'normal', ['kael', 'pyra']);
    expect(w.campaign!.waves[0]!.spawn).toHaveLength(5); // ceil(3 x 1.5)
    expect(w.campaign!.lives).toBe(5);
    // nobody fights back: players stand still, enemies arrive one per SPAWN_GAP
    for (let i = 0; i < 61; i++) step(w, {});
    expect(w.campaign!.phase).toBe('fight');
    expect(w.campaign!.wave).toBe(0);
    for (let i = 0; i < 80; i++) step(w, {});
    expect(w.fighters.filter((f) => f.team === 1).length).toBe(5);
    expect(w.fighters.filter((f) => f.team === 1).every((f) => f.ai !== null && f.def.id === 'npc-scrapper')).toBe(true);
  });

  it('drops the history of dead enemies, so snapshots do not grow with every kill', () => {
    const w = world(0, 'normal', ['kael']);
    for (let i = 0; i < 80; i++) step(w, {});
    const foe = w.fighters.find((f) => f.team === 1)!;
    expect(foe.history.length).toBeGreaterThan(0);
    foe.hp = 0; foe.state = 'ko';
    step(w, {});
    expect(foe.history).toEqual([]);
    expect(w.fighters[0]!.history.length).toBeGreaterThan(0);
  });

  it('players share lives; the stage fails when every player is out', () => {
    const w = world(0, 'normal', ['kael'], 3, 0);
    w.fighters[0]!.hp = 1;
    for (let i = 0; i < 3000 && !w.over; i++) step(w, {});
    expect(w.over).toBe(true);
    expect(w.campaign!.outcome).toBe('failed');
  });

  it('clearing a stage adds shared lives on Easy and Normal, none on Hard or after the last stage', () => {
    const gained = (stage: number, difficulty: Difficulty): number => {
      const w = world(stage, difficulty, ['kael']), c = w.campaign!, before = c.lives;
      c.phase = 'fight'; c.wave = c.waves.length - 1;
      for (let i = 0; i < 3; i++) step(w, {});
      expect(c.outcome).toBe('clear');
      return c.lives - before;
    };
    expect([gained(0, 'easy'), gained(4, 'normal'), gained(0, 'hard'), gained(5, 'easy')]).toEqual([2, 2, 0, 0]);
  });

  it('enemies hit softer on Easy and Normal, in full on Hard; the players always hit in full', () => {
    /** One jab from `by` on the other side: [damage dealt by an enemy, damage dealt by the player]. */
    const jab = (difficulty: Difficulty, enemyStrikes: boolean): number => {
      const w = world(0, difficulty, ['kael']);
      for (let i = 0; i < 80; i++) step(w, {});
      const p = w.fighters[0]!, e = w.fighters.find((f) => f.team === 1)!, [by, on] = enemyStrikes ? [e, p] : [p, e];
      w.fighters = [p, e]; w.campaign!.queue = []; w.items = []; e.ai = null;
      p.x = 700; e.x = 740; p.z = e.z = 100; p.facing = 1; e.facing = -1;
      by.def = base.kael!; by.state = 'move'; by.moveId = 'attack3'; by.frameIndex = 0; by.frameTick = 0;
      const hp = on.hp;
      for (let i = 0; i < 12; i++) step(w, {});
      return hp - on.hp;
    };
    const full = base.kael!.moves.attack3!.frames.find((f) => f.hitbox)!.hitbox!.damage;
    expect((['easy', 'normal', 'hard'] as const).map((d) => jab(d, true))).toEqual([Math.round(full * 0.75), Math.round(full * 0.85), full]);
    expect((['easy', 'normal', 'hard'] as const).map((d) => jab(d, false))).toEqual([full, full, full]);
  });

  /** A world standing at the start of the first wave that `is`. */
  type Wave = NonNullable<World['campaign']>['waves'][number];
  const atWave = (is: (wave: Wave) => boolean, players = ['sable']): World => {
    for (let st = 0; st < def.stages.length; st++) {
      const w = world(st, 'normal', players, 5, 99), c = w.campaign!, i = c.waves.findIndex(is);
      if (i < 0) continue;
      c.wave = i - 1; c.phase = 'break'; c.timer = 1;
      step(w, {});
      return w;
    }
    throw new Error('no such wave');
  };
  const foes = (w: World) => w.fighters.filter((f) => f.team === 1 && f.state !== 'ko');

  it('an ambush drops the whole wave in around the player at once', () => {
    const w = atWave((x) => x.ambush === true), p = w.fighters[0]!;
    expect(foes(w)).toHaveLength(w.campaign!.waves[w.campaign!.wave]!.spawn.length);
    expect(foes(w).every((f) => f.y > 100 && Math.abs(f.x - p.x) < 300)).toBe(true);
    for (let i = 0; i < 40; i++) step(w, {});
    expect(foes(w).some((f) => f.y > 100)).toBe(false); // they have landed
  });

  it('a rival is one no player has picked, and the wave lasts until they are beaten', () => {
    const rival = (players: string[]) => atWave((x) => x.rival !== undefined, players);
    expect(rival(['sable']).campaign!.waves.find((x) => x.rival)!.rival).toBe('rival-kael');
    const w = rival(['kael']), boss = w.fighters[w.campaign!.bossIds[0]!]!;
    expect(boss.def).toMatchObject({ id: 'rival-rook', name: 'Rival Rook' });
    for (let i = 0; i < 60; i++) step(w, {});
    for (const f of foes(w)) if (f !== boss) f.state = 'ko';
    step(w, {});
    expect(w.campaign!.phase).toBe('fight');
  });

  it('every stage has one signature moment', () => {
    expect(def.stages.map((st) => st.waves.flatMap((x) => x.moment ?? []))).toEqual([['market'], ['barrels'], ['arrows'], ['eruption'], ['lightning'], ['chandeliers']]);
    const twice = structuredClone(def); twice.stages[1]!.waves[0]!.moment = 'arrows'; twice.stages[2]!.waves[2]!.moment = 'rain' as never;
    const errs = validateCampaign(twice, Object.keys(base), def.stages.map((x) => x.stage)).filter((e) => e.includes('moment'));
    expect(errs).toEqual(['stages[1].waves: more than one signature moment', 'stages[2].waves[2]: unknown moment rain']);
  });

  /** The wave with this moment, nobody but the player on the field, run until a burst has been called. */
  const atMoment = (kind: MomentKind): World => {
    const w = atWave((x) => x.moment === kind);
    w.campaign!.moment!.nextIn = 1;
    step(w, {});
    expect(w.events).toContainEqual({ type: 'moment', kind });
    return w;
  };
  const strikes: HazardKind[] = ['barrels', 'arrows', 'eruption', 'lightning', 'chandeliers'];

  it.each(strikes)('%s are announced before they strike, then hit player and enemy alike, once', (kind) => {
    const w = atMoment(kind), p = w.fighters[0]!, m = w.campaign!.moment!, spec = HAZARDS[kind];
    while (m.shots.length === 0) step(w, {});
    const s = m.shots[0]!;
    m.shots = [s]; m.left = 0;
    expect(s.warn).toBeGreaterThanOrEqual(20);
    const foe = foes(w).find((f) => f.def.id !== 'malcor') ?? foes(w)[0]!;
    const hits: number[] = [];
    // pinned under it from the first moment of the warning
    for (let i = 0; i < spec.warn + 6; i++) {
      for (const f of [p, foe]) if (!hits.includes(f.id)) Object.assign(f, { x: s.x, z: s.z, y: 0, vy: 0, state: 'idle', moveId: null, respawnInvuln: 0 });
      const warned = s.warn > 1;
      step(w, {});
      for (const e of w.events) if (e.type === 'hit' && e.source === kind) { expect(warned).toBe(false); hits.push(e.target); }
    }
    expect(hits.sort()).toEqual([p.id, foe.id].sort());
  });

  it('barrels leave a lane free, and a hazard misses whoever stepped off its mark', () => {
    const w = atMoment('barrels'), m = w.campaign!.moment!, lanes = new Set<number>();
    while (m.left > 0) { step(w, {}); for (const s of m.shots) lanes.add(s.z); }
    expect(lanes.size).toBe(4);
    const s = m.shots.at(-1)!, p = w.fighters[0]!;
    s.warn = 0;
    const on = { ...p, x: s.x, z: s.z, y: 0 };
    expect(hazardHits(s, on)).toBe(true);
    expect(hazardHits(s, { ...on, z: s.z + HAZARDS.barrels.z + 1 })).toBe(false);
    expect(hazardHits(s, { ...on, y: HAZARDS.barrels.h + 1 })).toBe(false); // jumped
  });

  it('the market throws things to pick up, once', () => {
    const w = atMoment('market'), before = w.items.length;
    for (let i = 0; i < 160; i++) step(w, {});
    expect(w.items.length - before).toBeGreaterThanOrEqual(7);
    expect(w.items.every((c) => c.z >= 0 && c.z <= w.stage.depth)).toBe(true);
    expect(w.campaign!.moment!.nextIn).toBe(-1);
  });

  it('a hazard on the way plays out the same after a snapshot', () => {
    const w = atMoment('eruption');
    for (let i = 0; i < 50; i++) step(w, {});
    expect(w.campaign!.moment!.shots.length).toBeGreaterThan(0);
    const copy = restoreWorld(JSON.parse(JSON.stringify(snapshotWorld(w))), w.stage, w.defs);
    for (let i = 0; i < 200; i++) { step(w, {}); step(copy, {}); }
    expect(checksumWorld(copy)).toBe(checksumWorld(w));
  });

  it('a bot friend steps out from under a mark', () => {
    const w = atMoment('chandeliers'), p = w.fighters[0]!, m = w.campaign!.moment!;
    while (m.shots.length === 0) step(w, {});
    const s = m.shots[0]!, mind = createBotMind(createRng(1), 'normal');
    m.shots = [s]; m.left = 0;
    for (const f of foes(w)) Object.assign(f, { state: 'lying', stateTick: -9999 });
    Object.assign(p, { x: s.x, z: s.z, state: 'idle' });
    while (s.warn > 0) step(w, { 0: botInput(w, 0, mind) });
    expect(hazardHits(s, p)).toBe(false);
  });

  it('elites have twice the health', () => {
    const w = atWave((x) => x.spawn.some((id) => id.startsWith('elite-')));
    step(w, {}); // they walk in one by one, the elite first
    expect(foes(w)[0]!.def.id).toBe('elite-npc-scrapper');
    expect(foes(w)[0]!.hp).toBe(base['npc-scrapper']!.stats.hp * 2);
  });

  it('a survive wave replaces beaten enemies until the time is up, then the rest leave', () => {
    const w = atWave((x) => x.survive !== undefined), c = w.campaign!, size = c.waves[c.wave]!.spawn.length;
    let most = 0;
    while (c.survive! > 0) {
      step(w, {});
      most = Math.max(most, foes(w).length);
      if (w.tick % 200 === 0) for (const f of foes(w)) f.state = 'ko';
    }
    expect(most).toBe(size);
    expect(w.fighters.filter((f) => f.team === 1).length).toBeGreaterThan(size * 2);
    for (let i = 0; i < 3; i++) step(w, {});
    expect(foes(w)).toHaveLength(0);
    expect(c.phase).toBe('break');
  });

  describe('bot friends have their own lives', () => {
    const withBots = (difficulty: Difficulty, botLives?: number[]): World => {
      const players = ['kael', 'rook', 'pyra'];
      const registry = campaignRegistry(base, def, difficulty, players.length);
      return createCampaignWorld({
        def, stage: 0, difficulty, players, registry, stageDef: stages.find((s) => s.id === def.stages[0]!.stage)!, seed: 5,
        bots: 2, ...(botLives ? { botLives } : {}),
      });
    };
    const ko = (w: World, id: number) => { const f = w.fighters[id]!; f.state = 'ko'; f.hp = 0; onKo(w, f); };

    it('each bot gets a solo player\'s lives; the shared pool is sized for the humans only', () => {
      const w = withBots('hard'); // hard: 1 life per player
      expect(w.campaign!.lives).toBe(1);
      expect(botLivesLeft(w)).toEqual([1, 1]);
      expect(withBots('easy').campaign!.lives).toBe(7);
    });

    it('a bot KO spends its own life, never the shared ones, and a bot out of lives stays out', () => {
      const w = withBots('normal');
      ko(w, 1);
      expect(w.campaign!.lives).toBe(5);
      expect(botLivesLeft(w)).toEqual([4, 5]);
      expect(w.fighters[1]!.respawnAt).toBeGreaterThan(0);
      w.fighters[1]!.stocks = 1; ko(w, 1);
      expect(botLivesLeft(w)).toEqual([-1, 5]);
      expect(w.fighters[1]!.respawnAt).toBe(-1);
      expect(w.campaign!.lives).toBe(5);
    });

    it('the stage fails once every human is out, even with bots still standing', () => {
      const w = withBots('normal');
      w.campaign!.lives = 0;
      ko(w, 0);
      step(w, {});
      expect(w.campaign!.outcome).toBe('failed');
    });

    it('bot lives carry into the next stage; a bot that was out sits it out', () => {
      const w = withBots('normal', [1, -1]);
      expect(botLivesLeft(w)).toEqual([1, -1]);
      expect(w.fighters[2]!.state).toBe('ko');
    });
  });

  it('is deterministic through snapshot and restore mid-wave', () => {
    const a = world(1, 'normal', ['brakka', 'tide']);
    for (let i = 0; i < 400; i++) step(a, { 0: i % 7 === 0 ? 8 : 2, 1: i % 5 === 0 ? 8 : 1 });
    const reg = campaignRegistry(base, def, 'normal', 2);
    const b = restoreWorld(snapshotWorld(a), a.stage, reg);
    for (let i = 0; i < 300; i++) {
      const inp = { 0: i % 3 === 0 ? 8 : 0, 1: 1 };
      step(a, inp); step(b, inp);
    }
    expect(checksumWorld(b)).toBe(checksumWorld(a));
  });

  for (const stage of [0, 1, 2]) {
    it(`stage ${stage + 1} is clearable solo by a strong player (hard bot on easy)`, () => {
      const w = world(stage, 'easy', [['kael', 'brakka', 'sable'][stage]!], 11, 99);
      const p = w.fighters[0]!;
      for (let i = 0; i < 30 * 60 * 12 && !w.over; i++) step(w, { 0: playerInput(w) });
      expect(w.campaign!.outcome, `stage ${stage + 1} at wave ${w.campaign!.wave} lives ${w.campaign!.lives}`).toBe('clear');
      expect(p.stats.kos).toBeGreaterThan(0);
    }, 60000);
  }
});

/** Drive player 0 with the hard arena bot from outside the sim (as a seat bot would), so it still counts as a player. */
const minds = new WeakMap<World, BotMind>();
function playerInput(w: World): number {
  let m = minds.get(w);
  if (!m) { m = createBotMind(createRng(42), 'hard'); m.profile = { ...m.profile, useItems: true }; minds.set(w, m); }
  return botInput(w, 0, m);
}

describe('campaign AI does not twitch', () => {
  /** 30-tick windows in which an AI fighter turned round 8+ times (it was ~3000 over these runs before the fixes). */
  function twitches(stage: number, difficulty: Difficulty, seed: number): number {
    const w = world(stage, difficulty, ['kael', 'rook'], seed, 99);
    const minds = [createBotMind(createRng(seed * 99), 'easy'), createBotMind(createRng(seed * 7), 'normal')];
    const turns = new Map<number, number[]>();
    let n = 0;
    for (let t = 0; t < 4000 && !w.over; t++) {
      step(w, { 0: botInput(w, 0, minds[0]!), 1: botInput(w, 1, minds[1]!) });
      for (const f of w.fighters) {
        if (!f.ai || f.state === 'ko') continue;
        const h = turns.get(f.id) ?? [];
        h.push(f.facing);
        turns.set(f.id, h);
        if (h.length < 30) continue;
        let flips = 0;
        for (let i = h.length - 29; i < h.length; i++) if (h[i] !== h[i - 1]) flips++;
        if (flips >= 8) { n++; h.length = 0; }
      }
    }
    return n;
  }

  it('enemies waiting for an attack token, between two players, or at a wall hold still', () => {
    let n = 0;
    for (let stage = 0; stage < 3; stage++) for (const d of ['easy', 'normal'] as Difficulty[]) n += twitches(stage, d, stage + 1);
    expect(n).toBeLessThanOrEqual(5);
  }, 60000);
});

describe('online co-op campaign', () => {
  const rosterReg: CharacterRegistry = Object.fromEntries(roster.map((c) => [c.id, c]));
  const npcReg: CharacterRegistry = Object.fromEntries(npcs.map((c) => [c.id, c]));
  const start: MatchStart = {
    seed: 77, stageId: def.stages[1]!.stage, startTick: 0, campaign: { stage: 1, difficulty: 'hard', lives: 2 },
    seats: [{ seat: 0, defId: 'kael', team: 0 }, { seat: 1, defId: 'tide', team: 0 }, { seat: 2, defId: 'wren', team: 0 }],
  };
  const stage = stages.find((s) => s.id === start.stageId)!;

  it('a campaign MatchStart builds the campaign stage with the carried lives and per-player scaling', () => {
    const registry = matchRegistry(start, rosterReg, npcReg, def);
    expect(registry['hollow-tide']!.stats.hp).toBe(campaignRegistry(base, def, 'hard', 3)['hollow-tide']!.stats.hp);
    const m = new ServerMatch(start, stage, registry, def);
    expect(m.world.campaign).toMatchObject({ stage: 1, difficulty: 'hard', players: 3, lives: 2 });
    expect(m.world.fighters.map((f) => f.team)).toEqual([0, 0, 0]);
    expect(matchRegistry({ ...start, campaign: undefined }, rosterReg, npcReg, def)).toBe(rosterReg);
  });

  it('client prediction stays in step with the server through waves (checksums agree)', () => {
    const registry = matchRegistry(start, rosterReg, npcReg, def);
    const server = new ServerMatch(start, stage, registry, def);
    const client = new RollbackClient(start, 0, stage, registry, { campaign: def });
    const minds = [0, 1, 2].map((i) => createBotMind(createRng(i + 9), 'hard'));
    for (let t = 1; t <= 900; t++) {
      for (let i = 0; i < 3; i++) server.receive(i, { fromTick: t, frames: [botInput(server.world, i, minds[i]!)] });
      const out = server.step();
      client.onTickInputs(out.inputs);
      if (out.checksum) client.onChecksum(out.checksum);
      client.reconcile();
    }
    expect(server.world.fighters.length).toBeGreaterThan(3); // enemies spawned
    expect(client.needsSnapshot).toBe(false);
    expect(checksumWorld(client.confirmedWorld)).toBe(checksumWorld(server.world));
  });
});
