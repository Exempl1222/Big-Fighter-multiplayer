// The pose a fighter is drawn in this frame. Pure (no Phaser), so it is testable.
import { lerpPose, moveOf, type Fighter, type Pose, type RigDef } from '@bf/shared';

const LOCOMOTION = new Set(['idle', 'walk', 'run', 'jump', 'defend', 'hurt', 'fall', 'lying', 'getUp']);

/** Pose for the fighter's current animation frame, lerped toward the next frame by frameTick/ticks. */
export function fighterPose(rig: RigDef, f: Fighter): Pose {
  const poseOf = (name: string): Pose => rig.poses[name] ?? rig.poses['idle']!;
  if (f.state === 'ko') {
    const frames = f.def.moves['lying']!.frames;
    return poseOf(frames[frames.length - 1]!.pose);
  }
  let moveId: string | null = f.moveId;
  let frame = f.frameIndex;
  let tick = f.frameTick;
  if (moveId === null || !(f.state === 'move' || f.state === 'getUp')) {
    const state = f.state === 'held' ? 'hurt' : f.state; // held fighters dangle in their hurt pose
    if (!LOCOMOTION.has(state)) return poseOf('idle');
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
  if (!def) return poseOf('idle');
  const cur = def.frames[frame];
  if (!cur) return poseOf('idle');
  const last = frame === def.frames.length - 1;
  const next = last ? (def.loop ? def.frames[0] : undefined) : def.frames[frame + 1];
  if (!next) return poseOf(cur.pose);
  return lerpPose(poseOf(cur.pose), poseOf(next.pose), tick / cur.ticks);
}
