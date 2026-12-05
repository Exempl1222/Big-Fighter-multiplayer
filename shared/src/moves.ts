import type { Hitbox, MoveDef } from './schema';
import type { Fighter, ItemKind } from './world';

/**
 * Generic moves every character gets from items, looked up after the character's own moves. Ids use the `item:` prefix,
 * which no character file uses. Weapon kits are generic on purpose: reach over damage, so a picked-up sword is a tool
 * and never outclasses a character's own kit.
 */
const hb = (x: number, y: number, w: number, h: number, damage: number, kb: [number, number], hitstun: number, fall: number): Hitbox =>
  ({ x, y, w, h, damage, knockback: kb, hitstun, fall });

export const ITEM_MOVES: Readonly<Record<string, MoveDef>> = {
  // throws a hand-held weapon flat across the field (items.ts releases it on the last frame)
  'item:toss': { frames: [{ ticks: 4, pose: 'punchWind' }, { ticks: 6, pose: 'punchHit' }] },
  'item:drink': { frames: [{ ticks: 4, pose: 'crouch' }, { ticks: 12, pose: 'handsToHead' }, { ticks: 4, pose: 'idle' }] },
  'item:read': { frames: [{ ticks: 4, pose: 'crouch' }, { ticks: 14, pose: 'spreadArms' }, { ticks: 4, pose: 'idle' }] },

  'item:sword1': { frames: [{ ticks: 3, pose: 'punchWind' }, { ticks: 3, pose: 'lunge', hitbox: hb(10, 40, 62, 20, 28, [2, 0], 10, 20) }, { ticks: 5, pose: 'idle' }], chain: 'item:sword2' },
  'item:sword2': { frames: [{ ticks: 3, pose: 'punchWind' }, { ticks: 3, pose: 'slashWide', hitbox: hb(0, 15, 78, 55, 32, [3, 0], 12, 25) }, { ticks: 6, pose: 'idle' }], chain: 'item:sword3' },
  'item:sword3': { frames: [{ ticks: 4, pose: 'punchWind' }, { ticks: 4, pose: 'slashWide', hitbox: hb(0, 10, 88, 60, 46, [8, 5], 14, 60) }, { ticks: 9, pose: 'idle' }] },
  'item:swordRun': { frames: [{ ticks: 2, pose: 'dash', vx: 6 }, { ticks: 5, pose: 'lunge', vx: 8, hitbox: hb(10, 30, 82, 30, 48, [7, 4], 14, 60) }, { ticks: 8, pose: 'idle' }] },
  'item:swordJump': { frames: [{ ticks: 2, pose: 'punchWind' }, { ticks: 6, pose: 'slashWide', hitbox: hb(0, -10, 78, 70, 38, [4, 4], 12, 60) }, { ticks: 4, pose: 'jump' }] },

  'item:spear1': { frames: [{ ticks: 4, pose: 'punchWind' }, { ticks: 3, pose: 'lunge', hitbox: hb(20, 40, 92, 16, 24, [3, 0], 10, 20) }, { ticks: 6, pose: 'idle' }], chain: 'item:spear2' },
  'item:spear2': { frames: [{ ticks: 4, pose: 'punchWind' }, { ticks: 4, pose: 'lunge', hitbox: hb(20, 35, 104, 20, 40, [8, 3], 14, 60) }, { ticks: 9, pose: 'idle' }] },
  'item:spearRun': { frames: [{ ticks: 3, pose: 'dash', vx: 6 }, { ticks: 5, pose: 'lunge', vx: 7, hitbox: hb(20, 30, 104, 26, 46, [8, 4], 14, 60) }, { ticks: 9, pose: 'idle' }] },
  'item:spearJump': { frames: [{ ticks: 3, pose: 'punchWind' }, { ticks: 6, pose: 'dive', hitbox: hb(10, -15, 80, 40, 34, [4, 5], 12, 60) }, { ticks: 4, pose: 'jump' }] },

  'item:boomerang1': { frames: [{ ticks: 3, pose: 'punchWind' }, { ticks: 3, pose: 'punchHit', hitbox: hb(10, 40, 52, 24, 26, [3, 0], 11, 25) }, { ticks: 6, pose: 'idle' }] },
  'item:boomerangRun': { frames: [{ ticks: 2, pose: 'dash', vx: 6 }, { ticks: 5, pose: 'slashWide', vx: 7, hitbox: hb(0, 20, 70, 50, 40, [7, 4], 14, 60) }, { ticks: 8, pose: 'idle' }] },
  'item:boomerangJump': { frames: [{ ticks: 2, pose: 'punchWind' }, { ticks: 6, pose: 'slashWide', hitbox: hb(0, -5, 66, 60, 30, [4, 4], 12, 60) }, { ticks: 4, pose: 'jump' }] },
};

/** A character's own move, else a generic item move. */
export function moveOf(f: Fighter, id: string): MoveDef | undefined {
  return f.def.moves[id] ?? ITEM_MOVES[id];
}

/** The generic weapon move replacing a basic attack, or null for a kind that is not a weapon. */
export function weaponMove(kind: ItemKind, base: 'attack1' | 'runAttack' | 'jumpAttack'): string | null {
  if (kind !== 'sword' && kind !== 'spear' && kind !== 'boomerang') return null;
  return `item:${kind}${base === 'attack1' ? '1' : base === 'runAttack' ? 'Run' : 'Jump'}`;
}
