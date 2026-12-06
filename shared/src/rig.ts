import type { Pose, RigDef, SkinDef } from './schema';

export interface PartTransform { name: string; x: number; y: number; angle: number; layer: number }

/** Blend two poses. Joint angles blend linearly, except the root `torso`, which turns the whole body and takes the short way
 *  round (a tumble can pass 360 degrees: -320 to -20 is a 60 degree turn on, not a 300 degree turn back). */
export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const out: Pose = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const av = a[k] ?? 0;
    const bv = b[k] ?? 0;
    let delta = bv - av;
    if (k === 'torso') delta = ((((delta + 180) % 360) + 360) % 360) - 180;
    out[k] = av + delta * t;
  }
  return out;
}

/** Forward kinematics. Coordinates are feet-relative, y up, degrees CCW-positive. Parts must be listed parent-first. */
export function solveRig(rig: RigDef, pose: Pose, facing: 1 | -1, scale: number): PartTransform[] {
  const world = new Map<string, { x: number; y: number; angle: number }>();
  const out: PartTransform[] = [];
  const rootY = pose.rootY ?? 0; // reserved pose key: vertical px offset applied to the root part
  for (const part of rig.parts) {
    const parent = part.parent === null ? undefined : world.get(part.parent);
    const pa = parent?.angle ?? 0;
    const rad = (pa * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const x = (parent?.x ?? 0) + part.offset[0] * c - part.offset[1] * s;
    const y = (parent?.y ?? 0) + part.offset[0] * s + part.offset[1] * c + (part.parent === null ? rootY : 0);
    const angle = pa + (pose[part.name] ?? 0);
    world.set(part.name, { x, y, angle });
    out.push({ name: part.name, x: x * scale * facing, y: y * scale, angle: angle * facing, layer: part.layer });
  }
  return out.sort((a, b) => a.layer - b.layer);
}

/** The base rig with a skin's joint geometry (offsets, lengths) swapped in; poses are shared, so every move still works. */
export function skinnedRig(rig: RigDef, skin: SkinDef): RigDef {
  return {
    ...rig,
    parts: rig.parts.map((p) => {
      const s = skin.parts[p.name];
      return s ? { ...p, offset: s.offset, length: s.length } : p;
    }),
  };
}

/** A pose with its rootY scaled for a skin whose hip height differs from the base rig. */
export function skinPose(pose: Pose, skin: SkinDef | null): Pose {
  if (!skin || pose.rootY === undefined || skin.rootYScale === 1) return pose;
  return { ...pose, rootY: pose.rootY * skin.rootYScale };
}
