import { describe, it, expect } from 'vitest';
import { validateRig, validateCharacter, validateStage, REQUIRED_MOVES } from '../src/schema';
import type { RigDef } from '../src/schema';

const rigJson = () => ({
  id: 'r',
  parts: [
    { name: 'torso', parent: null, offset: [0, 0], pivot: [0, 0], length: 10, width: 5, shape: 'rect', layer: 0 },
    { name: 'head', parent: 'torso', offset: [0, 10], pivot: [0, 0], length: 4, width: 4, shape: 'circle', layer: 1 },
  ],
  poses: { stand: { torso: 0, head: 5 } },
});

const rig = (): RigDef => {
  const r = validateRig(rigJson());
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.value;
};

const charJson = () => {
  const moves: Record<string, unknown> = {};
  for (const m of REQUIRED_MOVES) moves[m] = { frames: [{ ticks: 1, pose: 'stand' }] };
  return {
    id: 'c', name: 'C', rig: 'r', rigScale: 1,
    theme: { element: 'fire', tint: 0xff0000, accent: 0x00ff00 },
    stats: { hp: 100, walkX: 1, walkZ: 1, runX: 2, jumpVy: 5, weight: 1, hurtbox: { w: 10, h: 20 } },
    moves, commands: {},
  } as any;
};

const stageJson = () => ({
  id: 's', name: 'S', width: 800, depth: 100, horizonY: 50,
  colors: { sky: 1, ground: 2 },
  spawns: [{ x: 1, z: 1 }, { x: 2, z: 2 }],
  crates: [],
});

describe('schema', () => {
  it('validateRig accepts the reserved rootY pose key', () => {
    const j = rigJson();
    (j.poses.stand as Record<string, number>).rootY = -5;
    expect(validateRig(j).ok).toBe(true);
  });
  it('accepts a minimal valid rig', () => {
    expect(validateRig(rigJson()).ok).toBe(true);
  });

  it('rejects a part whose parent is unknown', () => {
    const j = rigJson();
    j.parts[1].parent = 'ghost';
    const r = validateRig(j);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('parts[1].parent: unknown parent "ghost"');
  });

  it('accepts a valid character', () => {
    const r = validateCharacter(charJson(), rig());
    expect(r.ok).toBe(true);
  });

  it('rejects a move frame with an unknown pose', () => {
    const j = charJson();
    j.moves.attack1.frames = [
      { ticks: 1, pose: 'stand' }, { ticks: 1, pose: 'stand' }, { ticks: 1, pose: 'jab' },
    ];
    const r = validateCharacter(j, rig());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('moves.attack1.frames[2].pose: unknown pose "jab"');
  });

  it('rejects a character missing a required move', () => {
    const j = charJson();
    delete j.moves.throw;
    const r = validateCharacter(j, rig());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('missing move "throw"');
  });

  it('rejects a command pointing at an unknown move', () => {
    const j = charJson();
    j.commands['D>A'] = 'fireball';
    const r = validateCharacter(j, rig());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('commands.D>A: unknown move "fireball"');
  });

  it('rejects ticks of 0', () => {
    const j = charJson();
    j.moves.idle.frames[0].ticks = 0;
    const r = validateCharacter(j, rig());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('moves.idle.frames[0].ticks');
  });

  it('rejects a stage with one spawn', () => {
    const j = stageJson();
    j.spawns = [{ x: 1, z: 1 }];
    const r = validateStage(j);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('spawns');
    expect(validateStage(stageJson()).ok).toBe(true);
  });
});
