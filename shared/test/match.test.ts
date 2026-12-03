import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  Button, CHECKSUM_EVERY, SNAPSHOT_EVERY, REDUNDANT_INPUTS, ServerMatch, addFighter, checksumWorld, createRng, createWorld,
  makeRoomCode, snapshotWorld, step, validateCharacter, validateRig, validateStage,
  type CharacterDef, type CharacterRegistry, type MatchStart, type TickInputs,
} from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rigR.value);
  if (!r.ok) throw new Error(`${name}: ${r.errors.join('\n')}`);
  return r.value;
};
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');
const stage = stageR.value;
const kael = char('kael'), brakka = char('brakka');
const registry: CharacterRegistry = { [kael.id]: kael, [brakka.id]: brakka };
const start = (n = 2, seed = 7): MatchStart => ({
  seed, stageId: stage.id, startTick: 0,
  seats: Array.from({ length: n }, (_, i) => ({ seat: i, defId: i % 2 ? brakka.id : kael.id, team: i })),
});
const mk = (n = 2) => new ServerMatch(start(n), stage, registry);

describe('ServerMatch', () => {
  it('step uses received input for that tick', () => {
    const m = mk();
    m.receive(0, { fromTick: 1, frames: [Button.Right] });
    m.receive(1, { fromTick: 1, frames: [Button.Left] });
    const r = m.step();
    expect(r.inputs).toEqual({ tick: 1, inputs: [Button.Right, Button.Left], lateSeats: [] });
    expect(m.world.tick).toBe(1);
  });

  it("missing input repeats the seat's last input and lists the seat in lateSeats", () => {
    const m = mk();
    m.receive(0, { fromTick: 1, frames: [Button.Right, Button.Right | Button.Up] });
    m.receive(1, { fromTick: 1, frames: [Button.Left] });
    m.step();
    const r = m.step();
    expect(r.inputs.inputs).toEqual([Button.Right | Button.Up, Button.Left]);
    expect(r.inputs.lateSeats).toEqual([1]);
  });

  it('input for an already simulated tick is ignored', () => {
    const m = mk();
    m.step(); m.step();
    m.receive(0, { fromTick: 1, frames: [Button.Attack, Button.Attack, Button.Jump] });
    const r = m.step(); // tick 3 takes Jump only
    expect(r.inputs.inputs[0]).toBe(Button.Jump);
    expect(r.inputs.lateSeats).toEqual([1]);
  });

  it('redundant frames fill a gap from a lost message', () => {
    const m = mk();
    m.receive(0, { fromTick: 1, frames: [1, 2] });
    m.step(); m.step();
    // message for ticks 3,4 lost; the next carries 3..5
    m.receive(0, { fromTick: 3, frames: [4, 8, 16] });
    expect(m.step().inputs.inputs[0]).toBe(4);
    expect(m.step().inputs.inputs[0]).toBe(8);
    const r = m.step();
    expect(r.inputs.inputs[0]).toBe(16);
    expect(r.inputs.lateSeats).toEqual([1]);
    expect(REDUNDANT_INPUTS).toBe(8);
  });

  it('masks frames to 0..127 and ignores out-of-range seats', () => {
    const m = mk();
    m.receive(0, { fromTick: 1, frames: [255 + 1 + Button.Jump] });
    m.receive(5, { fromTick: 1, frames: [1] });
    m.receive(-1, { fromTick: 1, frames: [1] });
    expect(m.step().inputs.inputs[0]).toBe(Button.Jump);
  });

  it('checksum every 10 ticks, snapshot every 30', () => {
    const m = mk();
    for (let t = 1; t <= 60; t++) {
      const r = m.step();
      expect(r.checksum !== undefined).toBe(t % CHECKSUM_EVERY === 0);
      expect(r.snapshot !== undefined).toBe(t % SNAPSHOT_EVERY === 0);
      if (r.checksum) expect(r.checksum).toEqual({ tick: t, sum: checksumWorld(m.world) });
      if (r.snapshot) expect(r.snapshot.tick).toBe(t);
    }
  });

  it('a silent seat repeats its last input for 30 late ticks, then goes neutral (still late), and resumes on a real input', () => {
    const m = mk();
    m.receive(0, { fromTick: 1, frames: [Button.Right] });
    m.receive(1, { fromTick: 1, frames: Array(1).fill(Button.Left) });
    m.step(); // tick 1: both real
    for (let t = 2; t <= 31; t++) { // seat 1 late for ticks 2..31 = 30 late ticks, all repeating
      const r = m.step();
      expect(r.inputs.inputs[1]).toBe(Button.Left);
      expect(r.inputs.lateSeats).toContain(1);
    }
    for (let t = 32; t <= 60; t++) { // the 31st consecutive late tick onwards: neutral, still listed late
      const r = m.step();
      expect(r.inputs.inputs[1]).toBe(0);
      expect(r.inputs.lateSeats).toContain(1);
    }
    m.receive(1, { fromTick: 61, frames: [Button.Jump] });
    const r = m.step();
    expect(r.inputs.inputs[1]).toBe(Button.Jump);
    expect(r.inputs.lateSeats).toEqual([0]);
    expect(m.step().inputs.inputs[1]).toBe(Button.Jump); // late again: repeats again (counter restarted)
  });

  it('a seat silent for 60 ticks resumes without error', () => {
    const m = mk();
    m.receive(0, { fromTick: 1, frames: [Button.Right] });
    for (let t = 1; t <= 60; t++) m.step();
    m.receive(0, { fromTick: 61, frames: [Button.Left] });
    const r = m.step();
    expect(r.inputs.inputs[0]).toBe(Button.Left);
    expect(r.inputs.lateSeats).toEqual([1]);
  });

  it('snapshot() is the current world state', () => {
    const m = mk();
    for (let i = 0; i < 5; i++) m.step();
    const s = m.snapshot();
    expect(s.tick).toBe(5);
    expect(s.snap).toEqual(snapshotWorld(m.world));
  });

  it('TickInputs JSON for 8 seats <= 120 bytes', () => {
    const t: TickInputs = { tick: 99999, inputs: Array(8).fill(127), lateSeats: [0, 1, 2, 3, 4, 5, 6, 7] };
    expect(JSON.stringify(t).length).toBeLessThanOrEqual(120);
  });

  it('ServerMatch world equals a plain step() loop fed the same inputs', () => {
    const m = mk();
    const w = createWorld(stage, 7);
    addFighter(w, kael, 0, 0); addFighter(w, brakka, 1, 1);
    const rng = createRng(99);
    for (let t = 1; t <= 120; t++) {
      const a = Math.floor(rng.next() * 128), b = Math.floor(rng.next() * 128);
      m.receive(0, { fromTick: t, frames: [a] }); m.receive(1, { fromTick: t, frames: [b] });
      m.step(); step(w, { 0: a, 1: b });
    }
    expect(checksumWorld(m.world)).toBe(checksumWorld(w));
    expect(snapshotWorld(m.world)).toEqual(snapshotWorld(w));
  });

  it('wraps spawn index when there are more seats than spawns', () => {
    expect(() => mk(8)).not.toThrow();
  });
});

describe('makeRoomCode', () => {
  it('is 4 letters with no I or O and is seed-deterministic', () => {
    for (let s = 0; s < 200; s++) {
      const c = makeRoomCode(createRng(s));
      expect(c).toMatch(/^[A-HJ-NP-Z]{4}$/);
      expect(makeRoomCode(createRng(s))).toBe(c);
    }
    expect(new Set(Array.from({ length: 50 }, (_, s) => makeRoomCode(createRng(s)))).size).toBeGreaterThan(40);
  });
});
