import { describe, it, expect } from 'vitest';
import type { Projectile, Status } from '@bf/shared';
import { launchLift, projectileVisual, statusVisual, weaponShape, afterimageEntry, INVISIBLE_ALPHA, STONE_TINT } from '../src/render/visuals';

const proj = (element: string, def: Partial<Projectile['def']> = {}, p: Partial<Projectile> = {}): Projectile => ({
  id: 1, ownerId: 0, creditId: 0, defFrom: 0, team: 0, defKey: 'k',
  def: { w: 20, h: 20, speed: 5, ttl: 30, element, ...def },
  x: 0, y: 0, z: 0, vx: 5, vy: 0, vz: 0, age: 0, facing: 1, hitsLeft: 1, hitTargets: [], damageMult: 1,
  speed: 5, armed: true, delayLeft: 0, landed: false, link: -1, ...p,
});
const st = (kind: Status['kind'], ticks = 10, amount = 0): Status => ({ kind, ticks, amount });

describe('projectileVisual', () => {
  it('maps every element to a distinct shape/colour recipe', () => {
    const els = ['wind', 'earth', 'arcane', 'shadow', 'water', 'fire', 'steel', 'forest', 'clockwork', 'glitch'];
    const keys = els.map((e) => projectileVisual(proj(e)).shape + projectileVisual(proj(e)).color);
    expect(new Set(keys).size).toBeGreaterThanOrEqual(9);
    expect(projectileVisual(proj('arcane')).trail).toBe(true);
    expect(projectileVisual(proj('glitch')).shape).toBe('square');
    expect(projectileVisual(proj('steel')).shape).toBe('arrow');
    expect(projectileVisual(proj('forest')).shape).toBe('arrow');
    expect(projectileVisual(proj('fire')).color).toBe(0x3ddc84);
  });
  it('recognises special projectiles by def flags', () => {
    expect(projectileVisual(proj('water', { stationary: true, blocksProjectiles: true })).shape).toBe('slab');
    expect(projectileVisual(proj('water', { stationary: true, hit: { damage: 8 } as never })).shape).toBe('pool');
    expect(projectileVisual(proj('fire', { stationary: true, hit: { damage: 8 } as never })).color).toBe(0x3ddc84);
    expect(projectileVisual(proj('arcane', { target: 'nearestEnemy' }, { armed: false })).shape).toBe('marker');
    expect(projectileVisual(proj('arcane', { target: 'nearestEnemy' }, { armed: true })).shape).toBe('rock');
  });
  it('a pulling projectile is drawn as a tornado in its element colour', () => {
    expect(projectileVisual(proj('wind', { pull: 3, pullRange: 160 }))).toMatchObject({ shape: 'tornado', color: 0xdff4f0, shadow: true });
  });
  it('only ground-level projectiles get no shadow gap: shadow flag is true except marker and pool', () => {
    expect(projectileVisual(proj('fire')).shadow).toBe(true);
    expect(projectileVisual(proj('water', { stationary: true, hit: { damage: 8 } as never })).shadow).toBe(false);
    expect(projectileVisual(proj('arcane', { target: 'nearestEnemy' }, { armed: false })).shadow).toBe(false);
  });
});

