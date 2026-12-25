// Pixel art for each element's swoosh (render/elementFx.ts) over an active hitbox; elementDraw.ts keeps the code shapes as the
// fallback. The frame shown follows the move's own progress, so it redraws the same after a rollback. Looks only.
import Phaser from 'phaser';
import type { Jet, Strike, Swoosh, SwooshShape } from './elementFx';
import { FLOOR_SQUASH, FX_ANIMS, fxAnimKey, hasFxAnim, placeFxFrame, type FxAnimName } from './fxAnim';

type Project = (x: number, y: number, z: number) => [number, number];

/**
 * How an element strikes. `over`: one picture laid over the box (repeated along a wide one); `edge`: an arc whose blade sits on the
 * far edge of the box; `line`: stretched along the whole box; `ground`: pictures bursting out of the floor, uneven, growing along the cast.
 */
export interface SwooshLook {
  layout: 'over' | 'edge' | 'line' | 'ground'; names: readonly FxAnimName[];
  /** height as a multiple of the box's (ground: game px) */ height: number;
  /** degrees it turns over the strike */ turn?: number;
  /** biggest it gets, game px (default MAX_H) */ max?: number;
}
const ROCKS = ['rock1', 'rock2', 'rock3', 'rock4'] as const;
const SPIKES = ['iceSpike1', 'iceSpike2', 'iceSpike3', 'iceSpike4'] as const;
export const SWOOSH_LOOKS: Readonly<Record<SwooshShape, SwooshLook>> = {
  spiral: { layout: 'over', names: ['spiral'], height: 1.7, turn: 150 },
  spikes: { layout: 'ground', names: ROCKS, height: 50 },
  flames: { layout: 'ground', names: ['flameGreen'], height: 62 },
  wave: { layout: 'over', names: ['waterArc'], height: 1.6 },
  glyph: { layout: 'over', names: ['arcaneSeal'], height: 1.5, turn: 60 },
  claws: { layout: 'over', names: ['claws'], height: 1.6 },
  crescent: { layout: 'edge', names: ['crescent'], height: 1.7 },
  cut: { layout: 'line', names: ['cut'], height: 0.5 },
  rings: { layout: 'over', names: ['soundRings'], height: 1.6 },
  gear: { layout: 'over', names: ['gearBurst'], height: 1.6, turn: 45 },
  blocks: { layout: 'over', names: ['glitchBurst'], height: 1.6 },
};
/** Same shape, another look: Solstice's ice and orange fire; `crown` = shadow swung with a weapon (Malcor's mace), not clawed. */
const BY_ELEMENT: Readonly<Record<string, Partial<Record<SwooshShape, Partial<SwooshLook>>>>> = {
  ice: { spikes: { names: SPIKES } }, ember: { flames: { names: ['flame'] } }, crown: { claws: { layout: 'edge', names: ['maceArc'], height: 1.5, max: 125 } },
};
export const swooshLook = (shape: SwooshShape, element: string): SwooshLook => ({ ...SWOOSH_LOOKS[shape], ...BY_ELEMENT[element]?.[shape] });
/** The element a fighter's strikes are drawn in: shadow with a weapon in hand strikes with the weapon. */
export const strikeElement = (element: string, armed: boolean): string => (element === 'shadow' && armed ? 'crown' : element);

/** Smallest and biggest a picture gets, game px: a short jab still shows what hit, and a huge box does not bury the fight. */
const MIN_H = 40, MAX_H = 92;
/** Uneven sizes and places along a row of ground bursts. */
const UNEVEN = [0.78, 1, 0.68, 0.9, 0.74] as const;

