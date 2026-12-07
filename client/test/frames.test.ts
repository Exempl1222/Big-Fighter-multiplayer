import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { FRAME_SETS, frameErrors } from '../src/render/frames';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigPoses = Object.keys(load('../../data/rigs/humanoid.json').poses);

describe('sprite frames', () => {
  it('Kael has a frame set', () => expect(FRAME_SETS.has('kael')).toBe(true));
  for (const [id, set] of FRAME_SETS) {
    const used = new Set<string>();
    for (const m of Object.values(load(`../../data/characters/${id}.json`).moves as Record<string, { frames: { pose: string }[] }>)) for (const f of m.frames) used.add(f.pose);
    it(`${id}: every frame resolves and every pose the moves use has art (todo poses borrow a frame)`, () => {
      expect(frameErrors(set, rigPoses, [...used])).toEqual([]);
    });
    it(`${id}: todo poses are real poses with a frame`, () => {
      for (const p of set.todo) expect(set.poses[p], p).toBeDefined();
    });
  }
});
