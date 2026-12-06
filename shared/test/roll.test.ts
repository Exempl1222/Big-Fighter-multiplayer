import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { validateRig } from '../src';

/** Every fighter that can lie down (roster, campaign NPCs, bosses) gets up with the five-pose tumble, not a crouch slide. */
const dir = (rel: string) => new URL(rel, import.meta.url);
const files = ['characters', 'npcs', 'bosses'].flatMap((d) => readdirSync(dir(`../../data/${d}/`)).filter((f) => f.endsWith('.json')).map((f) => `${d}/${f}`));
const FORWARD = ['rollA', 'rollB', 'rollC', 'rollD', 'rollE'];
const rig = validateRig(JSON.parse(readFileSync(dir('../../data/rigs/humanoid.json'), 'utf8')));

describe('get-up roll tumble', () => {
  it('found the roster (10), the NPCs (5) and the bosses (2)', () => expect(files.length).toBe(17));
  for (const f of files) {
    it(`${f}: getUpRoll tumbles forward, getUpRollBack plays it in reverse, same 90 px and 14 ticks`, () => {
      const d = JSON.parse(readFileSync(dir(`../../data/${f}`), 'utf8'));
      const fwd = d.moves.getUpRoll.frames, back = d.moves.getUpRollBack.frames;
      expect(fwd.slice(0, 5).map((x: { pose: string }) => x.pose)).toEqual(FORWARD);
      expect(back.slice(0, 5).map((x: { pose: string }) => x.pose)).toEqual([...FORWARD].reverse());
      expect(fwd.slice(0, 5).every((x: { vx: number; ticks: number }) => x.vx === 9 && x.ticks === 2)).toBe(true);
      expect(back.slice(0, 5).every((x: { vx: number; ticks: number }) => x.vx === -9 && x.ticks === 2)).toBe(true);
      expect(fwd.reduce((n: number, x: { ticks: number }) => n + x.ticks, 0)).toBe(14);
      expect(back.reduce((n: number, x: { ticks: number }) => n + x.ticks, 0)).toBe(14);
    });
  }
  it('the roll poses exist in the rig and turn the torso a full circle', () => {
    expect(rig.ok).toBe(true);
    if (!rig.ok) return;
    const t = FORWARD.map((n) => rig.value.poses[n]!.torso!);
    expect(t).toEqual([-50, -122, -194, -266, -338]);
  });
});
