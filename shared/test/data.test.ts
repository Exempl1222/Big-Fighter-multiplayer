import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateRig } from '../src/schema';
import { solveRig } from '../src/rig';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));

describe('data files', () => {
  it('humanoid rig passes validateRig', () => {
    const r = validateRig(load('../../data/rigs/humanoid.json'));
    expect(r.ok ? [] : r.errors).toEqual([]);
  });
  it('humanoid idle stands about 90px tall', () => {
    const r = validateRig(load('../../data/rigs/humanoid.json'));
    if (!r.ok) throw new Error('invalid');
    const head = solveRig(r.value, r.value.poses.idle, 1, 1).find(p => p.name === 'head')!;
    expect(head.y + 9).toBeGreaterThan(84);
    expect(head.y + 9).toBeLessThan(96);
  });
});
