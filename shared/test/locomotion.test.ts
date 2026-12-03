import { describe, expect, it } from 'vitest';
import { Button, GRAVITY, MP_MAX, MP_REGEN_PER_TICK, addFighter, createWorld, step } from '../src';
import { testChar, testStage } from './fixtures';

const L = Button.Left, R = Button.Right, U = Button.Up, D = Button.Down;

function setup() {
  const w = createWorld(testStage(), 1);
  const f = addFighter(w, testChar(), 0, 0);
  return { w, f, s: f.def.stats };
}
const run = (w: ReturnType<typeof setup>['w'], frames: number[]) => frames.forEach((b) => step(w, { 0: b }));

describe('locomotion', () => {
  it('walk right moves walkX per tick', () => {
    const { w, f, s } = setup();
    const x0 = f.x;
    run(w, [R, R, R]);
    expect(f.x).toBe(x0 + 3 * s.walkX);
    expect(f.state).toBe('walk');
    expect(f.facing).toBe(1);
  });

  it('walk up reduces z by walkZ', () => {
    const { w, f, s } = setup();
    const z0 = f.z;
    run(w, [U, U]);
    expect(f.z).toBe(z0 - 2 * s.walkZ);
    run(w, [D]);
    expect(f.z).toBe(z0 - s.walkZ);
  });

  it('fighters face the stage centre on spawn', () => {
    const w = createWorld(testStage(), 1);
    expect(addFighter(w, testChar(), 0, 0).facing).toBe(1);
    expect(addFighter(w, testChar(), 1, 1).facing).toBe(-1);
  });

  it('double-tap right enters run', () => {
    const { w, f, s } = setup();
    run(w, [R, 0, R]);
    expect(f.state).toBe('run');
    const x0 = f.x;
    run(w, [0, 0]); // runs with no keys held
    expect(f.state).toBe('run');
    expect(f.x).toBe(x0 + 2 * s.runX);
  });

  it('run ends on opposite direction or defend', () => {
    const a = setup();
    run(a.w, [R, 0, R, 0, L]);
    expect(a.f.state).not.toBe('run');
    const b = setup();
    run(b.w, [R, 0, R, 0, Button.Defend]);
    expect(b.f.state).toBe('defend');
  });

  it('jump arcs and lands back on y=0 within expected ticks', () => {
    const { w, f, s } = setup();
    run(w, [Button.Jump]);
    expect(f.state).toBe('jump');
    expect(f.vy).toBe(s.jumpVy);
    // expected airtime from the same integration order: y += vy; vy -= GRAVITY
    let y = 0, vy = s.jumpVy, expected = 0;
    do { y += vy; vy -= GRAVITY; expected++; } while (y > 0);
    let ticks = 0, peak = 0;
    while (f.state === 'jump' && ticks < 200) { run(w, [0]); peak = Math.max(peak, f.y); ticks++; }
    expect(ticks).toBe(expected);
    expect(peak).toBeGreaterThan(0);
    expect(f.y).toBe(0);
    expect(f.state).toBe('idle');
  });

  it('jump keeps walk vx and ignores airborne steering', () => {
    const { w, f, s } = setup();
    run(w, [R]);
    const x0 = f.x;
    run(w, [R | Button.Jump, L]);
    expect(f.vx).toBe(s.walkX);
    expect(f.x).toBe(x0 + s.walkX);
  });

  it('dash jump keeps run vx', () => {
    const { w, f, s } = setup();
    run(w, [R, 0, R, 0, Button.Jump, 0]);
    expect(f.state).toBe('jump');
    expect(f.vx).toBe(s.runX);
    const x0 = f.x;
    run(w, [0]);
    expect(f.x).toBe(x0 + s.runX);
  });

  it('defend blocks movement', () => {
    const { w, f } = setup();
    const x0 = f.x, z0 = f.z;
    run(w, [Button.Defend | R | U, Button.Defend | R | U]);
    expect(f.state).toBe('defend');
    expect(f.x).toBe(x0);
    expect(f.z).toBe(z0);
  });

  it('run ends at the stage wall', () => {
    const { w, f } = setup();
    f.x = 20;
    run(w, [L, 0, L]);
    expect(f.state).toBe('run');
    run(w, Array(20).fill(L));
    run(w, [0]);
    expect(f.x).toBe(0);
    expect(f.state).toBe('idle');
    expect(f.vx).toBe(0);
    f.x = w.stage.width - 20;
    run(w, [R, 0, R]);
    expect(f.state).toBe('run');
    run(w, Array(20).fill(R));
    run(w, [0]);
    expect(f.x).toBe(w.stage.width);
    expect(f.state).toBe('idle');
  });

  it('cannot walk past stage edge x', () => {
    const { w, f } = setup();
    f.x = 2;
    run(w, Array(10).fill(L));
    expect(f.x).toBe(0);
    f.x = w.stage.width - 2;
    run(w, Array(10).fill(R));
    expect(f.x).toBe(w.stage.width);
  });

  it('cannot walk past depth z', () => {
    const { w, f } = setup();
    run(w, Array(200).fill(U));
    expect(f.z).toBe(0);
    run(w, Array(200).fill(D));
    expect(f.z).toBe(w.stage.depth);
  });

  it('mp regenerates and caps at 300', () => {
    const { w, f } = setup();
    f.mp = 100;
    run(w, [0, 0, 0, 0]);
    expect(f.mp).toBe(100 + 4 * MP_REGEN_PER_TICK);
    f.mp = MP_MAX - 0.25;
    run(w, [0]);
    expect(f.mp).toBe(300);
  });

  it('createWorld spawns crates as items', () => {
    const st = testStage();
    st.crates = [{ x: 500, z: 100 }];
    const w = createWorld(st, 1);
    expect(w.items).toHaveLength(1);
    expect(w.items[0]).toMatchObject({ kind: 'crate', x: 500, z: 100, heldBy: null, thrownBy: null });
  });

  it('same seed and inputs give identical world after 300 ticks', () => {
    const script = (t: number): Record<number, number> => ({
      0: [R, R, 0, R, Button.Jump, L, U, D | R][(t * 7) % 8]!,
      1: [L, 0, L, Button.Defend, U, D, Button.Jump | L, R][(t * 5) % 8]!,
    });
    const make = () => {
      const w = createWorld(testStage(), 42);
      addFighter(w, testChar(), 0, 0);
      addFighter(w, testChar(), 1, 1);
      for (let t = 0; t < 300; t++) step(w, script(t));
      return w;
    };
    const a = make(), b = make();
    const snap = (w: typeof a) => w.fighters.map(({ input, ...rest }) => rest);
    expect(snap(a)).toEqual(snap(b));
    expect(a.tick).toBe(300);
  });
});
