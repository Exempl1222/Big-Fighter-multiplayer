export type Vec2 = [number, number];

export interface RigPart {
  name: string; parent: string | null; offset: Vec2; pivot: Vec2;
  length: number; width: number; shape: 'rect' | 'circle'; sprite?: string; layer: number;
}
/** Angles in degrees per part name; reserved key `rootY` is a vertical px offset of the root part. */
export type Pose = Record<string, number>;
export interface RigDef { id: string; parts: RigPart[]; poses: Record<string, Pose> }

export interface Hitbox {
  x: number; y: number; w: number; h: number;
  damage: number; knockback: Vec2; hitstun: number; fall: number;
}
export interface MoveFrame {
  ticks: number; pose: string; hitbox?: Hitbox; vx?: number; vy?: number; invuln?: boolean;
}
export interface MoveDef { frames: MoveFrame[]; loop?: boolean; next?: string; chain?: string; mpCost?: number }
export type CommandId = 'D>A' | 'DvA' | 'D^A' | 'D>J' | 'DvJ' | 'D^J';
export interface CharacterDef {
  id: string; name: string; rig: string; rigScale: number;
  theme: { element: string; tint: number; accent: number };
  stats: {
    hp: number; walkX: number; walkZ: number; runX: number; jumpVy: number; weight: number;
    hurtbox: { w: number; h: number };
  };
  moves: Record<string, MoveDef>;
  commands: Partial<Record<CommandId, string>>;
}
export interface StageDef {
  id: string; name: string; width: number; depth: number; horizonY: number;
  colors: { sky: number; ground: number };
  spawns: { x: number; z: number }[];
  crates: { x: number; z: number }[];
}
export type Result<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export const REQUIRED_MOVES: readonly string[] = [
  'idle', 'walk', 'run', 'jump', 'attack1', 'attack2', 'attack3', 'runAttack',
  'jumpAttack', 'defend', 'hurt', 'fall', 'lying', 'getUp', 'pick', 'throw',
];

const COMMAND_IDS: readonly string[] = ['D>A', 'DvA', 'D^A', 'D>J', 'DvJ', 'D^J'];

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function finish<T>(errors: string[], value: unknown): Result<T> {
  return errors.length ? { ok: false, errors } : { ok: true, value: value as T };
}

function num(o: Rec, key: string, path: string, errors: string[]): void {
  if (!isNum(o[key])) errors.push(`${path}.${key}: expected number`);
}
function str(o: Rec, key: string, path: string, errors: string[]): void {
  if (typeof o[key] !== 'string' || o[key] === '') errors.push(`${path}.${key}: expected non-empty string`);
}
function vec2(v: unknown, path: string, errors: string[]): void {
  if (!Array.isArray(v) || v.length !== 2 || !v.every(isNum)) errors.push(`${path}: expected [number, number]`);
}
function obj(v: unknown, path: string, errors: string[]): Rec | null {
  if (!isObj(v)) { errors.push(`${path}: expected object`); return null; }
  return v;
}

export function validateRig(json: unknown): Result<RigDef> {
  const errors: string[] = [];
  const j = obj(json, 'rig', errors);
  if (!j) return finish(errors, json);
  str(j, 'id', 'rig', errors);

  const names = new Set<string>();
  let roots = 0;
  if (!Array.isArray(j.parts) || j.parts.length === 0) {
    errors.push('parts: expected non-empty array');
  } else {
    j.parts.forEach((p: unknown, i: number) => {
      const path = `parts[${i}]`;
      const o = obj(p, path, errors);
      if (!o) return;
      str(o, 'name', path, errors);
      if (typeof o.name === 'string') {
        if (names.has(o.name)) errors.push(`${path}.name: duplicate part "${o.name}"`);
      }
      if (o.parent === null) roots++;
      else if (typeof o.parent !== 'string') errors.push(`${path}.parent: expected string or null`);
      else if (!names.has(o.parent)) errors.push(`${path}.parent: unknown parent "${o.parent}"`);
      vec2(o.offset, `${path}.offset`, errors);
      vec2(o.pivot, `${path}.pivot`, errors);
      num(o, 'length', path, errors);
      num(o, 'width', path, errors);
      num(o, 'layer', path, errors);
      if (o.shape !== 'rect' && o.shape !== 'circle') errors.push(`${path}.shape: expected "rect" or "circle"`);
      if (o.sprite !== undefined && typeof o.sprite !== 'string') errors.push(`${path}.sprite: expected string`);
      if (typeof o.name === 'string') names.add(o.name);
    });
    if (roots !== 1) errors.push(`parts: expected exactly one root, found ${roots}`);
  }

  const poses = obj(j.poses, 'poses', errors);
  if (poses) {
    for (const [pn, pose] of Object.entries(poses)) {
      const po = obj(pose, `poses.${pn}`, errors);
      if (!po) continue;
      for (const [part, ang] of Object.entries(po)) {
        if (part !== 'rootY' && !names.has(part)) errors.push(`poses.${pn}.${part}: unknown part "${part}"`);
        if (!isNum(ang)) errors.push(`poses.${pn}.${part}: expected number`);
      }
    }
  }
  return finish(errors, json);
}

