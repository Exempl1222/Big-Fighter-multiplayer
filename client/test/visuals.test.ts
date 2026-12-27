import { describe, it, expect } from 'vitest';
import type { Projectile, Status } from '@bf/shared';
import { castsShadow, launchLift, statusVisual, afterimageEntry, INVISIBLE_ALPHA, STONE_TINT } from '../src/render/visuals';

const proj = (element: string, def: Partial<Projectile['def']> = {}, p: Partial<Projectile> = {}): Projectile => ({
  id: 1, ownerId: 0, creditId: 0, defFrom: 0, team: 0, defKey: 'k',
  def: { w: 20, h: 20, speed: 5, ttl: 30, element, ...def },
  x: 0, y: 0, z: 0, vx: 5, vy: 0, vz: 0, age: 0, facing: 1, hitsLeft: 1, hitTargets: [], damageMult: 1,
  speed: 5, armed: true, delayLeft: 0, landed: false, link: -1, ...p,
});
const st = (kind: Status['kind'], ticks = 10, amount = 0): Status => ({ kind, ticks, amount });

describe('castsShadow', () => {
  const pool = { stationary: true, hit: { damage: 8 } as never };
  it('things in flight, vortexes and walls drop one; floor areas and armed traps do not', () => {
    expect(castsShadow(proj('fire'))).toBe(true);
    expect(castsShadow(proj('wind', { pull: 3, pullRange: 160 }))).toBe(true);
    expect(castsShadow(proj('water', { stationary: true, blocksProjectiles: true }))).toBe(true);
    expect(castsShadow(proj('water', pool))).toBe(false);
    expect(castsShadow(proj('arcane', { speed: 0, hit: { damage: 8 } as never }))).toBe(false);
  });
  it('a dropped strike has one only once it is falling, not while its ring warns', () => {
    expect(castsShadow(proj('arcane', { target: 'nearestEnemy' }, { armed: false }))).toBe(false);
    expect(castsShadow(proj('arcane', { target: 'nearestEnemy' }, { armed: true }))).toBe(true);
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
    expect(statusVisual([], 0)).toEqual({ alpha: 1, tint: null, embers: false, stars: false, vines: false, ice: false, steam: false, stone: false });
  });
  it('maps each status to its roster visual', () => {
    expect(statusVisual([st('invisible')], 0).alpha).toBe(INVISIBLE_ALPHA);
    expect(INVISIBLE_ALPHA).toBe(0.12);
    expect(statusVisual([st('slow')], 0).tint).toBe(0x6fa8ff);
    expect(statusVisual([st('stun')], 0).stars).toBe(true);
    expect(statusVisual([st('snare')], 0).vines).toBe(true);
    expect(statusVisual([st('freeze')], 0)).toMatchObject({ ice: true, tint: 0xbfe6ff });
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
