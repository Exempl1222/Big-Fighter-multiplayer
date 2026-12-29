// Element "bending styles": how each element's hits, specials, casts and projectile trails look (docs/CHARACTERS.md).
// Pure data + helpers (no Phaser), so it is testable; render/swooshArt.ts draws the shapes.
import { Z_HIT_RANGE, chargedHitbox, isLaunch, moveOf, type CharacterDef, type Fighter, type Hitbox } from '@bf/shared';
import { artId, framesFor, posedIn } from './frames';
import type { ParticleStyle } from '../fx';

/** The shape drawn over an active hitbox: each element's motion language. */
export type SwooshShape = 'spiral' | 'spikes' | 'flames' | 'wave' | 'glyph' | 'claws' | 'crescent' | 'rings' | 'gear' | 'blocks'
  /** a charged cut (hitbox chargeScale, Sable's Iaido): one straight flash across its full charged width */ | 'cut';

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
  fire: { impact: 'ember', shape: 'flames', cast: 'ember', trail: 'ember', colors: [0x2ecc71, 0xc8ffd4] },
  // Solstice's two halves (elementOf): orange fire and pale ice; Pyra keeps her green
  ember: { impact: 'ember', shape: 'flames', cast: 'ember', trail: 'ember', colors: [0xff7a22, 0xffd68a] },
  ice: { impact: 'frost', shape: 'spikes', cast: 'frost', trail: 'frost', colors: [0x8fdcff, 0xf2fbff] },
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

/** Music notes are Wren's; the Marksman shares her forest element but casts with leaves. */
export const castStyle = (style: ParticleStyle, fighter: string): ParticleStyle => (style === 'note' && fighter === 'npc-marksman' ? 'leaf' : style);

const COLD: ReadonlySet<string> = new Set(['slow', 'freeze']);
const coldCache = new WeakMap<CharacterDef, Map<string, boolean>>();

/** Does this move or projectile chill? Read from what it does: a hit or area that slows or freezes, or a move whose first projectile is ice. */
function isCold(def: CharacterDef, source: string): boolean {
  let m = coldCache.get(def);
  if (!m) coldCache.set(def, (m = new Map()));
  const known = m.get(source);
  if (known !== undefined) return known;
  const frames = def.moves[source]?.frames ?? [];
  const spawned = frames.find((f) => f.spawn)?.spawn?.projectile;
  const cold = def.projectiles?.[source]?.element === 'water' || (spawned !== undefined && def.projectiles?.[spawned]?.element === 'water')
    || frames.some((f) => COLD.has(f.hitbox?.status?.kind ?? '') || COLD.has(f.areaStatus?.status.kind ?? ''));
  m.set(source, cold);
  return cold;
}

/** The element an effect is drawn in: the given one, except for Solstice, whose moves and projectiles are each `ice` or `ember`. Looks only. */
export function elementOf(def: CharacterDef, source: string | null | undefined, element: string = def.theme.element): string {
  if (def.id.split('@')[0] !== 'solstice') return element;
  return source && isCold(def, source) ? 'ice' : 'ember';
}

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
  visit(def.runSpecial); // Brakka's Avalanche Rush: a special played from a run's Attack
  specialCache.set(def, out);
  return out;
}

const specialProjCache = new WeakMap<CharacterDef, ReadonlySet<string>>();

/** Projectile keys fired by special moves (plus the turret's bolt); basic-attack projectiles (Wren's arrows) are not. */
export function specialProjectiles(def: CharacterDef): ReadonlySet<string> {
  const hit = specialProjCache.get(def);
  if (hit) return hit;
  const out = new Set<string>();
  for (const id of specialMoves(def)) for (const f of def.moves[id]!.frames) if (f.spawn) out.add(f.spawn.projectile);
  if (def.turret) out.add(def.turret.projectile);
  specialProjCache.set(def, out);
  return out;
}

/** A hit landed by a special: its source (hit event `source`) is a special move or a special's projectile. */
export const isSpecialSource = (def: CharacterDef, source: string | undefined): boolean =>
  source !== undefined && (specialMoves(def).has(source) || specialProjectiles(def).has(source));

