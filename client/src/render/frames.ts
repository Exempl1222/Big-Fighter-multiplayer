// Sprite frames: every fighter, enemy and boss is drawn from one image per pose name (PixelLab art, built by
// tools/build_frames_pixellab.py). A pose a pack has no drawing for borrows the nearest one it has (posedIn).
import type Phaser from 'phaser';
import { baseDefId, sourceId } from '@bf/shared';

/** `grip`: the leading hand in frame px plus the direction a held weapon points (degrees, 0 = forward, 90 = up). Frames without one are drawn without the weapon. */
export interface FrameImage { image: string; size: [number, number]; anchor: [number, number]; air: boolean; grip?: [number, number, number]; /** the grip hand is hidden behind the body: it does not glow, and a held item is drawn behind the fighter */ tucked?: boolean; /** the grip hand is out of sight: it does not glow, but a held item stays in front */ unlit?: boolean; /** hands the game sets alight: frame px and the way the flame blows (degrees, 0 = forward, 90 = up); the grip hand comes first. A fourth entry names that hand's own element (Solstice: one of each); such hands are listed only while on show, and lit in front of the body. Without it the fighter's aura colours the hand */ fire?: [number, number, number, HandElement?][] }
export type HandElement = 'ember' | 'ice';
/** An effect sprite drawn over the body (a shield), in the same frame px; its anchor may lie outside the image. */
export type FxImage = Pick<FrameImage, 'image' | 'size' | 'anchor'>;
/** Effect frames over a pose: `intro` once, then `frames` looping, `ticks` each. */
export interface PoseOverlay { intro: string[]; frames: string[]; ticks: number }
/**
 * A looping cycle: `ticks` per frame by the state's tick, and a hop of `bob` game px per step (two steps per cycle).
 * `step`: game px the fighter travels per frame; when set (walk, run) the cycle advances by distance moved instead of by
 * time, so the legs keep pace with the ground at any speed (slowed, walking up or down the screen).
 */
export interface FrameCycle { frames: string[]; ticks: number; bob: number; step?: number; /** play once and hold the last frame (a shield that rises, then holds) */ once?: boolean }
/** `lift`: a turned frame (a roll) rests on the floor: its lowest point hangs this far (frame px) below the anchor. */
/** `byVy`: an airborne pose drawn from three frames chosen by the fighter's vertical speed (rising above `VY_AIR`, falling below -`VY_AIR`, else the apex); `frame` is the fallback when the speed is unknown (previews). */
export interface FramePose { frame: string; rotate?: number; air?: boolean; lift?: number; cycle?: FrameCycle; byVy?: { rise: string; apex: string; fall: string }; over?: PoseOverlay }
/** px per tick of vertical speed beyond which a jump counts as rising or falling */
export const VY_AIR = 3;
export interface FrameSet {
  id: string;
  /** game px per frame px (the guard stance is 350 frame px tall for 88 game px) */
  scale: number;
  /** hip height of the guard stance, frame px: where air frames hang their hips above the ground */
  hip: number;
  frames: Record<string, FrameImage>;
  /** a boss's second phase has its own colours: every image also exists as `<image>_phase2` (see framesFor) */
  phase2?: boolean;
  /** effect sprites used by a pose's `over` */
  fx?: Record<string, FxImage>;
  poses: Record<string, FramePose>;
  /** rig poses that borrow another pose's art until a real frame is drawn */
  todo: string[];
}

const json = import.meta.glob<FrameSet>('../../../data/frames/*.json', { eager: true, import: 'default' });
const urls = import.meta.glob<string>('../../../assets/characters/*/frames/*.png', { eager: true, query: '?url', import: 'default' });

/** Reasons a frame set is unusable (checked in client/test/frames.test.ts); empty = fine. */
export function frameErrors(set: FrameSet, rigPoses: readonly string[], used: readonly string[]): string[] {
  const errs: string[] = [];
  if (!(set.scale > 0)) errs.push('scale');
  if (!(set.hip > 0)) errs.push('hip');
  for (const [pose, p] of Object.entries(set.poses)) {
    if (!pose.includes(':') && !rigPoses.includes(pose)) errs.push(`pose ${pose}: not a rig pose`);
    if (!set.frames[p.frame]) errs.push(`pose ${pose}: unknown frame ${p.frame}`);
    for (const c of p.cycle?.frames ?? []) if (!set.frames[c]) errs.push(`pose ${pose}: cycle frame ${c} unknown`);
    if (p.cycle && p.cycle.step !== undefined && !(p.cycle.step > 0)) errs.push(`pose ${pose}: cycle step must be > 0`);
    for (const c of p.over ? [...p.over.intro, ...p.over.frames] : []) if (!set.fx?.[c]) errs.push(`pose ${pose}: overlay frame ${c} unknown`);
    for (const c of p.byVy ? Object.values(p.byVy) : []) if (!set.frames[c]) errs.push(`pose ${pose}: byVy frame ${c} unknown`);
  }
  for (const [name, f] of Object.entries(set.frames)) {
    if (!urls[`../../../assets/characters/${set.id}/frames/${f.image}.png`]) errs.push(`frame ${name}: missing ${f.image}.png`);
    if (f.anchor[0] < 0 || f.anchor[0] > f.size[0] || f.anchor[1] < 0 || f.anchor[1] > f.size[1]) errs.push(`frame ${name}: anchor outside the image`);
  }
  for (const [name, f] of Object.entries(set.fx ?? {})) if (!urls[`../../../assets/characters/${set.id}/frames/${f.image}.png`]) errs.push(`fx ${name}: missing ${f.image}.png`);
  for (const pose of used) if (!set.poses[pose]) errs.push(`pose ${pose}: no frame`);
  return errs;
}

