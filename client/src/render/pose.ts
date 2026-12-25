// The pose a fighter is drawn in this frame. Pure (no Phaser), so it is testable.
import { ITEM_SPECS, heldItem, isHeavy, lerpPose, moveOf, type Fighter, type Pose, type RigDef, type World } from '@bf/shared';

const LOCOMOTION = new Set(['idle', 'walk', 'run', 'jump', 'defend', 'hurt', 'fall', 'lying', 'getUp']);

/** The rig pose names a fighter is between this frame: the current one, the next, and how far along (0..1). */
export interface PoseRef { cur: string; next: string | null; t: number }

export function fighterPoseRef(f: Fighter): PoseRef {
  if (f.state === 'ko') {
    const frames = f.def.moves['lying']!.frames;
    return { cur: frames[frames.length - 1]!.pose, next: null, t: 0 };
  }
  let moveId: string | null = f.moveId;
  let frame = f.frameIndex;
  let tick = f.frameTick;
  if (moveId === null || !(f.state === 'move' || f.state === 'getUp')) {
    const state = f.state === 'held' ? 'hurt' : f.state; // held fighters dangle in their hurt pose
    if (!LOCOMOTION.has(state)) return { cur: 'idle', next: null, t: 0 };
    moveId = state;
    // locomotion cycles by stateTick across the frames of the move
    const frames = f.def.moves[moveId]!.frames;
    const total = frames.reduce((n, fr) => n + fr.ticks, 0);
    let t = f.def.moves[moveId]!.loop ? f.stateTick % total : Math.min(f.stateTick, total - 1);
    frame = 0;
    while (frame < frames.length - 1 && t >= frames[frame]!.ticks) { t -= frames[frame]!.ticks; frame++; }
    tick = t;
  }
  // moveOf: weapon swings (item:sword1, ...) are generic moves, not in the character's own list
  const def = moveOf(f, moveId);
  if (!def) return { cur: 'idle', next: null, t: 0 };
  const cur = def.frames[frame];
  if (!cur) return { cur: 'idle', next: null, t: 0 };
  const last = frame === def.frames.length - 1;
  const next = last ? (def.loop ? def.frames[0] : undefined) : def.frames[frame + 1];
  return { cur: cur.pose, next: next ? next.pose : null, t: next ? tick / cur.ticks : 0 };
}

/** States in which a fighter holding a crate or barrel keeps both arms up under it (nobody runs with one). */
const CARRY_STATES = new Set(['idle', 'walk', 'jump']);
/** `allThrown`: the fighter's art marks no hand to put a light item in (marksHand), so those go overhead too, running included. */
export const carriesOverhead = (w: World, f: Fighter, allThrown = false): boolean => {
  const c = heldItem(w, f);
  if (allThrown && c && !isHeavy(c) && ITEM_SPECS[c.kind].use === 'throw') return f.state === 'run' || CARRY_STATES.has(f.state);
  return isHeavy(c) && CARRY_STATES.has(f.state);
};

/** Bob (game px) of a sprite carrying something: a hop per step, for one whose arms-up frame has no walk (Pyra floats). */
export const CARRY_STEP = 34;
export const carryBob = (travel: number): number => Math.abs(Math.sin((Math.PI * travel) / CARRY_STEP)) * 3;

/** Pose for the fighter's current animation frame, lerped toward the next frame by frameTick/ticks. `carrying`: both arms up, legs unchanged. */
export function fighterPose(rig: RigDef, f: Fighter, carrying = false): Pose {
  const poseOf = (name: string): Pose => rig.poses[name] ?? rig.poses['idle']!;
  const r = fighterPoseRef(f);
  const pose = r.next === null ? poseOf(r.cur) : lerpPose(poseOf(r.cur), poseOf(r.next), r.t);
  if (!carrying) return pose;
  const arms = Object.entries(poseOf('holdOverhead')).filter(([part]) => part.startsWith('arm'));
  return { ...pose, ...Object.fromEntries(arms) };
}

/**
 * The name a sprite frame set is asked for: the rig pose, or a pseudo pose when the set has art for the situation
 * (`holdOverhead` while carrying a crate, `holdOverhead:walk` when walking with it, `jump:rise` / `jump:fall` by vertical speed, `getUp:rise` for the plain wake-up, `defend:hit` while a blocked hit freezes the guard).
 */
export function spritePose(f: Fighter, rigPose: string, has: (pose: string) => boolean, carrying = false): string {
  let name = rigPose;
  if (carrying && f.state === 'walk' && has('holdOverhead:walk')) return 'holdOverhead:walk';
  if (carrying && has('holdOverhead')) return 'holdOverhead';
  if (f.state === 'jump' && rigPose === 'jump') name = f.vy > 1.5 ? 'jump:rise' : f.vy < -1.5 ? 'jump:fall' : 'jump';
  else if (f.state === 'getUp' && f.moveId === 'getUp') name = 'getUp:rise';
  else if (f.state === 'defend' && f.hitstop > 0) name = 'defend:hit';
  return has(name) ? name : rigPose;
}