/** The way a weapon goes through a strike, so its trail and sparks follow the blade as drawn. World px, `x` forward of the feet. */
export interface Strike {
  kind: 'thrust' | 'swing';
  /** what the blade turns round (the shoulder), or for a stab the hand it starts from */ x: number; y: number;
  /** from there to the sword's point */ r: number;
  /** degrees the blade points up at the hit (minus = down): where a swing's trail ends */ tilt: number;
  /** cut upward: the trail hangs below the blade instead of above it */ up?: boolean;
  /** a level cut, seen from the side: the swing's height, as a share of a full one */ flat?: number;
}
type Cut = Partial<Strike>;
/** Sable's side cut and rising cut: the shoulder and the way the rapier points in `sableCrescent` and `sableRisingEdge`. */
const SIDE: Cut = { x: 14, y: 58, r: 57, tilt: -19 }, RISE: Cut = { x: 7, y: 64, tilt: 62, up: true };
const stab = (x: number, y: number, r: number): Cut => ({ kind: 'thrust', x, y, r });
/** Where each fighter's own sword is drawn at the hit, game px (rigScale 1), measured off the frames: fighter -> move. */
const CUTS: Readonly<Record<string, Readonly<Record<string, Cut>>>> = {
  'npc-lancer': { // from the front hand to the point; shorter on the down stabs, so the streak ends just past it (owner: they looked long)
    attack1: { ...stab(48, 46, 40), tilt: 4 }, attack2: { x: 9, y: 31, r: 72, tilt: -8, flat: 0.3 }, attack3: { ...stab(59, 48, 22), tilt: -30 },
    runAttack: { ...stab(47, 44, 39), tilt: 6 }, jumpAttack: { ...stab(47, 40, 32), tilt: -47 }, lanceThrust: { ...stab(63, 40, 48), tilt: 5 },
  },
  'npc-duelist': {
    attack1: stab(38, 61, 45), runAttack: stab(48, 65, 45), attack2: { x: 0, y: 66, r: 69, tilt: 40, up: true }, attack3: { x: 14, y: 61, r: 71, tilt: -16 },
    jumpAttack: { x: 6, y: 75, r: 69, tilt: -41 }, duelSlash: { x: 16, y: 59, r: 76, tilt: 14 },
  },
  sable: {
    attack1: stab(26, 61, 42), attack3: stab(26, 61, 42), runAttack: stab(26, 61, 42), lungeThrust: stab(26, 61, 42), ankleCut: stab(26, 25, 46),
    attack2: SIDE, crescentSlash: { ...SIDE, r: 96 }, riposteStrike: { ...SIDE, r: 72 }, jumpAttack: { x: 12, y: 54, r: 54, tilt: -40 },
    risingSlash: { ...RISE, r: 58 }, risingEdge: { ...RISE, r: 72 },
  },
};
/** Fire pushed out of the palms, along the cast, instead of bursting from the floor: from the hands as drawn at the hit to `r` past them, game px. */
export interface Jet { x: number; y: number; r: number }
const JETS: Readonly<Record<string, Jet>> = { kindle: { x: 34, y: 74, r: 96 } };
/** Reach of a picked-up weapon past the hand, game px. */
const ITEM_LENGTH: Readonly<Record<string, number>> = { sword: 48, spear: 50, boomerang: 22 };

/** A picked-up weapon, from the hand and the angle it is drawn at in this fighter's frame; null when the frame does not hold it out in front. */
function heldCut(f: Fighter, moveId: string, pose: string): Cut | null {
  const set = framesFor(f.def.id), g = set?.frames[set.poses[posedIn(set, pose)]!.frame], len = ITEM_LENGTH[/^item:([a-z]+)/.exec(moveId)?.[1] ?? ''];
  if (!set || !g?.grip || !len) return null;
  const x = (g.grip[0] - g.anchor[0]) * set.scale, y = (g.anchor[1] - g.grip[1]) * set.scale, deg = g.grip[2], a = (deg * Math.PI) / 180;
  if (Math.abs(deg) > 60 || x < 0) return null;
  if (pose !== 'slashWide') return { ...stab(x, y, len), tilt: deg };
  const sx = 8, sy = 60, dx = x + Math.cos(a) * len - sx, dy = y + Math.sin(a) * len - sy;
  return { x: sx, y: sy, r: Math.hypot(dx, dy), tilt: (Math.atan2(dy, dx) * 180) / Math.PI };
}

function strikeOf(f: Fighter, moveId: string, pose: string, hb: Hitbox, launch: boolean): Strike {
  const k = f.def.rigScale ?? 1, cut = CUTS[artId(f.def.id)]?.[moveId] ?? heldCut(f, moveId, pose) ?? (pose === 'lunge' ? stab(30, 62, (hb.x + hb.w) / k - 30) : {});
  const base = { kind: 'swing' as const, x: 8, y: 62, r: Math.max(50, (hb.x + hb.w) / k - 8), tilt: launch ? 40 : -10, ...(launch ? { up: true } : {}), ...cut };
  return { ...base, tilt: cut.tilt ?? (cut.kind === 'thrust' || cut.flat !== undefined ? 0 : base.tilt), x: base.x * k, y: f.y + base.y * k, r: base.r * k };
}