/** Images drawn fresh every frame: `begin`, a `get` per picture, `end` hides the rest. */
export class ArtPool {
  private readonly pool: Phaser.GameObjects.Container[] = [];
  private n = 0;
  private readonly strips: Phaser.GameObjects.TileSprite[] = [];
  private used = 0;
  constructor(private readonly scene: Phaser.Scene, private readonly hide: (o: Phaser.GameObjects.GameObject) => void) {}
  begin(): void { this.n = 0; this.used = 0; }
  /** A picture inside a holder: turn the picture, squash or place the holder. */
  get(name: FxAnimName): { box: Phaser.GameObjects.Container; img: Phaser.GameObjects.Image } {
    let box = this.pool[this.n];
    if (!box) {
      box = this.scene.add.container(0, 0, [this.scene.add.image(0, 0, fxAnimKey(name))]);
      this.hide(box);
      this.pool.push(box);
    }
    this.n++;
    return { box: box.setVisible(true).setScale(1).setAngle(0).setAlpha(1), img: (box.list[0] as Phaser.GameObjects.Image).clearTint().setAngle(0).setFlipY(false) };
  }
  /** A strip of a repeating floor texture, under the shadows. The texture stays put on the stage however the strip grows. */
  floor(name: FxAnimName, l: number, y0: number, r: number, y1: number, tileY: number, alpha: number, depth: number): void {
    let o = this.strips[this.used++];
    if (!o) {
      o = this.scene.add.tileSprite(0, 0, 8, 8, fxAnimKey(name)).setOrigin(0, 0);
      this.hide(o);
      this.strips.push(o);
    }
    o.setTexture(fxAnimKey(name)).setPosition(l, y0).setSize(r - l, y1 - y0).setTilePosition(l, tileY).setAlpha(alpha).setDepth(depth).setVisible(true);
  }
  end(): void {
    for (let i = this.n; i < this.pool.length; i++) this.pool[i]!.setVisible(false);
    for (let i = this.used; i < this.strips.length; i++) this.strips[i]!.setVisible(false);
  }
  destroy(): void { for (const o of [...this.pool, ...this.strips]) o.destroy(); this.pool.length = this.strips.length = 0; }
}

/** Frame of a strike's picture at `progress` (0..1]: a ground burst thrusts and holds, a loop runs, a slash sweeps in and breaks up. */
export function swooshFrame(name: FxAnimName, progress: number, i = 0): number {
  const a = FX_ANIMS[name];
  if (a.phases) return Math.min(a.phases.thrust, 1 + Math.floor(progress * 3));
  return name.startsWith('flame') ? (Math.floor(progress * 6) + i) % a.frames : Math.min(a.frames - 1, Math.floor(progress * a.frames * 0.999));
}

/** How many copies fill a box `w` wide when one is `one` wide. */
export const copies = (w: number, one: number): number => Math.max(1, Math.min(5, Math.round(w / one)));

