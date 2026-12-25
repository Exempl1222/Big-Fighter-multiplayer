import { describe, it, expect } from 'vitest';
import { addFighter, createWorld, type Fighter } from '@bf/shared';
import { LOCAL_REGISTRY, REGISTRY, loadStage } from '../src/gameData';
import { CAMPAIGN_BASE } from '../src/campaignData';
import { effectsFor, particleVelocity, PARTICLE_LIFE, type FxContext } from '../src/fx';
import { DEFAULT_FX, ELEMENT_FX, castStyle, elementFx, elementOf, isSpecialSource, sparkAngle, specialMoves, startsSpecial, swooshFor } from '../src/render/elementFx';
import { SPECIAL_HIT } from '../src/fx';

const fighter = (id: string): Fighter => {
  const w = createWorld(loadStage(), 1);
  const f = addFighter(w, LOCAL_REGISTRY[id]!, 0, 0);
  f.x = 500; f.z = 100; f.facing = 1;
  return f;
};
/** Put `f` on the first hitbox frame of `move`. */
const onHitbox = (f: Fighter, move: string): Fighter => {
  f.state = 'move'; f.moveId = move; f.frameTick = 0;
  f.frameIndex = f.def.moves[move]!.frames.findIndex((fr) => fr.hitbox);
  return f;
};

