import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import type { SimEvent, World } from '@bf/shared';
import { castKey, HEAVY_DAMAGE, MUSIC_KEYS, moveSoundKind, pitchFor, SFX_KEYS, soundsFor, variant, WorldSounds } from '../src/audio/sounds';
import { REGISTRY } from '../src/gameData';

const hit = (o: Partial<Extract<SimEvent, { type: 'hit' }>> = {}): SimEvent =>
  ({ type: 'hit', attacker: 0, target: 1, damage: 10, defended: false, x: 0, y: 0, z: 0, element: 'fire', knockdown: false, ...o });

describe('sound assets', () => {
  it('every effect and track has a built file', () => {
    for (const k of SFX_KEYS) expect(existsSync(new URL(`../../assets/sfx/${k}.mp3`, import.meta.url)), k).toBe(true);
    for (const k of MUSIC_KEYS) expect(existsSync(new URL(`../../assets/music/${k}.mp3`, import.meta.url)), k).toBe(true);
  });

  it('the build script table matches the client keys', () => {
    const py = readFileSync(new URL('../../tools/build_sfx.py', import.meta.url), 'utf8');
    const built = [...py.matchAll(/^\s{4}'(\w+)': \('/gm)].map((m) => m[1]);
    expect(built.sort()).toEqual([...SFX_KEYS].sort());
  });

  it('every vendored sound pack is in the licence log', () => {
    const log = readFileSync(new URL('../../assets/LICENSES.md', import.meta.url), 'utf8');
    const py = readFileSync(new URL('../../tools/build_sfx.py', import.meta.url), 'utf8');
    const packs = new Set([...py.matchAll(/'([a-z0-9-]+)\/[^']+\.(?:flac|wav|ogg|mp3)'/g)].map((m) => m[1]));
    for (const p of packs) expect(log, p).toContain(`vendor/sound/${p}/`);
  });
});

describe('soundsFor', () => {
  it('light, heavy and blocked hits sound different', () => {
    expect(soundsFor(hit(), 5)[0]!.key).toMatch(/^hit_light[123]$/);
    expect(soundsFor(hit({ damage: HEAVY_DAMAGE }), 5)[0]!.key).toMatch(/^hit_heavy[123]$/);
    expect(soundsFor(hit({ defended: true, damage: 50 }), 5)[0]!.key).toMatch(/^block[123]$/);
  });

  it('a knockdown adds a delayed thud', () => {
    const cues = soundsFor(hit({ knockdown: true }), 5);
    expect(cues.map((c) => c.key)).toContain('thud');
    expect(cues.find((c) => c.key === 'thud')!.delay).toBeGreaterThan(0);
  });

  it('is deterministic for the same event and tick', () => {
    expect(soundsFor(hit(), 42)).toEqual(soundsFor(hit(), 42));
  });

  it('maps the other events and leaves win/draw to the scenes', () => {
    expect(soundsFor({ type: 'teleport', id: 0, fromX: 0, fromZ: 0 }, 1)[0]!.key).toBe('teleport');
    expect(soundsFor({ type: 'counter', id: 0 }, 1)[0]!.key).toBe('counter');
    expect(soundsFor({ type: 'ko', id: 0 }, 1).map((c) => c.key)).toEqual(['ko', 'thud']);
    expect(soundsFor({ type: 'win', team: 0 }, 1)).toEqual([]);
    expect(soundsFor({ type: 'draw' }, 1)).toEqual([]);
  });
});

describe('helpers', () => {
  it('variant stays in 1..n', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add(variant(3, i, i * 7));
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  it('every roster element has its own cast sound', () => {
    const elements = Object.values(REGISTRY).map((d) => d.theme.element);
    const keys = elements.map(castKey);
    expect(new Set(keys).size).toBe(new Set(elements).size);
    expect(castKey('nonsense')).toBe('cast_arcane');
  });

  it('bigger fighters pitch down', () => {
    expect(pitchFor(1)).toBe(1);
    expect(pitchFor(1.15)).toBeLessThan(1);
  });

  it('melee moves swing, spawning moves do not', () => {
    const kael = REGISTRY['kael']!;
    expect(moveSoundKind(kael, 'attack1')).toBe('swing');
    const spawner = Object.values(REGISTRY).flatMap((d) => Object.keys(d.moves).map((m) => [d, m] as const))
      .find(([d, m]) => d.moves[m]!.frames.some((f) => f.spawn));
    expect(spawner && moveSoundKind(spawner[0], spawner[1])).toBe('none');
  });
});

describe('WorldSounds', () => {
  const kael = REGISTRY['kael']!;
  const fighter = (o: object) => ({ id: 0, def: kael, state: 'idle', stateTick: 0, moveId: null, y: 0, ...o });
  const world = (tick: number, f: object, projectiles: object[] = []) => ({ tick, fighters: [fighter(f)], projectiles }) as unknown as World;

  it('swings once per move start, even when the same world is replayed after a rollback', () => {
    const s = new WorldSounds();
    expect(s.update(world(10, { state: 'move', moveId: 'attack1', stateTick: 0 })).map((c) => c.key)).toEqual([expect.stringMatching(/^swing[123]$/)]);
    expect(s.update(world(11, { state: 'move', moveId: 'attack1', stateTick: 1 }))).toEqual([]);
    expect(s.update(world(10, { state: 'move', moveId: 'attack1', stateTick: 0 }))).toEqual([]);
  });

  it('jumps and lands', () => {
    const s = new WorldSounds();
    expect(s.update(world(1, { state: 'jump', stateTick: 0, y: 0 })).map((c) => c.key)).toEqual(['jump']);
    expect(s.update(world(20, { state: 'jump', stateTick: 19, y: 40 }))).toEqual([]);
    expect(s.update(world(30, { state: 'idle', stateTick: 0, y: 0 })).map((c) => c.key)).toEqual(['land']);
  });

  it('casts once per projectile volley', () => {
    const s = new WorldSounds();
    const p = (id: number) => ({ id, ownerId: 0, defKey: 'bolt', age: 0, def: { element: 'fire' } });
    expect(s.update(world(5, {}, [p(1), p(2), p(3)])).map((c) => c.key)).toEqual(['cast_fire']);
  });
});

describe('Perfect Guard (parry) sound', () => {
  it('rings: a pitched-up blade clash, then the counter sting', () => {
    const cues = soundsFor({ type: 'parry', id: 0, x: 0, y: 0, z: 0 }, 3);
    expect(cues.map((c) => c.key)).toEqual(['blade1', 'counter']);
    expect(cues[0]!.rate).toBeGreaterThan(1);
  });
});
