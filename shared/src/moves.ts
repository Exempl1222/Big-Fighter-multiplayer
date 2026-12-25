import type { CharacterDef, Hitbox, MoveDef } from './schema';
import type { Fighter, ItemKind } from './world';

/**
 * Generic moves every character gets from items, looked up after the character's own moves. Ids use the `item:` prefix,
 * which no character file uses. Weapon kits are generic on purpose: reach over damage, so a picked-up sword is a tool
 * and never outclasses a character's own kit. Reach (x + w) is a step up from bare hands (BASIC_HITBOXES, 55 to 65 px):
 * boomerang ~65, sword ~70 to 90, spear ~90 to 100.
 */
const hb = (x: number, y: number, w: number, h: number, damage: number, kb: [number, number], hitstun: number, fall: number): Hitbox =>
  ({ x, y, w, h, damage, knockback: kb, hitstun, fall });

export const ITEM_MOVES: Readonly<Record<string, MoveDef>> = {
  // throws a hand-held weapon flat across the field (items.ts releases it on the last frame)
  'item:toss': { frames: [{ ticks: 4, pose: 'punchWind' }, { ticks: 6, pose: 'punchHit' }] },
  // the same throw out of a run: the run carries on into the wind-up and slows through the release (no dead stop)
  'item:runToss': { frames: [{ ticks: 4, pose: 'punchWind', vx: 7 }, { ticks: 6, pose: 'punchHit', vx: 3 }] },
  'item:drink': { frames: [{ ticks: 4, pose: 'crouch' }, { ticks: 12, pose: 'handsToHead' }, { ticks: 4, pose: 'idle' }] },
  'item:read': { frames: [{ ticks: 4, pose: 'crouch' }, { ticks: 14, pose: 'spreadArms' }, { ticks: 4, pose: 'idle' }] },

  'item:sword1': { frames: [{ ticks: 3, pose: 'punchWind' }, { ticks: 3, pose: 'lunge', hitbox: hb(10, 40, 62, 20, 28, [2, 0], 10, 20) }, { ticks: 5, pose: 'idle' }], chain: 'item:sword2' },
  'item:sword2': { frames: [{ ticks: 3, pose: 'punchWind' }, { ticks: 3, pose: 'slashWide', hitbox: hb(0, 15, 78, 55, 32, [3, 0], 12, 25) }, { ticks: 6, pose: 'idle' }], chain: 'item:sword3' },
  'item:sword3': { frames: [{ ticks: 4, pose: 'punchWind' }, { ticks: 4, pose: 'slashWide', hitbox: hb(0, 10, 88, 60, 46, [8, 5], 14, 60) }, { ticks: 9, pose: 'idle' }] },
  'item:swordJump': { frames: [{ ticks: 2, pose: 'punchWind' }, { ticks: 6, pose: 'slashWide', hitbox: hb(0, -10, 78, 70, 38, [4, 4], 12, 60) }, { ticks: 4, pose: 'jump' }] },

  'item:spear1': { frames: [{ ticks: 4, pose: 'punchWind' }, { ticks: 3, pose: 'lunge', hitbox: hb(20, 40, 70, 16, 24, [3, 0], 10, 20) }, { ticks: 6, pose: 'idle' }], chain: 'item:spear2' },
  'item:spear2': { frames: [{ ticks: 4, pose: 'punchWind' }, { ticks: 4, pose: 'lunge', hitbox: hb(20, 35, 78, 20, 40, [8, 3], 14, 60) }, { ticks: 9, pose: 'idle' }] },
  'item:spearJump': { frames: [{ ticks: 3, pose: 'punchWind' }, { ticks: 6, pose: 'dive', hitbox: hb(10, -15, 70, 40, 34, [4, 5], 12, 60) }, { ticks: 4, pose: 'jump' }] },

  'item:boomerang1': { frames: [{ ticks: 3, pose: 'punchWind' }, { ticks: 3, pose: 'punchHit', hitbox: hb(10, 40, 52, 24, 26, [3, 0], 11, 25) }, { ticks: 6, pose: 'idle' }] },
  'item:boomerangJump': { frames: [{ ticks: 2, pose: 'punchWind' }, { ticks: 6, pose: 'slashWide', hitbox: hb(0, -5, 66, 60, 30, [4, 4], 12, 60) }, { ticks: 4, pose: 'jump' }] },
};

/** A character's own move, else a generic item move. */
export function moveOf(f: Fighter, id: string): MoveDef | undefined {
  return f.def.moves[id] ?? ITEM_MOVES[id];
}

/** The generic weapon move replacing a basic attack, or null for a kind that is not a weapon. */
export function weaponMove(kind: ItemKind, base: 'attack1' | 'jumpAttack'): string | null {
  if (kind !== 'sword' && kind !== 'spear' && kind !== 'boomerang') return null;
  return `item:${kind}${base === 'attack1' ? '1' : 'Jump'}`;
}

/** Basic attacks every fighter shares: same box for everyone, whatever its data says (only damage and the rest differ). */
export const BASIC_HITBOXES: Readonly<Record<string, Readonly<Pick<Hitbox, 'x' | 'y' | 'w' | 'h'>>>> = {
  attack1: { x: 10, y: 40, w: 45, h: 25 },
  attack2: { x: 10, y: 20, w: 50, h: 35 },
  attack3: { x: 5, y: 20, w: 60, h: 50 },
  runAttack: { x: 10, y: 15, w: 55, h: 45 },
  jumpAttack: { x: 0, y: -5, w: 60, h: 55 },
};

/** Extra px of basic-attack reach a signature weapon gives (a picked-up weapon replaces the basics with item:* moves). */
export const SIGNATURE_REACH: Readonly<Record<NonNullable<CharacterDef['weapon']>['kind'], number>> = {
  wrench: 5, blade: 12, staff: 15, bow: 0, spear: 0, // a spear has boxes of its own, below
};

/** A two-handed spear (the Lancer): longer and thinner than the shared boxes, along the shaft as drawn. */
export const SPEAR_HITBOXES: typeof BASIC_HITBOXES = {
  attack1: { x: 15, y: 38, w: 75, h: 16 },
  attack2: { x: 15, y: 8, w: 70, h: 22 },
  attack3: { x: 20, y: 22, w: 70, h: 32 },
  runAttack: { x: 15, y: 34, w: 75, h: 18 },
  jumpAttack: { x: 10, y: -4, w: 72, h: 40 },
};

/**
 * `def` with every basic-attack hitbox set to the shared BASIC_HITBOXES box (plus its signature weapon's reach), so no
 * fighter out-ranges another with bare hands; a spear has boxes of its own (SPEAR_HITBOXES). Damage, knockback, hitstun, status and the rest stay per character, as do
 * hitbox-less basics (bow shots). Applied by validateCharacter, so every loaded character (and NPC) gets it.
 */
export function standardizeBasics(def: CharacterDef): CharacterDef {
  const bonus = def.weapon ? SIGNATURE_REACH[def.weapon.kind] : 0;
  const boxes = def.weapon?.kind === 'spear' ? SPEAR_HITBOXES : BASIC_HITBOXES;
  const moves = { ...def.moves };
  for (const [id, box] of Object.entries(boxes)) {
    const m = moves[id];
    if (!m || !m.frames.some((f) => f.hitbox)) continue;
    moves[id] = { ...m, frames: m.frames.map((f) => (f.hitbox ? { ...f, hitbox: { ...f.hitbox, ...box, w: box.w + bonus } } : f)) };
  }
  return { ...def, moves };
}