/** Draws a swoosh as pixel art; false when the art is not loaded, so the caller draws the code shape. */
export function drawSwooshArt(scene: Phaser.Scene, pool: ArtPool, s: Swoosh, element: string, project: Project): boolean {
  const look = swooshLook(s.shape, element), names = look.names;
  if (!hasFxAnim(scene, names[0]!)) return false;
  const [l, top] = project(s.x0, s.y1, s.z), [r, bot] = project(s.x1, s.y0, s.z), gy = project(s.x0, 0, s.z)[1];
  const w = r - l, h = bot - top, dir = s.facing, flip = dir < 0, alpha = s.alpha * (1 - 0.35 * s.progress), depth = s.z + 0.4;
  const put = (name: FxAnimName, x: number, base: number, height: number, d: number, frame: number, a = alpha): Phaser.GameObjects.Image => {
    const { box, img } = pool.get(name);
    box.setPosition(x, base).setDepth(d).setAlpha(a);
    return placeFxFrame(img, name, frame, 0, 0, height, flip);
  };
  if (s.jet && hasFxAnim(scene, 'greenBolt')) { drawJet(pool, s, s.jet, project, depth); return true; }
  if (s.zRange !== undefined) floorRing(pool, s, project, Math.min(1, 0.55 + s.progress * 0.6), 0.8 * (1 - 0.5 * s.progress));
  if (s.zRange !== undefined && look.layout !== 'edge') drawArea(pool, s, look, names, project, alpha);
  else if (s.strike && hasFxAnim(scene, 'swing')) drawStrike(pool, s, s.strike, project, depth);
  else if (look.layout === 'ground') {
    const H = Math.max(look.height * 0.8, Math.min(look.height * 1.3, h)), n = Math.max(2, Math.min(4, Math.round(w / 38)));
    {
      for (let i = 0; i < n; i++) {
        const name = names[i % names.length]!, along = (i + 0.5 + (i % 2 ? 0.14 : -0.1)) / n;
        // it leans and builds along the cast
        put(name, l + (dir > 0 ? along : 1 - along) * w, gy + 3, H * UNEVEN[(i * 2) % 5]! * (0.8 + 0.35 * along), s.z + (i % 2 ? 0.45 : 0.35), swooshFrame(name, s.progress, i));
      }
    }
  } else if (look.layout === 'line') {
    const name = names[0]!, a = FX_ANIMS[name], img = put(name, (l + r) / 2, (top + bot) / 2, h, depth, swooshFrame(name, s.progress));
    const kx = (w * 1.05) / a.body[2]!; // a cut is as long as what it cuts; it only gets a little thicker with it
    img.setOrigin(img.originX, (a.body[1]! + a.body[3]! / 2) / a.cell[1]!).setScale(flip ? -kx : kx, Math.max(0.55, Math.min(1.1, kx)));
  } else {
    const name = names[0]!, a = FX_ANIMS[name], H = Math.max(MIN_H, Math.min(look.max ?? MAX_H, h * look.height)), one = (a.body[2]! * H) / a.body[3]!;
    const mid = (top + bot) / 2, n = look.layout === 'edge' ? 1 : copies(w, one);
    for (let i = 0; i < n; i++) {
      const x = look.layout === 'edge' ? (dir > 0 ? r + 4 - one / 2 : l - 4 + one / 2) : l + ((i + 0.5) * w) / n;
      const k = n > 1 ? UNEVEN[(i * 2 + 1) % 5]! + 0.15 : 1, img = put(name, x, mid + (n > 1 && i % 2 ? h * 0.1 : 0), H * k, depth, swooshFrame(name, s.progress));
      img.setOrigin(img.originX, (a.body[1]! + a.body[3]! / 2) / a.cell[1]!).setAngle((look.turn ?? 0) * s.progress * dir * (i % 2 ? -1 : 1));
      if (s.launch && !look.turn) img.setAngle(-24 * dir); // a launcher rakes upward
    }
  }
  if (s.shape === 'gear' && s.zRange !== undefined) { // Steam Vent: jets across the whole vent
    const n = Math.max(3, Math.min(8, Math.round(w / 55)));
    for (let i = 0; i < n; i++) put('steamJet', l + ((i + 0.5) * w) / n, gy + (i % 2 ? 14 : -10), h * 1.5 * UNEVEN[i % 5]!, s.z + (i % 2 ? 14 : -10), swooshFrame('steamJet', s.progress));
  }
  if (s.launch && s.zRange === undefined) {
    const n = Math.max(1, Math.min(3, Math.round(w / 60)));
    for (let i = 0; i < n; i++) put('upStreak', l + ((i + 0.5) * w) / n, bot - h * 0.5 * s.progress + 6, Math.max(50, Math.min(80, h)) * UNEVEN[(i * 2 + 1) % 5]!, depth + 0.05, swooshFrame('upStreak', s.progress)).setTint(s.colors[1]);
  }
  return true;
}

/** Fire thrown from both palms: one big blast, its tail at the hands and its white-hot front where the hit ends, with two short licks fanning off it. */
const BLAST = [{ tilt: 24, len: 0.62, tall: 0.62 }, { tilt: -26, len: 0.62, tall: 0.62 }, { tilt: -3, len: 1, tall: 1.55 }] as const;
function drawJet(pool: ArtPool, s: Swoosh, j: Jet, project: Project, depth: number): void {
  const name: FxAnimName = 'greenBolt', a = FX_ANIMS[name], dir = s.facing, [px, py] = project(s.fx + dir * j.x, j.y, s.z), out = Math.min(1, 0.55 + 1.5 * s.progress);
  BLAST.forEach((t, i) => {
    const { box, img } = pool.get(name), k = (j.r * t.len * out) / a.body[2]!;
    placeFxFrame(img, name, (Math.floor(s.progress * 8) + i) % a.frames, 0, 0, 100).setOrigin(a.body[0]! / a.cell[0]!, (a.body[1]! + a.body[3]! / 2) / a.cell[1]!).setScale(dir * k, k * t.tall);
    box.setPosition(px, py).setAngle(-t.tilt * dir).setDepth(depth + i * 0.01).setAlpha(1 - 0.4 * s.progress * s.progress);
  });
}