describe('element bending styles', () => {
  it('every fighter element has its own look, and all ten swoosh shapes differ', () => {
    const elements = Object.values(REGISTRY).map((c) => c.theme.element);
    for (const e of elements) expect(ELEMENT_FX[e], e).toBeDefined();
    expect(new Set(elements.map((e) => ELEMENT_FX[e]!.shape)).size).toBe(elements.length);
    expect(elementFx('crate')).toBe(DEFAULT_FX);
  });

  it('music notes stay with Wren: the Marksman casts with leaves', () => {
    expect(castStyle(ELEMENT_FX.forest!.cast, 'wren')).toBe('note');
    expect(castStyle(ELEMENT_FX.forest!.cast, 'npc-marksman')).toBe('leaf');
    expect(castStyle('ember', 'npc-marksman')).toBe('ember');
  });

  it('Solstice draws each move and projectile in ice or ember, in both phases; everyone else keeps their element', () => {
    for (const id of ['solstice', 'solstice@2']) {
      const def = LOCAL_REGISTRY[id]!;
      for (const m of ['attack1', 'rimeLock', 'rimeRing', 'frostfireBolts', 'equinox', 'frostBolt', 'icePillar']) expect(elementOf(def, m), m).toBe('ice');
      for (const m of ['attack2', 'attack3', 'flareStep', 'pillarOfAsh', 'cinderSweep', 'fireBolt', 'flamePillar', 'ashPillar']) expect(elementOf(def, m), m).toBe('ember');
    }
    expect(elementOf(REGISTRY.pyra!, 'attack1')).toBe('fire');
    expect(swooshFor(onHitbox(fighter('solstice'), 'rimeRing'))!.colors).toEqual(ELEMENT_FX.ice!.colors);
  });

  it('special moves: command targets and everything they lead to, never basics', () => {
    expect(specialMoves(REGISTRY.kael!).has('cyclone')).toBe(true);
    expect(specialMoves(REGISTRY.kael!).has('attack1')).toBe(false);
    expect(specialMoves(REGISTRY.sable!).has('riposteStrike')).toBe(true); // counter follow-up
    expect(specialMoves(REGISTRY.wren!).has('wildsong')).toBe(true);
  });

  it('a special hitbox gets its full swoosh; basics a faint one, weapon swings stronger', () => {
    const spin = swooshFor(onHitbox(fighter('kael'), 'spinKick'))!;
    expect(spin).toMatchObject({ shape: 'spiral', special: true, alpha: 1 });
    expect(spin.x0).toBeGreaterThanOrEqual(490);
    const jab = swooshFor(onHitbox(fighter('kael'), 'attack1'))!;
    const cut = swooshFor(onHitbox(fighter('sable'), 'attack2'))!;
    expect(jab.special).toBe(false);
    expect(jab.alpha).toBeLessThan(cut.alpha);
    expect(cut).toMatchObject({ shape: 'crescent' });
    expect(cut.alpha).toBeLessThan(1);
    const idle = fighter('kael');
    expect(swooshFor(idle)).toBeNull();
  });

  it('the Scrapper strikes bare-handed: no shadow claws on any of his attacks', () => {
    const w = createWorld(loadStage(), 1), f = addFighter(w, CAMPAIGN_BASE['npc-scrapper']!, 0, 0);
    for (const m of ['attack1', 'attack2', 'attack3', 'runAttack', 'jumpAttack']) expect(swooshFor(onHitbox(f, m)), m).toBeNull();
  });

  it('blade trails follow the blade: stabs run straight, rising cuts sweep up, chops come down', () => {
    const w = createWorld(loadStage(), 1), d = addFighter(w, CAMPAIGN_BASE['npc-duelist']!, 0, 0);
    const of = (m: string) => swooshFor(onHitbox(d, m))!.strike!;
    expect(of('attack1')).toMatchObject({ kind: 'thrust', tilt: 0 });
    expect(of('attack2')).toMatchObject({ kind: 'swing', up: true });
    expect(of('attack3').kind).toBe('swing');
    expect(of('attack3').up).toBeUndefined();
    expect(of('runAttack').kind).toBe('thrust');
    expect([sparkAngle(of('attack2')) > 0, sparkAngle(of('attack3')) < 0, sparkAngle(of('attack1'))]).toEqual([true, true, 0]);
    expect(swooshFor(onHitbox(fighter('sable'), 'risingEdge'))!.strike).toMatchObject({ kind: 'swing', up: true });
    expect(swooshFor(onHitbox(fighter('sable'), 'attack1'))!.strike!.kind).toBe('thrust');
    expect(swooshFor(onHitbox(fighter('kael'), 'spinKick'))!.strike).toBeUndefined(); // no blade
  });

  it('the Lancer stabs along his spear and sweeps low', () => {
    const w = createWorld(loadStage(), 1), l = addFighter(w, CAMPAIGN_BASE['npc-lancer']!, 0, 0);
    const of = (m: string) => swooshFor(onHitbox(l, m))!.strike!;
    for (const m of ['attack1', 'attack3', 'runAttack', 'jumpAttack', 'lanceThrust']) expect(of(m).kind, m).toBe('thrust');
    expect(of('attack2')).toMatchObject({ kind: 'swing', flat: 0.3 });
    expect([of('attack3').tilt < -20, of('jumpAttack').tilt < -20]).toEqual([true, true]);
  });

  it('Sable\'s combo follow-ups trail like her basics; fighters without a blade keep theirs bare', () => {
    const of = (m: string) => swooshFor(onHitbox(fighter('sable'), m));
    expect(of('risingSlash')).toMatchObject({ special: false, strike: { kind: 'swing', up: true } });
    expect(of('lungeThrust')!.strike!.kind).toBe('thrust');
    expect(of('ankleCut')!.strike!.y).toBeLessThan(of('lungeThrust')!.strike!.y);
    // her cuts end where the rapier is drawn: slanting down on side and jump cuts, up on rising ones
    for (const m of ['attack2', 'crescentSlash', 'riposteStrike', 'jumpAttack']) expect(of(m)!.strike!.tilt, m).toBeLessThan(0);
    for (const m of ['risingEdge', 'risingSlash']) expect(of(m)!.strike!.tilt, m).toBeGreaterThan(45);
    expect(swooshFor(onHitbox(fighter('kael'), 'risingKnee'))).toBeNull();
  });

  it('Iaido draws a straight cut across its charged width', () => {
    const tap = swooshFor(onHitbox(fighter('sable'), 'iaido'))!;
    expect(tap).toMatchObject({ shape: 'cut', special: true, x0: 500, x1: 680 });
    expect(tap.zRange).toBeUndefined();
    const f = onHitbox(fighter('sable'), 'iaido');
    f.chargeTicks = 24;
    expect(swooshFor(f)!.x1).toBe(920);
  });

  it('Kindle is pushed out of her palms, not up from the floor; her other fire strikes keep the floor flames', () => {
    const f = onHitbox(fighter('pyra'), 'kindle'), hb = f.def.moves.kindle!.frames[f.frameIndex]!.hitbox!, j = swooshFor(f)!.jet!;
    expect(j.y).toBeGreaterThan(50);
    expect(Math.abs(j.x + j.r - (hb.x + hb.w))).toBeLessThanOrEqual(20); // the fire ends about where the hit does
    expect(swooshFor(onHitbox(fighter('pyra'), 'detonation'))!.jet).toBeUndefined();
  });

  it('Wildsong draws sound rings around Wren on both sides', () => {
    const s = swooshFor(onHitbox(fighter('wren'), 'wildsong'))!;
    expect(s.shape).toBe('rings');
    expect(s.x0).toBeLessThan(500);
    expect(s.x1).toBeGreaterThan(500);
  });

  it('a cast flare fires once, on the first frame of a special', () => {
    const f = onHitbox(fighter('pyra'), 'phoenixRise');
    expect(startsSpecial(f, null)).toBe(true);
    expect(startsSpecial(f, 'phoenixRise')).toBe(false);
    expect(startsSpecial(onHitbox(fighter('pyra'), 'attack1'), null)).toBe(false);
  });

  it('hits throw the attacker element particles; blocked hits and crates spark', () => {
    const ctx: FxContext = { accentOf: () => 0x123456, position: () => ({ x: 0, y: 0, z: 0 }), bodyHeight: () => 80 };
    const style = (element: string, defended = false) => effectsFor({
      type: 'hit', attacker: 0, target: 1, damage: 30, defended, x: 0, y: 0, z: 0, element, knockdown: false,
    }, ctx).find((e) => e.kind === 'particles' && e.y !== 0 || e.kind === 'particles');
    expect(style('earth')).toMatchObject({ style: 'rock' });
    expect(style('water')).toMatchObject({ style: 'drop' });
    expect(style('earth', true)).toMatchObject({ style: 'spark' });
    expect(style('crate')).toMatchObject({ style: 'spark', color: 0x123456 });
  });

  it('rocks and drops are thrown up (then fall); runes, notes and steam drift up; lingering styles last longer', () => {
    for (const st of ['rock', 'drop', 'rune', 'note', 'steam'] as const) expect(particleVelocity(st, 0.3, 0.5).vy).toBeGreaterThan(0);
    expect(PARTICLE_LIFE.smoke).toBeGreaterThan(PARTICLE_LIFE.spark);
    expect(PARTICLE_LIFE.pixel).toBeLessThan(PARTICLE_LIFE.spark);
  });

  it('special hits land big: shake, two bursts (one element shockwave) and a particle shower; punches and blocks do not', () => {
    const ctx: FxContext = {
      accentOf: () => 0x123456, position: () => ({ x: 0, y: 0, z: 0 }), bodyHeight: () => 80,
      isSpecialHit: (_id, src) => isSpecialSource(REGISTRY.brakka!, src),
    };
    const hit = (source: string, defended = false) => effectsFor({
      type: 'hit', attacker: 0, target: 1, damage: 120, defended, x: 0, y: 0, z: 0, element: 'earth', knockdown: true, source,
    }, ctx);
    const slam = hit('groundSlam');
    expect(slam.filter((e) => e.kind === 'burst')).toHaveLength(2);
    expect(slam).toContainEqual({ kind: 'shake', px: SPECIAL_HIT.shakeKnockdown[0], ms: SPECIAL_HIT.shakeKnockdown[1] });
    expect(slam).toContainEqual(expect.objectContaining({ kind: 'particles', style: 'rock', count: SPECIAL_HIT.particles }));
    expect(hit('attack3').filter((e) => e.kind === 'burst')).toHaveLength(1);
    expect(hit('groundSlam', true).filter((e) => e.kind === 'burst')).toHaveLength(1);
  });

  it('special sources: special moves and their projectiles, never basics or basic arrows', () => {
    expect(isSpecialSource(REGISTRY.wren!, 'volley')).toBe(true);
    expect(isSpecialSource(REGISTRY.wren!, 'arrow')).toBe(true); // volley's projectile
    expect(isSpecialSource(REGISTRY.wren!, 'snapShot')).toBe(false); // basic arrow
    expect(isSpecialSource(REGISTRY.wren!, 'attack1')).toBe(false);
    expect(isSpecialSource(REGISTRY.wren!, undefined)).toBe(false);
  });
});
