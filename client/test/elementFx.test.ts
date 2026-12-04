import { describe, it, expect } from 'vitest';
import { addFighter, createWorld, type Fighter } from '@bf/shared';
import { REGISTRY, loadStage } from '../src/gameData';
import { effectsFor, particleVelocity, PARTICLE_LIFE, type FxContext } from '../src/fx';
import { DEFAULT_FX, ELEMENT_FX, elementFx, specialMoves, startsSpecial, swooshFor } from '../src/render/elementFx';

const fighter = (id: string): Fighter => {
  const w = createWorld(loadStage(), 1);
  const f = addFighter(w, REGISTRY[id]!, 0, 0);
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

  it('special moves: command targets and everything they lead to, never basics', () => {
    expect(specialMoves(REGISTRY.kael!).has('cyclone')).toBe(true);
    expect(specialMoves(REGISTRY.kael!).has('attack1')).toBe(false);
    expect(specialMoves(REGISTRY.sable!).has('riposteStrike')).toBe(true); // counter follow-up
    expect(specialMoves(REGISTRY.wren!).has('wildsong')).toBe(true);
  });

  it('a special hitbox gets its full swoosh; basics a faint one, weapon swings stronger', () => {
    const spin = swooshFor(onHitbox(fighter('kael'), 'spinKick'))!;
    expect(spin).toMatchObject({ shape: 'spiral', special: true, alpha: 1 });
    expect(spin.x0).toBeGreaterThan(490);
    const jab = swooshFor(onHitbox(fighter('kael'), 'attack1'))!;
    const cut = swooshFor(onHitbox(fighter('sable'), 'attack2'))!;
    expect(jab.special).toBe(false);
    expect(jab.alpha).toBeLessThan(cut.alpha);
    expect(cut).toMatchObject({ shape: 'crescent' });
    expect(cut.alpha).toBeLessThan(1);
    const idle = fighter('kael');
    expect(swooshFor(idle)).toBeNull();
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
});