/** How far a stab's streak runs on past the sword's point, game px. */
const PAST_POINT = 18;
/** A blade's trail: a streak along a stab, or the swing round the shoulder that ends at the blade. Whole at the hit, then it burns off from its tail. */
function drawStrike(pool: ArtPool, s: Swoosh, k: Strike, project: Project, depth: number): void {
  const thrust = k.kind === 'thrust', name: FxAnimName = thrust ? 'thrust' : 'swing', a = FX_ANIMS[name], dir = s.facing, [px, py] = project(s.fx + dir * k.x, k.y, s.z);
  const { box, img } = pool.get(name), g = (thrust ? k.r + PAST_POINT : k.r) / a.body[2]!;
  // origin: the hand end of the streak, or the shoulder the swing turns round
  placeFxFrame(img, name, swooshFrame(name, s.progress), 0, 0, 100).setOrigin(a.body[0]! / a.cell[0]!, (a.body[1]! + (thrust ? a.body[3]! / 2 : 0)) / a.cell[1]!);
  img.setScale(dir * g, thrust ? Math.max(0.6, Math.min(1, g * 1.3)) : k.up ? -g : g);
  box.setPosition(px, py).setScale(1, k.flat ?? 1).setAngle(-k.tilt * dir).setDepth(depth).setAlpha((s.special ? 1 : 0.92) * (1 - 0.25 * s.progress));
}

/**
 * An area strike, bursting away from its caster. Ground elements come up in a ring round the edge of the reach, shorter in front
 * so nobody is hidden; seals and gears lie flat on the floor; the rest sweep out to both sides.
 */
function drawArea(pool: ArtPool, s: Swoosh, look: SwooshLook, names: readonly FxAnimName[], project: Project, alpha: number): void {
  const zr = s.zRange!, [cx, cy] = project((s.x0 + s.x1) / 2, 0, s.z), rx = (s.x1 - s.x0) / 2, ry = Math.min(zr, rx * 0.5);
  const name = names[0]!, a = FX_ANIMS[name];
  if (look.layout === 'ground') {
    const n = Math.max(8, Math.min(12, Math.round(rx / 14)));
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2 + (i % 2) * 0.22, k = 0.86 + 0.1 * (i % 3), x = cx + Math.cos(t) * rx * k * 0.9, dy = Math.sin(t) * ry * k * 0.85;
      const one = names[i % names.length]!, size = look.height * 1.3 * UNEVEN[(i * 2) % 5]! * (dy > 0 ? 0.62 : 1);
      const { box, img } = pool.get(one);
      box.setPosition(x, cy + dy).setDepth(s.z + dy + 0.4).setAlpha(alpha);
      placeFxFrame(img, one, swooshFrame(one, s.progress, i), 0, 0, size, x < s.fx);
    }
  } else if (s.shape === 'glyph' || s.shape === 'gear') {
    const { box, img } = pool.get(name), grow = Math.min(1, 0.6 + s.progress * 0.5);
    placeFxFrame(img, name, swooshFrame(name, s.progress), 0, 0, 100).setOrigin((a.body[0]! + a.body[2]! / 2) / a.cell[0]!, (a.body[1]! + a.body[3]! / 2) / a.cell[1]!).setScale(1).setAngle(s.progress * 70 * s.facing);
    box.setPosition(cx, cy).setScale((rx * 2 * grow) / a.body[2]!, (ry * 2 * grow) / a.body[3]!).setDepth(s.z - zr - 0.9).setAlpha(alpha);
  } else {
    const H = Math.min(MAX_H, (s.y1 - s.y0) * look.height * 0.9), half = (a.body[2]! * H) / a.body[3]! / 2;
    for (const side of [-1, 1]) for (const far of rx > half * 3.4 ? [0, 1] : [0]) {
      const { box, img } = pool.get(name), room = Math.max(0, rx - half), out = far ? room : Math.min(room, half * 1.15 + (room - half * 1.15) * 0.6 * s.progress);
      box.setPosition(cx + side * out, cy + (far ? 4 : 0)).setDepth(s.z + (far ? 0.3 : 0.4)).setAlpha(alpha);
      placeFxFrame(img, name, swooshFrame(name, s.progress), 0, 0, H * (far ? 0.8 : 1), side < 0);
    }
  }
}

