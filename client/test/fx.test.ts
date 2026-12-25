import { describe, it, expect } from 'vitest';
import type { SimEvent } from '@bf/shared';
import { burstSize, castVelocity, particleStart, effectsFor, fxHash, particleVelocity, DUST_COLOR, FLASH_FRAMES, STONE_COLOR, WIND_COLOR, SHAKE_PX, SHAKE_MS, NEUTRAL_COLOR, type FxContext } from '../src/fx';

const ctx: FxContext = {
  accentOf: (id) => (id === 0 ? 0x11aa33 : id === 1 ? 0xcc2244 : undefined),
  position: (id) => ({ x: 100 + id * 50, y: 0, z: 40 }),
  bodyHeight: () => 80,
};
const hit = (o: Partial<Extract<SimEvent, { type: 'hit' }>> = {}): SimEvent => ({
  type: 'hit', attacker: 0, target: 1, damage: 25, defended: false, x: 200, y: 30, z: 60, element: 'none', knockdown: false, ...o,
});
const kinds = (e: SimEvent) => effectsFor(e, ctx).map((f) => f.kind);

describe('effectsFor', () => {
  it('flashes the target for 2 frames on a clean hit', () => {
    const fl = effectsFor(hit(), ctx).find((f) => f.kind === 'flash');
    expect(fl).toEqual({ kind: 'flash', fighter: 1, frames: FLASH_FRAMES });
    expect(FLASH_FRAMES).toBe(2);
  });
  it('defended hit yields no flash', () => {
    expect(kinds(hit({ defended: true }))).not.toContain('flash');
  });
  it('knockdown hit yields a 4px / 150ms shake; plain hit does not', () => {
    const sh = effectsFor(hit({ knockdown: true }), ctx).find((f) => f.kind === 'shake');
    expect(sh).toEqual({ kind: 'shake', px: SHAKE_PX, ms: SHAKE_MS });
    expect([SHAKE_PX, SHAKE_MS]).toEqual([4, 150]);
    expect(kinds(hit())).not.toContain('shake');
  });
  it('hit particles: 6-10, attacker accent colour, at the hit position', () => {
    for (const damage of [1, 25, 50, 200]) for (const defended of [false, true]) {
      const p = effectsFor(hit({ damage, defended }), ctx).find((f) => f.kind === 'particles')!;
      expect(p.kind === 'particles' && p.count).toBeGreaterThanOrEqual(6);
      expect(p.kind === 'particles' && p.count).toBeLessThanOrEqual(10);
      expect(p).toMatchObject({ color: 0x11aa33, x: 200, y: 30, z: 60, style: 'spark' });
    }
  });
  it('every hit bursts at the hit point, bigger for harder hits, small when blocked', () => {
    const b = (o: Parameters<typeof hit>[0]) => effectsFor(hit(o), ctx).find((f) => f.kind === 'burst');
    expect(b({ damage: 10 })).toMatchObject({ x: 200, y: 30, z: 60, color: 0x11aa33 });
    expect(burstSize(10, false)).toBeLessThan(burstSize(40, false));
    expect(burstSize(400, false)).toBe(2);
    expect(burstSize(40, true)).toBe(0.6);
  });
  it('knockdown kicks up dust at the target\'s feet; a plain hit does not', () => {
    const dust = (o: Parameters<typeof hit>[0]) => effectsFor(hit(o), ctx).filter((f) => f.kind === 'particles' && f.style === 'puff');
    expect(dust({ knockdown: true })).toEqual([{ kind: 'particles', style: 'puff', x: 150, y: 0, z: 40, count: 6, color: DUST_COLOR }]);
    expect(dust({})).toEqual([]);
  });
  it('crate / unknown attacker uses the neutral colour', () => {
    const p = effectsFor(hit({ attacker: 99 }), ctx).find((f) => f.kind === 'particles');
    expect(p).toMatchObject({ color: NEUTRAL_COLOR });
  });
  it('is pure: same input, same output', () => {
    expect(effectsFor(hit({ knockdown: true }), ctx)).toEqual(effectsFor(hit({ knockdown: true }), ctx));
  });
  it('counter flashes the counter-user and bursts sparks in their accent colour', () => {
    const fx = effectsFor({ type: 'counter', id: 0 }, ctx);
    expect(fx).toEqual([
      { kind: 'flash', fighter: 0, frames: FLASH_FRAMES },
      { kind: 'burst', x: 100, y: 40, z: 40, color: 0x11aa33, size: 1.5 },
      { kind: 'particles', style: 'spark', x: 100, y: 40, z: 40, count: 10, color: 0x11aa33 },
    ]);
  });
  it('status burn yields ember particles at the target', () => {
    const fx = effectsFor({ type: 'status', id: 1, kind: 'burn' }, ctx);
    expect(fx).toHaveLength(1);
    expect(fx[0]).toMatchObject({ kind: 'particles', style: 'ember', x: 150, y: 40, z: 40 });
  });
  it('slow and snare yield their own particle styles; other statuses none', () => {
    expect(effectsFor({ type: 'status', id: 0, kind: 'slow' }, ctx)[0]).toMatchObject({ style: 'frost' });
    expect(effectsFor({ type: 'status', id: 0, kind: 'snare' }, ctx)[0]).toMatchObject({ style: 'leaf', y: 0 });
    for (const kind of ['stun', 'invisible', 'shield'] as const) expect(effectsFor({ type: 'status', id: 0, kind }, ctx)).toEqual([]);
  });
  it('teleport yields a puff at the old and the new spot', () => {
    const fx = effectsFor({ type: 'teleport', id: 1, fromX: 10, fromZ: 20 }, ctx);
    expect(fx).toHaveLength(2);
    expect(fx[0]).toMatchObject({ kind: 'particles', style: 'puff', x: 10, z: 20, y: 0 });
    expect(fx[1]).toMatchObject({ kind: 'particles', style: 'puff', x: 150, z: 40 });
  });
  it('Tempest Step air jump: a wind ring and wisps under the feet', () => {
    const fx = effectsFor({ type: 'airJump', id: 0, x: 300, y: 90, z: 50 }, ctx);
    expect(fx).toContainEqual({ kind: 'burst', x: 300, y: 90, z: 50, color: WIND_COLOR, size: 1.1 });
    expect(fx.some((f) => f.kind === 'particles' && f.style === 'wisp' && f.y === 90)).toBe(true);
  });
  it('super armor: a stone flash on the armored fighter', () => {
    const fx = effectsFor({ type: 'armor', id: 1 }, ctx);
    expect(fx[0]).toEqual({ kind: 'flash', fighter: 1, frames: FLASH_FRAMES });
    expect(fx.some((f) => f.kind === 'particles' && f.style === 'rock' && f.color === STONE_COLOR)).toBe(true);
  });
  it('Mountain Drop quake: a big shake, a ground burst, rocks and dust at the landing spot', () => {
    const fx = effectsFor({ type: 'quake', id: 0, x: 500, z: 70 }, ctx);
    expect(fx.map((f) => f.kind)).toEqual(['shake', 'burst', 'particles', 'particles']);
    expect(fx[1]).toMatchObject({ x: 500, y: 0, z: 70, size: 3 });
  });
  it('ko/win/draw yield nothing', () => {
    expect(effectsFor({ type: 'ko', id: 0 }, ctx)).toEqual([]);
    expect(effectsFor({ type: 'win', team: 0 }, ctx)).toEqual([]);
    expect(effectsFor({ type: 'draw' }, ctx)).toEqual([]);
  });
});