describe('statusVisual', () => {
  it('a two-colour fighter keeps its colours under its own buffs, not under what enemies do to it', () => {
    const own = statusVisual([st('haste'), st('armor')], 0, true);
    expect([own.tint, own.steam, own.stone]).toEqual([null, true, true]);
    expect(statusVisual([st('slow')], 0, true).tint).toBe(0x6fa8ff);
    expect(statusVisual([st('haste')], 0).tint).not.toBeNull();
  });
  it('has no effects with no statuses', () => {
    expect(statusVisual([], 0)).toEqual({ alpha: 1, tint: null, bubble: false, embers: false, stars: false, vines: false, muted: false, ice: false, marked: false, steam: false, stone: false, ward: false });
  });
  it('maps each status to its roster visual', () => {
    expect(statusVisual([st('invisible')], 0).alpha).toBe(INVISIBLE_ALPHA);
    expect(INVISIBLE_ALPHA).toBe(0.12);
    expect(statusVisual([st('slow')], 0).tint).toBe(0x6fa8ff);
    expect(statusVisual([st('stun')], 0).stars).toBe(true);
    expect(statusVisual([st('snare')], 0).vines).toBe(true);
    expect(statusVisual([st('silence')], 0).muted).toBe(true);
    expect(statusVisual([st('freeze')], 0)).toMatchObject({ ice: true, tint: 0xbfe6ff });
    expect(statusVisual([st('shield', 5, 40)], 0).bubble).toBe(true);
    const b0 = statusVisual([st('burn')], 0), b1 = statusVisual([st('burn')], 2);
    expect(b0.embers).toBe(true);
    expect(b0.tint).not.toBe(b1.tint); // flicker
  });
  it('armor: stone plates and a stone-grey tint that burn and slow override', () => {
    expect(statusVisual([st('armor')], 0)).toMatchObject({ stone: true, tint: STONE_TINT });
    expect(statusVisual([st('armor'), st('slow')], 0).tint).toBe(0x6fa8ff);
  });
  it('slow tint wins over burn flicker', () => {
    expect(statusVisual([st('burn'), st('slow')], 0).tint).toBe(0x6fa8ff);
  });
});

describe('weaponShape', () => {
  it('scales length with rig scale and keeps the kind', () => {
    expect(weaponShape({ kind: 'blade', length: 44 }, 1.5)).toEqual({ kind: 'blade', length: 66 });
    expect(weaponShape(undefined, 1)).toBeNull();
  });
});

describe('afterimageEntry', () => {
  const tape = [{ n: 1 }, { n: 2 }, { n: 3 }] as never[];
  it('replays tape[age-1] and clamps', () => {
    expect(afterimageEntry(tape, 1)).toEqual({ n: 1 });
    expect(afterimageEntry(tape, 3)).toEqual({ n: 3 });
    expect(afterimageEntry(tape, 99)).toEqual({ n: 3 });
    expect(afterimageEntry(tape, 0)).toEqual({ n: 1 });
    expect(afterimageEntry([], 1)).toBeUndefined();
  });
});

describe('launchLift', () => {
  const at = (p: Partial<Projectile>) => launchLift(proj('forest', {}, { defKey: 'quickShot', vx: 16, ...p }));
  it('draws an arrow from the bow hand, then settles onto its real height within 8 ticks', () => {
    const ys = Array.from({ length: 10 }, (_, age) => at({ age }).y);
    expect(ys[0]).toBe(22);
    for (let i = 1; i < 8; i++) expect(ys[i]).toBeLessThan(ys[i - 1]!);
    expect(ys.slice(8)).toEqual([0, 0]);
    expect(at({ age: 8 }).tilt).toBe(0);
  });
  it('tips the point down whichever way it flies', () => {
    expect(at({}).tilt).toBeGreaterThan(0);
    expect(at({ vx: -16 }).tilt).toBe(-at({}).tilt);
  });
  it('leaves other projectiles, reflected arrows and copied arrows alone', () => {
    expect(at({ defKey: 'thorn' })).toEqual({ y: 0, tilt: 0 });
    expect(at({ creditId: 1 })).toEqual({ y: 0, tilt: 0 });
    expect(at({ defFrom: 1 })).toEqual({ y: 0, tilt: 0 });
  });
  it('leaves the Marksman alone: his bow hand is already at the arrow height', () => {
    const p = proj('forest', {}, { defKey: 'quickShot', vx: 16 });
    expect(launchLift(p, 'npc-marksman')).toEqual({ y: 0, tilt: 0 });
    expect(launchLift(p, 'wren').y).toBe(22);
  });
});