/** A shockwave lying on the floor, over an area attack's reach (width and depth), `grow` of its full size. */
function floorRing(pool: ArtPool, s: Swoosh, project: Project, grow: number, alpha: number): void {
  const [l, y0] = project(s.x0, 0, s.z - s.zRange!), [r, y1] = project(s.x1, 0, s.z + s.zRange!), { box, img } = pool.get('floorRing');
  const b = FX_ANIMS.floorRing.body;
  placeFxFrame(img, 'floorRing', 0, 0, 0, 100).setOrigin(0.5, 0.5).setScale(1).setTint(s.colors[0]);
  box.setPosition((l + r) / 2, (y0 + y1) / 2).setScale(((r - l) * grow) / b[2]!, ((y1 - y0) * grow) / b[3]!).setDepth(s.z - s.zRange! - 1).setAlpha(alpha);
}

/** Ticks a stage-wide eruption (Malcor's Collapse) is drawn for, and how it spreads. */
export const COLLAPSE_TICKS = 18;
const COLLAPSE_STEP = 58, COLLAPSE_ROWS = [-0.3, 0.16, -0.08, 0.34, 0.04, -0.2] as const;

/** Share of Collapse's wind-up left when the floor glows: the last third of a second, in time for a jump to clear the shock. */
export const JUMP_CUE = 2 / 3;

/**
 * The whole floor going dark before Collapse, so no spot looks safe: it spreads from the caster to both walls, then glows once
 * (no strobe) when it is time to jump, and fades after the hit. Cracked stone whose cracks light up; flat colour in `g` if that art is missing. `warn` 0..1 through the wind-up, 1 or more = the hit, up to 2 = gone.
 */
export function drawCollapseFloor(scene: Phaser.Scene, pool: ArtPool, g: Phaser.GameObjects.Graphics, atX: number, stage: { width: number; depth: number }, project: Project, warn: number): void {
  const glow = warn >= 1 ? 0 : Math.max(0, Math.min(1, (warn - JUMP_CUE) * 12)), fade = warn > 1 ? Math.max(0, 2 - warn) : 1;
  const reach = Math.min(1, warn / 0.55) * (Math.max(atX, stage.width - atX) + 60), art = hasFxAnim(scene, 'shadowFloor') && hasFxAnim(scene, 'shadowFloorLit'), ROW = art ? 6 : 9;
  const clamp = (x: number): number => Math.max(0, Math.min(stage.width, x));
  for (let z = 0, i = 0; z < stage.depth; z += ROW, i++) { // row by row, each reaching a little further or less: a torn front
    const far = reach - 60 * UNEVEN[(i * 2) % 5]!, near = far - 10 - 16 * UNEVEN[(i * 3 + 1) % 5]!;
    if (far <= 0) continue;
    if (art) { // the lit floor races ahead and the dark one closes over it; at the cue the dark thins and the cracks shine through
      const strip = (name: FxAnimName, reachX: number, alpha: number, depth: number): void => {
        const [l, y0] = project(clamp(atX - reachX), 0, z), [r, y1] = project(clamp(atX + reachX), 0, Math.min(stage.depth, z + ROW));
        if (r - l >= 1 && alpha > 0) pool.floor(name, l, y0, r, y1, z, alpha, depth);
      };
      if (warn < 1) strip('shadowFloorLit', far, 1, -1.6);
      strip('shadowFloor', warn < 1 ? near : far, (1 - glow) * fade, -1.5);
      continue;
    }
    const row = (x0: number, x1: number, color: number, alpha: number): void => {
      const [l, y0] = project(clamp(x0), 0, z), [r, y1] = project(clamp(x1), 0, Math.min(stage.depth, z + ROW));
      if (r > l) g.fillStyle(color, alpha).fillRect(l, y0, r - l, y1 - y0);
    };
    row(atX - near, atX + near, 0x140b20, 0.66 * fade);
    if (warn < 1) { row(atX - far, atX - near, 0x7a45b8, 0.75); row(atX + near, atX + far, 0x7a45b8, 0.75); }
    if (glow > 0) row(atX - far, atX + far, 0x9a5cf0, 0.4 * glow);
  }
}