describe('fxHash', () => {
  it('is deterministic and in [0,1)', () => {
    expect(fxHash(7)).toBe(fxHash(7));
    for (let i = 0; i < 100; i++) { const v = fxHash(i); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
    expect(fxHash(1)).not.toBe(fxHash(2));
  });
});

describe('particleVelocity', () => {
  const samples = [0, 0.13, 0.37, 0.5, 0.74, 0.99];
  it('embers always rise; frost drifts up slowly; leaves settle down', () => {
    for (const a of samples) for (const m of samples) {
      expect(particleVelocity('ember', a, m).vy).toBeGreaterThan(0);
      const f = particleVelocity('frost', a, m).vy;
      expect(f).toBeGreaterThan(0); expect(f).toBeLessThan(particleVelocity('ember', a, 0).vy);
      expect(particleVelocity('leaf', a, m).vy).toBeLessThan(0);
    }
  });
  it('sparks and puffs burst outward and never downward', () => {
    for (const st of ['spark', 'puff'] as const) for (const a of samples) {
      const v = particleVelocity(st, a, 0.5);
      expect(v.vy).toBeGreaterThanOrEqual(0);
      expect(Math.hypot(v.vx, v.vy)).toBeGreaterThan(0);
    }
  });
});

describe('Perfect Guard (parry) look', () => {
  it('a white steel ring and glints at the contact point, a flash on the parrier', () => {
    const fx = effectsFor({ type: 'parry', id: 0, x: 300, y: 45, z: 100 }, ctx);
    expect(fx.find((f) => f.kind === 'flash')).toMatchObject({ fighter: 0 });
    expect(fx.find((f) => f.kind === 'burst')).toMatchObject({ x: 300, y: 45, z: 100, color: 0xffffff });
    expect(fx.some((f) => f.kind === 'particles' && f.style === 'spark')).toBe(true);
  });
});

describe('particles show the blow', () => {
  it('fly the way it went, a few back; no direction leaves them alone', () => {
    const v = { vx: -40, vy: 20 };
    expect(castVelocity(v, 0, 0.5, 0.9)).toEqual(v);
    expect(castVelocity(v, 1, 0.5, 0.9).vx).toBeGreaterThan(40);
    expect(castVelocity(v, -1, 0.5, 0.9).vx).toBeLessThan(-40);
    expect(castVelocity(v, 1, 0.5, 0.1).vx).toBeLessThan(0);
    const flat = { vx: 60, vy: 0 };
    for (const dir of [1, -1]) { // sparks follow the blade: up with a rising cut, down with a chop, always away from the attacker
      expect(castVelocity(flat, dir, 0.5, 0.9, 50).vy).toBeGreaterThan(40);
      expect(castVelocity(flat, dir, 0.5, 0.9, -30).vy).toBeLessThan(-40);
      expect(castVelocity(flat, dir, 0.5, 0.9, 50).vx * dir).toBeGreaterThan(40);
    }
  });
  it('a batch never starts on one spot, and slow styles start further apart', () => {
    const reach = (st: 'smoke' | 'spark'): number => Math.max(...Array.from({ length: 40 }, (_, i) => Math.abs(particleStart(st, { vx: 0, vy: 0 }, fxHash(i), fxHash(i + 99)).dx)));
    expect(reach('spark')).toBeGreaterThan(3);
    expect(reach('smoke')).toBeGreaterThan(reach('spark') * 2);
  });
});
