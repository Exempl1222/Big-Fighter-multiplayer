// Element "bending styles": how each element's hits, specials, casts and projectile trails look (docs/CHARACTERS.md).
// Pure data + helpers (no Phaser), so it is testable; render/elementDraw.ts draws the shapes.
import type { CharacterDef, Fighter, Hitbox } from '@bf/shared';
import type { ParticleStyle } from '../fx';

/** The shape drawn over an active hitbox: each element's motion language. */
export type SwooshShape = 'spiral' | 'spikes' | 'flames' | 'wave' | 'glyph' | 'claws' | 'crescent' | 'rings' | 'gear' | 'blocks';

export interface ElementFx {
  /** particles thrown on a hit (replace the generic spark) */ impact: ParticleStyle;
  /** shape drawn over special (and faintly basic) hitboxes */ shape: SwooshShape;
  /** puffed at the caster when a special starts */ cast: ParticleStyle;
  /** shed by projectiles in flight */ trail: ParticleStyle;
  /** main and highlight colour */ colors: readonly [number, number];
}

export const ELEMENT_FX: Readonly<Record<string, ElementFx>> = {
  wind: { impact: 'wisp', shape: 'spiral', cast: 'wisp', trail: 'wisp', colors: [0xbff5ea, 0xffffff] },
  earth: { impact: 'rock', shape: 'spikes', cast: 'rock', trail: 'puff', colors: [0x9a7a4a, 0xd9c08c] },
  fire: { impact: 'ember', shape: 'flames', cast: 'ember', trail: 'ember', colors: [0xff7a1a, 0xffd27a] },
  water: { impact: 'drop', shape: 'wave', cast: 'drop', trail: 'drop', colors: [0x3f9bff, 0xdff4ff] },
  arcane: { impact: 'rune', shape: 'glyph', cast: 'rune', trail: 'rune', colors: [0xb48cff, 0xeee6ff] },
  shadow: { impact: 'smoke', shape: 'claws', cast: 'smoke', trail: 'smoke', colors: [0x2a2240, 0xb69bff] },
  steel: { impact: 'spark', shape: 'crescent', cast: 'spark', trail: 'spark', colors: [0xc9d2da, 0xffffff] },
  forest: { impact: 'leaf', shape: 'rings', cast: 'note', trail: 'leaf', colors: [0x7fd05a, 0xe8f7c0] },
  clockwork: { impact: 'spark', shape: 'gear', cast: 'steam', trail: 'steam', colors: [0xffc94a, 0xfff1b8] },
  glitch: { impact: 'pixel', shape: 'blocks', cast: 'pixel', trail: 'pixel', colors: [0xff3fd0, 0x6ff0e6] },
};

/** Unknown elements (and crates) keep the classic spark look. */
export const DEFAULT_FX: ElementFx = { impact: 'spark', shape: 'crescent', cast: 'spark', trail: 'spark', colors: [0xffffff, 0xffffff] };

export const elementFx = (element: string): ElementFx => ELEMENT_FX[element] ?? DEFAULT_FX;

export const BASIC_MOVES: ReadonlySet<string> = new Set(['attack1', 'attack2', 'attack3', 'runAttack', 'jumpAttack']);

const specialCache = new WeakMap<CharacterDef, ReadonlySet<string>>();

/** Every move a command can lead to: the command targets plus their next/chain, grab throws and counter strikes. */
export function specialMoves(def: CharacterDef): ReadonlySet<string> {
  const hit = specialCache.get(def);
  if (hit) return hit;
  const out = new Set<string>();
  const visit = (id: string | undefined): void => {
    if (!id || out.has(id) || BASIC_MOVES.has(id)) return;
    const m = def.moves[id];
    if (!m) return;
    out.add(id);
    visit(m.next); visit(m.chain);
    for (const f of m.frames) { visit(f.grab?.move); visit(f.counter?.move); }
  };
  for (const id of Object.values(def.commands)) visit(id);
  specialCache.set(def, out);
  return out;
}

/** An active hitbox to dress up, in world space (x left/right edge, y bottom/top height, z depth). */
export interface Swoosh {
  shape: SwooshShape; colors: readonly [number, number];
  /** 1 for specials, faint for basics (weapon arcs a little stronger) */ alpha: number;
  special: boolean;
  x0: number; x1: number; y0: number; y1: number; z: number;
  /** caster feet x and facing */ fx: number; facing: 1 | -1;
  /** 0..1 through the hitbox frame */ progress: number;
}

/** Basics: weapon fighters show their swing arc clearly (sword arcs), others only a hint of their element. */
const basicAlpha = (def: CharacterDef): number => (def.weapon ? 0.55 : 0.3);

/** The swoosh for `f` this frame, or null when it has no active hitbox. */
export function swooshFor(f: Fighter): Swoosh | null {
  if (f.state !== 'move' || f.moveId === null) return null;
  const frame = f.def.moves[f.moveId]?.frames[f.frameIndex];
  const hb: Hitbox | undefined = frame?.hitbox;
  if (!frame || !hb) return null;
  const special = specialMoves(f.def).has(f.moveId);
  if (!special && !BASIC_MOVES.has(f.moveId)) return null;
  const fx = elementFx(f.def.theme.element);
  const x0 = f.facing === 1 ? f.x + hb.x : f.x - hb.x - hb.w;
  return {
    shape: fx.shape, colors: fx.colors, alpha: special ? 1 : basicAlpha(f.def), special,
    x0, x1: x0 + hb.w, y0: f.y + hb.y, y1: f.y + hb.y + hb.h, z: f.z,
    fx: f.x, facing: f.facing, progress: Math.min(1, (f.frameTick + 1) / frame.ticks),
  };
}

/** True on the first frame a fighter is in a special it was not in last time (`prev` = last seen moveId). */
export const startsSpecial = (f: Fighter, prev: string | null | undefined): boolean =>
  f.state === 'move' && f.moveId !== null && f.moveId !== prev && specialMoves(f.def).has(f.moveId);