/**
 * Shadow tearing out of the floor in a wave racing away from the caster to both ends of the stage. `age` in ticks
 * (the damage lands everywhere within 4, so the wave is that fast).
 */
export function drawCollapse(scene: Phaser.Scene, pool: ArtPool, at: { x: number; z: number }, depth: number, project: Project, age: number): boolean {
  if (!hasFxAnim(scene, 'shadowRise')) return false;
  const last = FX_ANIMS.shadowRise.frames;
  for (let k = 1; k <= 11; k++) for (const side of [-1, 1]) {
    const own = age + 2 - k * 0.35, i = k * 2 + (side > 0 ? 1 : 0);
    if (own < 0 || own >= 13) continue;
    const z = Math.max(8, Math.min(depth - 8, at.z + COLLAPSE_ROWS[i % 6]! * depth)), x = at.x + side * (k * COLLAPSE_STEP + UNEVEN[i % 5]! * 24);
    const [sx, sy] = project(x, 0, z), size = 70 * UNEVEN[(i * 2) % 5]!;
    const { box, img } = pool.get('shadowRise');
    box.setPosition(sx, sy).setDepth(z + 0.3).setAlpha(own > 9 ? 0.6 : 1);
    placeFxFrame(img, 'shadowRise', Math.min(last - 1, Math.floor((own / 13) * last)), 0, 5, size, side < 0);
  }
  return true;
}

/** Ticks Rime Ring's ice is drawn for after the strike: it hurts for the first few, then stands cracked, then breaks. */
export const RIME_TICKS = 21;
const RIME_CRACK = 5, RIME_BREAK = 14;
/** Where a cast of Rime Ring struck: its centre on the floor and the reach of the hit. */
export interface RimeRing { tick: number; x: number; z: number; facing: 1 | -1; rx: number; zr: number }

/** The spikes of one ring, from her palm outward: place (-1..1 of the reach, x forward), size and the tick each breaks through. */
export const RIME_SPIKES = [0.55, 0.95].flatMap((reach, ring) => {
  const n = [4, 9][ring]!;
  return Array.from({ length: n }, (_, i) => {
    const t = ((i + 0.35 * (ring % 2)) / n) * Math.PI * 2 + (UNEVEN[(i * 2 + ring) % 5]! - 0.82) * 0.9, x = Math.cos(t) * reach, dz = Math.sin(t) * reach;
    // thrown forward: tall ahead of her, low behind her and in front of her, where they would hide the fight
    const size = (0.6 + 0.24 * ring) * (1 + 0.32 * x) * (0.72 + 0.45 * UNEVEN[(i * 3 + ring) % 5]!) * (dz > 0.25 ? 0.5 : 1);
    return { x, dz, size, at: Math.min(2.5, Math.hypot(x - 0.3, dz) * 1.8), art: (i + ring * 2) % 4 };
  });
});

/** Frame of a spike `own` ticks after it broke through, `age` ticks after the strike; null before and after. Cracked once it no longer hurts. */
export function rimeFrame(phases: { thrust: number; hold: number; shatter: number }, own: number, age: number): number | null {
  if (own < 0) return null;
  const broken = phases.thrust + phases.hold;
  if (own < phases.thrust) return Math.floor(own);
  if (age < RIME_CRACK) return phases.thrust;
  const step = age < RIME_BREAK ? 0 : 1 + Math.floor((age - RIME_BREAK) / 2);
  return step < phases.shatter ? broken + step : null;
}

