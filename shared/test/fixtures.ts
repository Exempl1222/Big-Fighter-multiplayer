import { REQUIRED_MOVES, type CharacterDef, type StageDef } from '../src/schema';

export function testStage(): StageDef {
  return {
    id: 'test', name: 'Test', width: 1600, depth: 220, horizonY: 300,
    colors: { sky: 0x000000, ground: 0x333333 },
    spawns: [{ x: 400, z: 110 }, { x: 1200, z: 110 }],
    crates: [],
  };
}

export function testChar(overrides: Partial<Omit<CharacterDef, 'stats'>> & { stats?: Partial<CharacterDef['stats']> } = {}): CharacterDef {
  const moves: CharacterDef['moves'] = {};
  for (const m of REQUIRED_MOVES) moves[m] = { frames: [{ ticks: 1, pose: 'idle' }] };
  const base: CharacterDef = {
    id: 'test', name: 'Test', rig: 'humanoid', rigScale: 1,
    theme: { element: 'none', tint: 0xffffff, accent: 0xffffff },
    stats: { hp: 500, walkX: 4, walkZ: 2.5, runX: 9, jumpVy: 13, weight: 1, hurtbox: { w: 36, h: 88 } },
    moves,
    commands: {},
  };
  const { stats, ...rest } = overrides;
  return { ...base, ...rest, stats: { ...base.stats, ...stats, hurtbox: { ...base.stats.hurtbox, ...stats?.hurtbox } } };
}