export function validateCharacter(json: unknown, rig: RigDef): Result<CharacterDef> {
  const errors: string[] = [];
  const j = obj(json, 'character', errors);
  if (!j) return finish(errors, json);
  for (const k of ['id', 'name', 'rig']) str(j, k, 'character', errors);
  num(j, 'rigScale', 'character', errors);

  const theme = obj(j.theme, 'theme', errors);
  if (theme) { str(theme, 'element', 'theme', errors); num(theme, 'tint', 'theme', errors); num(theme, 'accent', 'theme', errors); }

  const stats = obj(j.stats, 'stats', errors);
  if (stats) {
    for (const k of ['hp', 'walkX', 'walkZ', 'runX', 'jumpVy', 'weight']) num(stats, k, 'stats', errors);
    const hb = obj(stats.hurtbox, 'stats.hurtbox', errors);
    if (hb) { num(hb, 'w', 'stats.hurtbox', errors); num(hb, 'h', 'stats.hurtbox', errors); }
  }

  const moves = obj(j.moves, 'moves', errors);
  if (moves) {
    for (const req of REQUIRED_MOVES) {
      if (!(req in moves)) errors.push(`moves: missing move "${req}"`);
    }
    for (const [mn, mv] of Object.entries(moves)) {
      const mp = `moves.${mn}`;
      const m = obj(mv, mp, errors);
      if (!m) continue;
      if (!Array.isArray(m.frames) || m.frames.length === 0) {
        errors.push(`${mp}.frames: expected non-empty array`);
      } else {
        m.frames.forEach((f: unknown, i: number) => {
          const fp = `${mp}.frames[${i}]`;
          const fo = obj(f, fp, errors);
          if (!fo) return;
          if (!Number.isInteger(fo.ticks) || (fo.ticks as number) < 1) errors.push(`${fp}.ticks: expected integer >= 1`);
          if (typeof fo.pose !== 'string') errors.push(`${fp}.pose: expected string`);
          else if (!(fo.pose in rig.poses)) errors.push(`${fp}.pose: unknown pose "${fo.pose}"`);
          if (fo.vx !== undefined && !isNum(fo.vx)) errors.push(`${fp}.vx: expected number`);
          if (fo.vy !== undefined && !isNum(fo.vy)) errors.push(`${fp}.vy: expected number`);
          if (fo.invuln !== undefined && typeof fo.invuln !== 'boolean') errors.push(`${fp}.invuln: expected boolean`);
          if (fo.hitbox !== undefined) {
            const hp = `${fp}.hitbox`;
            const h = obj(fo.hitbox, hp, errors);
            if (h) {
              for (const k of ['x', 'y', 'w', 'h', 'damage', 'hitstun', 'fall']) num(h, k, hp, errors);
              vec2(h.knockback, `${hp}.knockback`, errors);
            }
          }
        });
      }
      for (const link of ['next', 'chain'] as const) {
        const t = m[link];
        if (t === undefined) continue;
        if (typeof t !== 'string' || !(t in moves)) errors.push(`${mp}.${link}: unknown move "${String(t)}"`);
      }
      if (m.loop !== undefined && typeof m.loop !== 'boolean') errors.push(`${mp}.loop: expected boolean`);
      if (m.mpCost !== undefined && !isNum(m.mpCost)) errors.push(`${mp}.mpCost: expected number`);
    }
  }

  const commands = obj(j.commands, 'commands', errors);
  if (commands) {
    for (const [cid, target] of Object.entries(commands)) {
      if (!COMMAND_IDS.includes(cid)) errors.push(`commands.${cid}: unknown command id`);
      if (typeof target !== 'string' || !moves || !(target in moves)) {
        errors.push(`commands.${cid}: unknown move "${String(target)}"`);
      }
    }
  }
  return finish(errors, json);
}

export function validateStage(json: unknown): Result<StageDef> {
  const errors: string[] = [];
  const j = obj(json, 'stage', errors);
  if (!j) return finish(errors, json);
  str(j, 'id', 'stage', errors);
  str(j, 'name', 'stage', errors);
  for (const k of ['width', 'depth', 'horizonY']) num(j, k, 'stage', errors);
  const colors = obj(j.colors, 'colors', errors);
  if (colors) { num(colors, 'sky', 'colors', errors); num(colors, 'ground', 'colors', errors); }
  for (const key of ['spawns', 'crates'] as const) {
    const arr = j[key];
    if (!Array.isArray(arr)) { errors.push(`${key}: expected array`); continue; }
    arr.forEach((p: unknown, i: number) => {
      const o = obj(p, `${key}[${i}]`, errors);
      if (o) { num(o, 'x', `${key}[${i}]`, errors); num(o, 'z', `${key}[${i}]`, errors); }
    });
    if (key === 'spawns' && arr.length < 2) errors.push(`spawns: expected at least 2, found ${arr.length}`);
  }
  return finish(errors, json);
}