/** Degrees above level that the sparks of a hit fly: the way the blade was going. */
export const sparkAngle = (s: Strike): number => (s.kind === 'thrust' || s.flat !== undefined ? s.tilt : s.up ? 50 : -35);

/** An active hitbox to dress up, in world space (x left/right edge, y bottom/top height, z depth). */
export interface Swoosh {
  shape: SwooshShape; colors: readonly [number, number];
  /** 1 for specials, faint for basics (weapon arcs a little stronger) */ alpha: number;
  special: boolean;
  x0: number; x1: number; y0: number; y1: number; z: number;
  /** caster feet x and facing */ fx: number; facing: 1 | -1;
  /** 0..1 through the hitbox frame */ progress: number;
  /** depth reach when wider than a normal hit (area attacks), else undefined */ zRange?: number;
  /** the move playing, so a signature can get its own extra visual */ moveId?: string;
  /** hits everyone on the ground, wherever they stand (Malcor's Collapse) */ stageWide?: boolean;
  /** a launcher (the hit throws mostly upward): the shape rakes upward and rising streaks are added */ launch?: boolean;
  /** crescents only: which way the blade goes */ strike?: Strike;
  /** a palm push: the fire leaves the hands (world px, `x` forward of the feet) */ jet?: Jet;
}

/** Picked-up weapons swing a steel crescent whatever the wielder's element. */
const WEAPON_FX: ElementFx = ELEMENT_FX.steel!;

/** Basics: weapon fighters show their swing arc clearly (sword arcs), others only a hint of their element. */
const basicAlpha = (def: CharacterDef): number => (def.weapon ? 0.55 : 0.3);

/** Plain brawlers whose bare-handed strikes draw no element swoosh (owner: the Scrapper does not need shadow claws). */
const NO_BASIC_SWOOSH = new Set(['npc-scrapper']);

/** The swoosh for `f` this frame, or null when it has no active hitbox. */
export function swooshFor(f: Fighter): Swoosh | null {
  if (f.state !== 'move' || f.moveId === null) return null;
  const frame = moveOf(f, f.moveId)?.frames[f.frameIndex];
  const raw: Hitbox | undefined = frame?.hitbox;
  if (!frame || !raw) return null;
  const hb = chargedHitbox(f, raw); // a charged cut is drawn at the width it actually hits
  const special = specialMoves(f.def).has(f.moveId);
  const weapon = f.moveId.startsWith('item:'); // a picked-up weapon's swing (item:sword1, ...): a clear steel arc
  const basic = BASIC_MOVES.has(f.moveId) || CUTS[artId(f.def.id)]?.[f.moveId] !== undefined; // a blade fighter's combo follow-ups trail too
  if (!special && !weapon && (!basic || NO_BASIC_SWOOSH.has(artId(f.def.id)))) return null;
  const fx = weapon ? WEAPON_FX : elementFx(elementOf(f.def, f.moveId));
  const x0 = f.facing === 1 ? f.x + hb.x : f.x - hb.x - hb.w, launch = isLaunch(hb.knockback[0], hb.knockback[1]);
  const jet = JETS[f.moveId], k = f.def.rigScale ?? 1;
  return {
    shape: raw.chargeScale ? 'cut' : fx.shape, colors: fx.colors, alpha: special ? 1 : weapon ? 0.7 : basicAlpha(f.def), special,
    x0, x1: x0 + hb.w, y0: f.y + hb.y, y1: f.y + hb.y + hb.h, z: f.z,
    moveId: f.moveId, fx: f.x, facing: f.facing, progress: Math.min(1, (f.frameTick + 1) / frame.ticks),
    ...(hb.zRange !== undefined && hb.zRange > Z_HIT_RANGE && !raw.chargeScale ? { zRange: hb.zRange } : {}),
    ...(hb.stageWide ? { stageWide: true } : {}),
    ...(launch ? { launch: true } : {}),
    ...(jet ? { jet: { x: jet.x * k, y: f.y + jet.y * k, r: jet.r * k } } : {}),
    ...(fx.shape === 'crescent' && !raw.chargeScale ? { strike: strikeOf(f, f.moveId, frame.pose, hb, launch) } : {}),
  };
}

/** True on the first frame a fighter is in a special it was not in last time (`prev` = last seen moveId). */
export const startsSpecial = (f: Fighter, prev: string | null | undefined): boolean =>
  f.state === 'move' && f.moveId !== null && f.moveId !== prev && specialMoves(f.def).has(f.moveId);