/** Where the leading hand is in frame `f`: frame px from the anchor, x forward and y down, turned `rotate` degrees with the frame. Null = no grip point. */
export function handOffset(f: FrameImage, rotate = 0): [number, number] | null {
  if (!f.grip) return null;
  const x = f.grip[0] - f.anchor[0], y = f.grip[1] - f.anchor[1], a = (rotate * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

/** Height of the raised hands above the feet (game px, rigScale 1) in the arms-up frame; null without that frame. No grip point: the hands are the top of the figure. */
export function carryHeight(set: FrameSet): number | null {
  const p = set.poses['holdOverhead'], f = p && set.frames[p.frame];
  return f ? -(handOffset(f)?.[1] ?? -f.anchor[1]) * set.scale : null;
}

/** Whether the art marks the leading hand, so a light item can sit in it. Without marks (the Scrapper) every thrown item is held overhead. */
export const marksHand = (set: FrameSet): boolean => !!set.frames[set.poses['idle']?.frame ?? '']?.grip;

export const FRAME_SETS: ReadonlyMap<string, FrameSet> = new Map(Object.values(json).map((s) => [s.id, s]));
/** Second-phase looks by base id: the same poses, anchors and hands with the `_phase2` images. */
const PHASE2_SETS: ReadonlyMap<string, FrameSet> = new Map([...FRAME_SETS.values()].filter((s) => s.phase2).map((s) => [s.id, {
  ...s, frames: Object.fromEntries(Object.entries(s.frames).map(([n, f]) => [n, { ...f, image: `${f.image}_phase2` }])),
}]));
/** The fighter whose drawings a def wears: a boss phase (`solstice@2`) its base's, a campaign copy (`hollow-brakka`, `rival-kael`, `elite-npc-lancer`) the original's. */
export const artId = (defId: string): string => sourceId(baseDefId(defId));
/** The art for a def id, null for an id nobody has. */
export const framesFor = (defId: string): FrameSet | null => {
  const id = artId(defId);
  return (baseDefId(defId) !== defId ? PHASE2_SETS.get(id) : undefined) ?? FRAME_SETS.get(id) ?? null;
};
/** The art for a fighter in a match, who always has some (client/test/frames.test.ts). */
export function artFor(defId: string): FrameSet {
  const set = framesFor(defId);
  if (!set) throw new Error(`no sprite frames for ${defId}`);
  return set;
}
/** Poses of the shared item moves (shared/src/moves.ts) that some packs have no drawing for, and what to show instead, best first. */
const STAND_INS: Readonly<Record<string, readonly string[]>> = {
  spreadArms: ['armsRaised', 'holdOverhead'], handsToHead: ['holdOverhead'], punchHit: ['throwRelease'], dive: ['slam'],
  slashWide: ['slam', 'throwRelease'], lunge: ['punchHit', 'throwRelease'],
};
/** The pose of `set` that shows `pose`: itself, else its nearest stand-in, else the guard stance. */
export const posedIn = (set: FrameSet, pose: string): string => [pose, ...(STAND_INS[pose] ?? [])].find((p) => p in set.poses) ?? 'idle';
/** The frame to draw for `name`: facing left, its `_flank` twin when the art has one (a fighter whose two sides differ), else the frame itself, mirrored. */
export const sideFrame = (set: FrameSet, name: string, facing: 1 | -1): FrameImage | undefined =>
  (facing === -1 ? set.frames[`${name}_flank`] : undefined) ?? set.frames[name];
export const frameTextureKey = (set: FrameSet, image: string): string => `frame:${set.id}:${image}`;

export function preloadFrames(scene: Phaser.Scene): void {
  for (const set of [...FRAME_SETS.values(), ...PHASE2_SETS.values()]) {
    for (const f of [...Object.values(set.frames), ...Object.values(set.fx ?? {})]) {
      const key = frameTextureKey(set, f.image);
      if (!scene.textures.exists(key)) scene.load.image(key, urls[`../../../assets/characters/${set.id}/frames/${f.image}.png`]!);
    }
  }
}

/** How far into a cycle the fighter is, in frames (fractional): by distance travelled when the cycle has a `step` and the distance is known, else by ticks. */
export const cyclePhase = (c: FrameCycle, tick: number, travel?: number): number =>
  c.step !== undefined && travel !== undefined ? travel / c.step : tick / c.ticks;

/** The frame a cycle shows at `phase` (see cyclePhase). */
export const cycleFrame = (c: FrameCycle, phase: number): string => {
  const i = Math.floor(phase);
  return c.frames[c.once ? Math.min(i, c.frames.length - 1) : i % c.frames.length]!;
};

/** The overlay frame shown `ticks` after the pose began. */
export const overlayFrame = (o: PoseOverlay, ticks: number): string => {
  const i = Math.floor(ticks / o.ticks);
  return o.intro[i] ?? o.frames[(i - o.intro.length) % o.frames.length]!;
};
