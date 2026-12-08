// The pose a fighter is drawn in this frame. Pure (no Phaser), so it is testable.
import { lerpPose, moveOf, type Fighter, type Pose, type RigDef } from '@bf/shared';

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

/** Pose for the fighter's current animation frame, lerped toward the next frame by frameTick/ticks. */
export function fighterPose(rig: RigDef, f: Fighter): Pose {
  const poseOf = (name: string): Pose => rig.poses[name] ?? rig.poses['idle']!;
  const r = fighterPoseRef(f);
  return r.next === null ? poseOf(r.cur) : lerpPose(poseOf(r.cur), poseOf(r.next), r.t);
}

/**
 * The name a sprite frame set is asked for: the rig pose, or a pseudo pose when the set has art for the situation
 * (`jump:rise` / `jump:fall` by vertical speed, `getUp:rise` for the plain wake-up, `defend:hit` while a blocked hit freezes the guard).
 */
export function spritePose(f: Fighter, rigPose: string, has: (pose: string) => boolean): string {
  let name = rigPose;
  if (f.state === 'jump' && rigPose === 'jump') name = f.vy > 1.5 ? 'jump:rise' : f.vy < -1.5 ? 'jump:fall' : 'jump';
  else if (f.state === 'getUp' && f.moveId === 'getUp') name = 'getUp:rise';
  else if (f.state === 'defend' && f.hitstop > 0) name = 'defend:hit';
  return has(name) ? name : rigPose;
}