/** Frost racing over the floor from her palm: `warn` 0..1 through the wind-up (the reach of the coming strike), 1 = lying still. */
export function drawFrost(scene: Phaser.Scene, pool: ArtPool, at: Omit<RimeRing, 'tick'>, project: Project, warn: number, alpha: number): void {
  if (!hasFxAnim(scene, 'frostFloor')) return;
  const a = FX_ANIMS.frostFloor, [x, y] = project(at.x, 0, at.z), { box, img } = pool.get('frostFloor');
  placeFxFrame(img, 'frostFloor', warn >= 1 ? a.frames - 1 : Math.min(a.frames - 2, Math.floor(warn * (a.frames - 1))), 0, 0, 100).setOrigin(0.5, 0.5).setScale(at.facing, 1);
  box.setPosition(x, y).setScale((at.rx * 2) / a.body[2]!, (at.zr * 2) / a.body[3]!).setDepth(-1.5).setAlpha(alpha);
}

/** Solstice's Rime Ring: spikes burst out of the frost in a wave from her palm, stand cracked, then shatter. `age` in ticks. */
export function drawRimeRing(scene: Phaser.Scene, pool: ArtPool, at: RimeRing, project: Project, age: number): void {
  drawFrost(scene, pool, at, project, 1, Math.min(1, (RIME_TICKS - age) / 7));
  for (const s of RIME_SPIKES) {
    const name = SPIKES[s.art]!, frame = rimeFrame(FX_ANIMS[name].phases!, age + 2 - s.at, age);
    if (frame === null) continue;
    const z = at.z + s.dz * at.zr, [x, y] = project(at.x + s.x * at.facing * at.rx * 0.95, 0, z), { box, img } = pool.get(name);
    box.setPosition(x, y).setDepth(z + 0.4).setAlpha(age < RIME_CRACK ? 1 : 0.8);
    placeFxFrame(img, name, frame, 0, 2, 78 * s.size, (s.x - 0.1) * at.facing < 0);
  }
}

/** Pyra's Inferno Dive landing: a scorch on the floor, two shockwaves, and fire leaping up round the rim. `age` is 0..1. */
export function drawDiveArt(scene: Phaser.Scene, pool: ArtPool, s: Swoosh, project: Project, age: number): boolean {
  if (s.zRange === undefined || !hasFxAnim(scene, 'scorch')) return false;
  const [cx, cy] = project((s.x0 + s.x1) / 2, 0, s.z), rx = (s.x1 - s.x0) / 2, ry = rx * FLOOR_SQUASH * 0.7;
  const mark = pool.get('scorch'), b = FX_ANIMS.scorch.body;
  placeFxFrame(mark.img, 'scorch', 0, 0, 0, 100).setOrigin(0.5, 0.5).setScale(1);
  mark.box.setPosition(cx, cy).setScale((rx * 1.9) / b[2]!, (ry * 2.1) / b[3]!).setDepth(s.z - s.zRange - 1).setAlpha(0.7 * Math.min(1, (1 - age) * 2));
  for (const lag of [0, 0.25]) {
    const t = Math.min(1, age * 1.5 - lag);
    if (t > 0) floorRing(pool, s, project, 0.3 + 0.8 * t, 1 - t);
  }
  const rise = Math.sin(Math.min(1, 0.25 + age) * Math.PI);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.2, x = cx + Math.cos(a) * rx * 0.85, y = cy + Math.sin(a) * ry * 0.85, size = 78 * UNEVEN[i % 5]! * rise;
    if (size < 8) continue;
    const { box, img } = pool.get('flameGreen');
    box.setPosition(x, y).setDepth(s.z + (y - cy) + 0.4);
    placeFxFrame(img, 'flameGreen', (Math.floor(age * 8) + i) % FX_ANIMS.flameGreen.frames, 0, 0, size, x < cx);
  }
  return true;
}
