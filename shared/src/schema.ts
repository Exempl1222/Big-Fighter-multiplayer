import { standardizeBasics } from './moves';

export type Vec2 = [number, number];

export interface RigPart {
  name: string; parent: string | null; offset: Vec2; pivot: Vec2;
  length: number; width: number; shape: 'rect' | 'circle'; sprite?: string; layer: number;
}
/** Angles in degrees per part name; reserved key `rootY` is a vertical px offset of the root part. */
export type Pose = Record<string, number>;
export interface RigDef { id: string; parts: RigPart[]; poses: Record<string, Pose> }

export type StatusKind = 'burn' | 'slow' | 'stun' | 'snare' | 'invisible' | 'shield' | 'silence' | 'freeze' | 'mark' | 'haste'
  /** every hit is taken like an armored frame (MoveFrame.armor) */
  | 'armor'
  /** Echo's Sample ward: the next copyable hit (a special) is caught, nullified and stored, then the ward ends */
  | 'ward';
export interface StatusApply { kind: StatusKind; ticks: number; amount?: number }
export interface HitSpec {
  damage: number; knockback: Vec2; hitstun: number; fall: number; status?: StatusApply;
  /** forced displacement in px, away from the source; ignores weight and keeps sliding through any state */ push?: number;
  /** defending does not reduce or stop this hit */ unblockable?: boolean;
  /** ticks: an undefended hit applies status `mark` with the attacker's fighter id as `amount` (see Night Mark in combat.ts) */ mark?: number;
  /** extra damage if the target is burning when hit (and not defending): the burn is consumed (Pyra's Kindle) */ ignite?: number;
}
/** A ground hit centred where a thrown fighter lands: hits the thrower's other enemies, never the thrown fighter. */
export interface LandingShock { w: number; damage: number; knockback: Vec2; hitstun: number; fall: number; zRange: number }
/** A throw's hit; `landingShock` fires when the thrown fighter next lands. */
export interface ReleaseSpec extends HitSpec { landingShock?: LandingShock }
/** Grab box: the first enemy on the ground inside it is held, and the grabber switches to `move` (the throw). */
export interface GrabSpec { x: number; y: number; w: number; h: number; move: string }
export interface Hitbox extends HitSpec {
  x: number; y: number; w: number; h: number;
  /** ticks between re-hits of the same target within one move */
  rehit?: number;
  /** depth reach in px (default Z_HIT_RANGE): area attacks reach targets standing above or below on the floor */
  zRange?: number;
  /** charged cut: width and damage lerp from [min, max] by the move's charge (chargeTicks / charge.maxTicks); `damage` is unused */
  chargeScale?: { w: Vec2; damage: Vec2 };
  /** the box spans the whole stage in x (its `x` and `w` are ignored); `y`, `h` and `zRange` still apply (Malcor's Collapse) */
  stageWide?: boolean;
}
export interface ProjectileDef {
  w: number; h: number; speed: number; vy?: number; gravity?: boolean; ttl: number;
  pierce?: number;
  rehit?: number;
  /** at most this many live projectiles of this key per owner: spawning one more removes the owner's oldest */ maxActive?: number;
  /** depth overlap against targets/projectiles (default Z_HIT_RANGE) */ zRange?: number;
  homing?: number;
  stationary?: boolean; blocksProjectiles?: boolean;
  spawn?: { x: number; y: number };
  target?: 'nearestEnemy'; delay?: number; fallFrom?: number;
  chargeScale?: { damage: Vec2; speed: Vec2 };
  hit?: HitSpec;
  /** turns armed enemy projectiles it touches around and makes them ours */ reflects?: boolean;
  /** px per tick that enemies within `pullRange` (x/z) are drawn toward it (not lying, getting up, held or invulnerable) */
  pull?: number; pullRange?: number;
  element: string;
}
export interface SpawnSpec {
  projectile: string; count?: number; vzSpread?: number; zSpread?: number;
  /** a row: projectile i spawns i * xStep px further forward */ xStep?: number;
  /** a ripple: projectile i stays an inert marker for i * delayStep ticks before it arms (ttl counts from the spawn) */ delayStep?: number;
}
export interface MoveFrame {
  ticks: number; pose: string; hitbox?: Hitbox; vx?: number; vy?: number; invuln?: boolean;
  spawn?: SpawnSpec;
  /** `cut`: forward by the width of this move's charge-scaled hitbox, then past every fighter the move hit */
  teleport?: { to: 'forward' | 'behindTarget' | 'behindFarthest' | 'history' | 'cut'; dist?: number; ticksAgo?: number };
  selfStatus?: StatusApply; allyStatus?: { status: StatusApply; range: number };
  counter?: { move: string };
  charge?: { maxTicks: number };
  helper?: { kind: 'turret' | 'afterimage' | 'clone' } | { command: 'overclock' | 'recall' };
  /** sample window (mimic): a copyable hit landing on this frame is nullified and stored as the fighter's sample */ sample?: boolean;
  /** play back the stored sample on frame entry: a copied projectile is fired; a copied strike becomes a hitbox of `box`
   *  with the copied hit for this frame; with nothing stored, `fallback` (own projectile) is fired */
  playback?: { fallback: string; box: { x: number; y: number; w: number; h: number; zRange?: number } };
  /** jump back to where the fighter stood `ticksAgo` ticks ago and regain `heal` (0..1) of the HP lost since */
  rewind?: { ticksAgo: number; heal: number };
  requires?: 'target' | 'turret' | 'running';
  refundMp?: number;
  /** grab: on contact the target is held and this fighter starts `grab.move` */ grab?: GrabSpec;
  /** throw: hits the fighter this one is holding (never defended), then lets go */ release?: ReleaseSpec;
  /** super armor: a hit on this frame deals 75% damage and hit-stop only; the move goes on (grabs and throws ignore it) */
  armor?: boolean;
  /** area disable: every enemy within `range` (x/z) gets `status` on frame entry, defend or not */ areaStatus?: { status: StatusApply; range: number };
  /** self cost on frame entry: this much hp is lost (never below 1; defend and shield do not reduce it) */ selfDamage?: number;
  /** machine-vs-machine burst on frame entry: removes every enemy projectile and helper within `range` (x/z) and stuns enemy fighters there (no silence) */ emp?: { range: number };
  /** on frame entry: `count` AI fighters of character `def` join the caster's team beside it for `ttl` ticks, unless `max` of
   *  this caster's `def` summons are already in (Malcor's Royal Decree). Needs `def` in the world's registry, else nothing. */
  summon?: SummonSpec;
}
export interface SummonSpec { def: string; count: number; max: number; ttl: number }
/** A boss phase: once HP falls below `below` (fraction of max), the fighter becomes character `def` and plays `transition`. */
export interface BossPhase { below: number; def: string; transition: string }
export interface TurretDef {
  ttl: number; fireEvery: number; projectile: string; overclockTicks: number;
  /** at most this many live turrets per owner (default 1): deploying one more removes the owner's oldest */ maxActive?: number;
}
export interface AfterimageDef { ticks: number; damageMult: number }
/** A fighting copy: `hp` to destroy it, lives `ttl` ticks, replays the owner's input `delay` ticks late, mirrored left/right,
 *  and deals `damageMult` of the owner's damage. It cannot use specials. */
export interface CloneDef { hp: number; ttl: number; delay: number; damageMult: number }
/** A directional branch of a string: Attack pressed during the move with `dir` held plays `to` next (wins over `chain`). */
export type BranchDir = 'up' | 'down' | 'forward';
export interface MoveBranch { dir: BranchDir; to: string }
/** Cancel window: from frame `from` on, once the move connected (a blocked hit counts), a special command cancels into
 *  its special (MP paid as usual). `into` limits the targets (move ids); omitted = any special (`[]` = none). Specials never cancel
 *  into a special; they may carry a jump cancel only.
 *  `jump`: in the same window, a Jump press on the ground cancels the move into a jump (a launcher's chase). */
export interface MoveCancel { from: number; into?: string[]; jump?: boolean }
/** Wind-up jump out (a feint): while the move is on a frame before `until`, a Jump press on the ground leaves the move for a
 *  jump. The MP stays spent and nothing of the move has fired (frames before `until` carry no hitbox, spawn, grab, teleport
 *  or other effect, and no charge), so it is a bluff and an escape, never free frame advantage. */
export interface MoveJumpOut { until: number }
export interface MoveDef {
  frames: MoveFrame[]; loop?: boolean; next?: string; chain?: string; mpCost?: number;
  cancel?: MoveCancel; branches?: MoveBranch[]; jumpOut?: MoveJumpOut;
}
export type CommandId = 'D>A' | 'DvA' | 'D^A' | 'D>J' | 'DvJ' | 'D^J';
export interface CharacterDef {
  id: string; name: string; rig: string; rigScale: number;
  theme: { element: string; tint: number; accent: number };
  stats: {
    hp: number; walkX: number; walkZ: number; runX: number; jumpVy: number; weight: number;
    hurtbox: { w: number; h: number };
    /** extra jumps in the air, refilled on landing (default 0) */ airJumps?: number;
    /** air hits taken (since landing) from which a hit deals half damage and no longer lifts (default JUGGLE_MAX) */ juggleMax?: number;
    /** MP regained per tick (default MP_REGEN_PER_TICK) */ mpRegen?: number;
  };
  weapon?: { kind: 'blade' | 'bow' | 'spear' | 'staff' | 'wrench'; length: number };
  projectiles?: Record<string, ProjectileDef>;
  turret?: TurretDef; afterimage?: AfterimageDef; clone?: CloneDef;
  /** passive mimic: the last copyable hit taken (a projectile, or a strike from a special) is stored as the sample */ mimic?: boolean;
  /** Perfect Guard: a hit landing within PARRY_WINDOW ticks of entering defend (blockable, from the front) is nullified;
   *  the striking fighter or clone is stunned, a travelling projectile is destroyed */ parry?: boolean;
  moves: Record<string, MoveDef>;
  commands: Partial<Record<CommandId, string>>;
  /** Attack out of a run plays this move (it must cost MP) in place of runAttack, while MP lasts and not silenced;
   *  with too little MP the normal runAttack fires (Brakka's Avalanche Rush) */ runSpecial?: string;
  /** a campaign boss (data/bosses): never summoned by a scroll, never in the online lobby */ boss?: boolean;
  /** boss phases, highest `below` first; every phase def carries the same list (see validateBoss) */ phases?: BossPhase[];
}
export interface StageDef {
  id: string; name: string; width: number; depth: number; horizonY: number;
  colors: { sky: number; ground: number };
  spawns: { x: number; z: number }[];
  crates: { x: number; z: number }[];
}
/** Cutout skin: per-part image (with its joint pivot in image px) plus rig geometry overrides in rig px. Visual only, never read by the sim. */
export interface SkinPart { image: string; pivot: Vec2; offset: Vec2; length: number }
/** A costume piece pinned to a rig part. `offset` is in the part's frame (x forward, y up), rig px. */
export interface GearDef {
  image: string; part: string; pivot: Vec2; offset: Vec2;
  /** draw order against the parts (0-5) */ layer: number;
  /** deg/s */ spin?: number;
  /** 1 = flame-style scale wobble, 2 = glitch flicker */ flicker?: number;
}
export interface SkinDef {
  id: string; source: string;
  /** rig px per image px */ scale: number;
  /** multiplier for poses' rootY (the skin's hip height differs from the base rig) */ rootYScale: number;
  parts: Record<string, SkinPart>;
  gear?: GearDef[];
}
export type Result<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export const REQUIRED_MOVES: readonly string[] = [
  'idle', 'walk', 'run', 'jump', 'attack1', 'attack2', 'attack3', 'runAttack',
  'jumpAttack', 'defend', 'hurt', 'fall', 'lying', 'getUp', 'pick', 'throw',
];

const STATUS_KINDS: readonly string[] = ['burn', 'slow', 'stun', 'snare', 'invisible', 'shield', 'silence', 'freeze', 'mark', 'haste',
  'armor', 'ward'];
const WEAPON_KINDS: readonly string[] = ['blade', 'bow', 'spear', 'staff', 'wrench'];
/** Frame keys that make something happen: none may sit in the frames a wind-up jump out can cancel. */
const JUMP_OUT_FORBIDDEN: readonly string[] = ['hitbox', 'spawn', 'grab', 'release', 'teleport', 'helper', 'selfDamage', 'areaStatus', 'allyStatus', 'emp', 'rewind', 'playback', 'charge', 'counter', 'invuln', 'selfStatus', 'refundMp', 'summon'];
const TELEPORT_TO: readonly string[] = ['forward', 'behindTarget', 'behindFarthest', 'history', 'cut'];

const COMMAND_IDS: readonly string[] = ['D>A', 'DvA', 'D^A', 'D>J', 'DvJ', 'D^J'];
const BRANCH_DIRS: readonly string[] = ['up', 'down', 'forward'];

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

function optNum(o: Rec, key: string, path: string, errors: string[]): void {
  if (o[key] !== undefined && !isNum(o[key])) errors.push(`${path}.${key}: expected number`);
}
function optBool(o: Rec, key: string, path: string, errors: string[]): void {
  if (o[key] !== undefined && typeof o[key] !== 'boolean') errors.push(`${path}.${key}: expected boolean`);
}
function status(v: unknown, path: string, errors: string[]): void {
  const o = obj(v, path, errors);
  if (!o) return;
  if (typeof o.kind !== 'string' || !STATUS_KINDS.includes(o.kind)) errors.push(`${path}.kind: unknown status kind "${String(o.kind)}"`);
  num(o, 'ticks', path, errors);
  optNum(o, 'amount', path, errors);
}
function hitSpec(h: Rec, path: string, errors: string[]): void {
  for (const k of ['damage', 'hitstun', 'fall']) num(h, k, path, errors);
  vec2(h.knockback, `${path}.knockback`, errors);
  if (h.status !== undefined) status(h.status, `${path}.status`, errors);
  if (h.push !== undefined && !(isNum(h.push) && h.push > 0)) errors.push(`${path}.push: expected positive number`);
  optBool(h, 'unblockable', path, errors);
  if (h.mark !== undefined && !(isNum(h.mark) && h.mark > 0)) errors.push(`${path}.mark: expected positive number`);
  if (h.ignite !== undefined && !(isNum(h.ignite) && h.ignite > 0)) errors.push(`${path}.ignite: expected positive number`);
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
    if (stats.airJumps !== undefined && !(Number.isInteger(stats.airJumps) && (stats.airJumps as number) >= 0)) errors.push('stats.airJumps: expected integer >= 0');
    if (stats.juggleMax !== undefined && !(Number.isInteger(stats.juggleMax) && (stats.juggleMax as number) >= 1)) errors.push('stats.juggleMax: expected integer >= 1');
    if (stats.mpRegen !== undefined && !(isNum(stats.mpRegen) && stats.mpRegen > 0)) errors.push('stats.mpRegen: expected positive number');
  }

  if (j.weapon !== undefined) {
    const w = obj(j.weapon, 'weapon', errors);
    if (w) {
      if (typeof w.kind !== 'string' || !WEAPON_KINDS.includes(w.kind)) errors.push(`weapon.kind: expected one of ${WEAPON_KINDS.join(', ')}`);
      num(w, 'length', 'weapon', errors);
    }
  }

  let projectiles: Rec | null = null;
  let anyCharge = false;
  const chargeScaled: string[] = [];
  if (j.projectiles !== undefined) {
    projectiles = obj(j.projectiles, 'projectiles', errors);
    if (projectiles) {
      for (const [pn, pv] of Object.entries(projectiles)) {
        const pp = `projectiles.${pn}`;
        const p = obj(pv, pp, errors);
        if (!p) continue;
        for (const k of ['w', 'h', 'speed', 'ttl']) num(p, k, pp, errors);
        for (const k of ['vy', 'pierce', 'rehit', 'homing', 'delay', 'fallFrom']) optNum(p, k, pp, errors);
        for (const k of ['gravity', 'stationary', 'blocksProjectiles', 'reflects']) optBool(p, k, pp, errors);
        if (p.maxActive !== undefined && !(isNum(p.maxActive) && Number.isInteger(p.maxActive) && p.maxActive > 0)) errors.push(`${pp}.maxActive: expected positive integer`);
        str(p, 'element', pp, errors);
        if (p.zRange !== undefined && !(isNum(p.zRange) && p.zRange > 0)) errors.push(`${pp}.zRange: expected positive number`);
        for (const k of ['pull', 'pullRange']) if (p[k] !== undefined && !(isNum(p[k]) && (p[k] as number) > 0)) errors.push(`${pp}.${k}: expected positive number`);
        if ((p.pull === undefined) !== (p.pullRange === undefined)) errors.push(`${pp}: pull and pullRange go together`);
        if (p.target !== undefined && p.target !== 'nearestEnemy') errors.push(`${pp}.target: expected "nearestEnemy"`);
        if (p.spawn !== undefined) {
          const sp = obj(p.spawn, `${pp}.spawn`, errors);
          if (sp) { num(sp, 'x', `${pp}.spawn`, errors); num(sp, 'y', `${pp}.spawn`, errors); }
        }
        if (p.chargeScale !== undefined) {
          chargeScaled.push(pn);
          const cs = obj(p.chargeScale, `${pp}.chargeScale`, errors);
          if (cs) { vec2(cs.damage, `${pp}.chargeScale.damage`, errors); vec2(cs.speed, `${pp}.chargeScale.speed`, errors); }
        }
        if (p.hit !== undefined) {
          const h = obj(p.hit, `${pp}.hit`, errors);
          if (h) hitSpec(h, `${pp}.hit`, errors);
        }
      }
    }
  }
  if (j.turret !== undefined) {
    const t = obj(j.turret, 'turret', errors);
    if (t) {
      for (const k of ['ttl', 'fireEvery', 'overclockTicks']) num(t, k, 'turret', errors);
      if (t.maxActive !== undefined && !(isNum(t.maxActive) && Number.isInteger(t.maxActive) && t.maxActive > 0)) errors.push('turret.maxActive: expected positive integer');
      if (typeof t.projectile !== 'string' || !projectiles || !(t.projectile in projectiles)) {
        errors.push(`turret.projectile: unknown projectile "${String(t.projectile)}"`);
      }
    }
  }
  if (j.afterimage !== undefined) {
    const a = obj(j.afterimage, 'afterimage', errors);
    if (a) { num(a, 'ticks', 'afterimage', errors); num(a, 'damageMult', 'afterimage', errors); }
  }
  if (j.clone !== undefined) {
    const c = obj(j.clone, 'clone', errors);
    if (c) {
      for (const k of ['hp', 'ttl', 'damageMult']) if (!(isNum(c[k]) && (c[k] as number) > 0)) errors.push(`clone.${k}: expected positive number`);
      if (!(Number.isInteger(c.delay) && (c.delay as number) >= 0)) errors.push('clone.delay: expected integer >= 0');
    }
  }
  optBool(j, 'mimic', 'character', errors);
  optBool(j, 'parry', 'character', errors);
  optBool(j, 'boss', 'character', errors);
  if (j.phases !== undefined) {
    if (!Array.isArray(j.phases)) errors.push('phases: expected array');
    else {
      let last = 1;
      j.phases.forEach((ph: unknown, i: number) => {
        const pp = `phases[${i}]`;
        const o = obj(ph, pp, errors);
        if (!o) return;
        if (!(isNum(o.below) && o.below > 0 && o.below < last)) errors.push(`${pp}.below: expected a number in (0, ${last}), descending`);
        else last = o.below;
        str(o, 'def', pp, errors);
        str(o, 'transition', pp, errors);
      });
    }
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
      const moveCharges = Array.isArray(m.frames) && m.frames.some((f: unknown) => isObj(f) && f.charge !== undefined);
      if (moveCharges) anyCharge = true;
      const moveCuts = Array.isArray(m.frames) && m.frames.some((f: unknown) => isObj(f) && isObj(f.hitbox) && f.hitbox.chargeScale !== undefined);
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
              for (const k of ['x', 'y', 'w', 'h']) num(h, k, hp, errors);
              hitSpec(h, hp, errors);
              optNum(h, 'rehit', hp, errors);
              optNum(h, 'zRange', hp, errors);
              optBool(h, 'stageWide', hp, errors);
              if (h.chargeScale !== undefined) {
                const cs = obj(h.chargeScale, `${hp}.chargeScale`, errors);
                if (cs) { vec2(cs.w, `${hp}.chargeScale.w`, errors); vec2(cs.damage, `${hp}.chargeScale.damage`, errors); }
                if (!moveCharges) errors.push(`${hp}.chargeScale requires a frame with charge in the same move`);
              }
            }
          }
          if (fo.spawn !== undefined) {
            const sp = obj(fo.spawn, `${fp}.spawn`, errors);
            if (sp) {
              if (typeof sp.projectile !== 'string' || !projectiles || !(sp.projectile in projectiles)) {
                errors.push(`${fp}.spawn.projectile: unknown projectile "${String(sp.projectile)}"`);
              }
              for (const k of ['count', 'vzSpread', 'zSpread', 'xStep']) optNum(sp, k, `${fp}.spawn`, errors);
              if (sp.delayStep !== undefined && !(Number.isInteger(sp.delayStep) && (sp.delayStep as number) >= 0)) errors.push(`${fp}.spawn.delayStep: expected integer >= 0`);
            }
          }
          if (fo.teleport !== undefined) {
            const t = obj(fo.teleport, `${fp}.teleport`, errors);
            if (t) {
              if (typeof t.to !== 'string' || !TELEPORT_TO.includes(t.to)) errors.push(`${fp}.teleport.to: expected one of ${TELEPORT_TO.join(', ')}`);
              optNum(t, 'dist', `${fp}.teleport`, errors);
              optNum(t, 'ticksAgo', `${fp}.teleport`, errors);
              if (t.to === 'cut' && !moveCuts) errors.push(`${fp}.teleport.to "cut" requires a hitbox with chargeScale in the same move`);
              if (t.to === 'history' && !(isNum(t.ticksAgo) && t.ticksAgo > 0)) errors.push(`${fp}.teleport.ticksAgo: expected positive number (required for to: "history")`);
            }
          }
          if (fo.selfStatus !== undefined) status(fo.selfStatus, `${fp}.selfStatus`, errors);
          if (fo.allyStatus !== undefined) {
            const a = obj(fo.allyStatus, `${fp}.allyStatus`, errors);
            if (a) { status(a.status, `${fp}.allyStatus.status`, errors); num(a, 'range', `${fp}.allyStatus`, errors); }
          }
          if (fo.counter !== undefined) {
            const c = obj(fo.counter, `${fp}.counter`, errors);
            if (c && (typeof c.move !== 'string' || !moves || !(c.move in moves))) {
              errors.push(`${fp}.counter.move: unknown move "${String(c.move)}"`);
            }
          }
          if (fo.charge !== undefined) {
            const c = obj(fo.charge, `${fp}.charge`, errors);
            if (c && !(isNum(c.maxTicks) && c.maxTicks > 0)) errors.push(`${fp}.charge.maxTicks: expected positive number`);
          }
          if (fo.helper !== undefined) {
            const hl = obj(fo.helper, `${fp}.helper`, errors);
            if (hl) {
              if (hl.kind === 'turret') {
                if (!isObj(j.turret)) errors.push(`${fp}.helper.kind "turret" requires a turret def`);
              } else if (hl.kind === 'afterimage') {
                if (!isObj(j.afterimage)) errors.push(`${fp}.helper.kind "afterimage" requires an afterimage def`);
              } else if (hl.kind === 'clone') {
                if (!isObj(j.clone)) errors.push(`${fp}.helper.kind "clone" requires a clone def`);
              } else if (hl.command !== 'overclock' && hl.command !== 'recall') {
                errors.push(`${fp}.helper: expected {kind:'turret'|'afterimage'|'clone'} or {command:'overclock'|'recall'}`);
              }
            }
          }
          if (fo.requires !== undefined && fo.requires !== 'target' && fo.requires !== 'turret' && fo.requires !== 'running') {
            errors.push(`${fp}.requires: expected "target", "turret" or "running"`);
          }
          if (fo.grab !== undefined) {
            const g = obj(fo.grab, `${fp}.grab`, errors);
            if (g) {
              for (const k of ['x', 'y', 'w', 'h']) num(g, k, `${fp}.grab`, errors);
              if (typeof g.move !== 'string' || !moves || !(g.move in moves)) errors.push(`${fp}.grab.move: unknown move "${String(g.move)}"`);
            }
          }
          if (fo.release !== undefined) {
            const r = obj(fo.release, `${fp}.release`, errors);
            if (r) {
              hitSpec(r, `${fp}.release`, errors);
              if (r.landingShock !== undefined) {
                const ls = obj(r.landingShock, `${fp}.release.landingShock`, errors);
                if (ls) {
                  const lp = `${fp}.release.landingShock`;
                  for (const k of ['damage', 'hitstun', 'fall']) num(ls, k, lp, errors);
                  for (const k of ['w', 'zRange']) if (!(isNum(ls[k]) && (ls[k] as number) > 0)) errors.push(`${lp}.${k}: expected positive number`);
                  vec2(ls.knockback, `${lp}.knockback`, errors);
                }
              }
            }
          }
          if (fo.areaStatus !== undefined) {
            const a = obj(fo.areaStatus, `${fp}.areaStatus`, errors);
            if (a) {
              status(a.status, `${fp}.areaStatus.status`, errors);
              if (!(isNum(a.range) && a.range > 0)) errors.push(`${fp}.areaStatus.range: expected positive number`);
            }
          }
          if (fo.selfDamage !== undefined && !(isNum(fo.selfDamage) && fo.selfDamage > 0)) errors.push(`${fp}.selfDamage: expected positive number`);
          if (fo.emp !== undefined) {
            const e = obj(fo.emp, `${fp}.emp`, errors);
            if (e && !(isNum(e.range) && e.range > 0)) errors.push(`${fp}.emp.range: expected positive number`);
          }
          if (fo.summon !== undefined) {
            const sm = obj(fo.summon, `${fp}.summon`, errors);
            if (sm) {
              str(sm, 'def', `${fp}.summon`, errors);
              for (const k of ['count', 'max', 'ttl']) if (!(Number.isInteger(sm[k]) && (sm[k] as number) >= 1)) errors.push(`${fp}.summon.${k}: expected integer >= 1`);
            }
          }
          optNum(fo, 'refundMp', fp, errors);
          optBool(fo, 'armor', fp, errors);
          optBool(fo, 'sample', fp, errors);
          if (fo.playback !== undefined) {
            const pb = obj(fo.playback, `${fp}.playback`, errors);
            if (pb) {
              if (typeof pb.fallback !== 'string' || !projectiles || !(pb.fallback in projectiles)) errors.push(`${fp}.playback.fallback: unknown projectile "${String(pb.fallback)}"`);
              const bx = obj(pb.box, `${fp}.playback.box`, errors);
              if (bx) { for (const k of ['x', 'y', 'w', 'h']) num(bx, k, `${fp}.playback.box`, errors); optNum(bx, 'zRange', `${fp}.playback.box`, errors); }
            }
          }
          if (fo.rewind !== undefined) {
            const rw = obj(fo.rewind, `${fp}.rewind`, errors);
            if (rw) {
              if (!(Number.isInteger(rw.ticksAgo) && (rw.ticksAgo as number) > 0 && (rw.ticksAgo as number) < 90)) errors.push(`${fp}.rewind.ticksAgo: expected integer 1..89 (history length)`);
              if (!(isNum(rw.heal) && rw.heal >= 0 && rw.heal <= 1)) errors.push(`${fp}.rewind.heal: expected number 0..1`);
            }
          }
        });
      }
      for (const link of ['next', 'chain'] as const) {
        const t = m[link];
        if (t === undefined) continue;
        if (typeof t !== 'string' || !(t in moves)) errors.push(`${mp}.${link}: unknown move "${String(t)}"`);
      }
      if (m.branches !== undefined) {
        if (!Array.isArray(m.branches)) errors.push(`${mp}.branches: expected array`);
        else {
          const seen = new Set<unknown>();
          m.branches.forEach((b: unknown, i: number) => {
            const bp = `${mp}.branches[${i}]`;
            const o = obj(b, bp, errors);
            if (!o) return;
            if (!BRANCH_DIRS.includes(o.dir as string)) errors.push(`${bp}.dir: expected one of ${BRANCH_DIRS.join(', ')}`);
            else if (seen.has(o.dir)) errors.push(`${bp}.dir: duplicate "${String(o.dir)}"`);
            seen.add(o.dir);
            if (typeof o.to !== 'string' || !(o.to in moves)) errors.push(`${bp}.to: unknown move "${String(o.to)}"`);
          });
        }
      }
      if (m.cancel !== undefined) {
        const c = obj(m.cancel, `${mp}.cancel`, errors);
        const frames = Array.isArray(m.frames) ? m.frames.length : 0;
        if (c && !(Number.isInteger(c.from) && (c.from as number) >= 0 && (c.from as number) < frames)) {
          errors.push(`${mp}.cancel.from: expected a frame index 0..${frames - 1}`);
        }
        if (c && c.into !== undefined && !Array.isArray(c.into)) errors.push(`${mp}.cancel.into: expected array`);
        if (c && c.jump !== undefined && typeof c.jump !== 'boolean') errors.push(`${mp}.cancel.jump: expected boolean`);
      }
      if (m.jumpOut !== undefined) {
        const j = obj(m.jumpOut, `${mp}.jumpOut`, errors);
        const fr = Array.isArray(m.frames) ? (m.frames as Record<string, unknown>[]) : [];
        if (j && !(Number.isInteger(j.until) && (j.until as number) >= 1 && (j.until as number) < fr.length)) {
          errors.push(`${mp}.jumpOut.until: expected a frame index 1..${fr.length - 1}`);
        } else if (j) {
          for (let i = 0; i < (j.until as number); i++) {
            const bad = JUMP_OUT_FORBIDDEN.filter((k) => fr[i] && fr[i]![k] !== undefined);
            if (bad.length) errors.push(`${mp}.jumpOut: frame ${i} carries ${bad.join(', ')}; a wind-up jump out must fire nothing`);
          }
        }
      }
      if (m.loop !== undefined && typeof m.loop !== 'boolean') errors.push(`${mp}.loop: expected boolean`);
      if (m.mpCost !== undefined && !isNum(m.mpCost)) errors.push(`${mp}.mpCost: expected number`);
    }
  }

  if (!anyCharge) {
    for (const pn of chargeScaled) errors.push(`projectiles.${pn}.chargeScale requires a move frame with charge`);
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
  // cancel targets: each `into` id is a move that one command starts; a special (a command target) never cancels into another
  // special, so strings cannot loop, but it may carry a jump cancel (`into: []`, `jump: true`): the chase after it connects
  if (moves) {
    const targets = commands ? Object.values(commands) : [];
    for (const [mn, mv] of Object.entries(moves)) {
      // a Jump press leaves a wind-up through `jumpOut`, but a Jump-button command buffers its own repeat on that same press
      if (isObj(mv) && mv.jumpOut !== undefined && commands) {
        const cmd = Object.keys(commands).find((k) => commands[k] === mn);
        if (cmd !== undefined && cmd.endsWith('J')) errors.push(`moves.${mn}.jumpOut: not on a Jump-button command (${cmd}), its taps buffer a repeat`);
      }
      const c = isObj(mv) && isObj(mv.cancel) ? mv.cancel : undefined;
      if (!c) continue;
      if (targets.includes(mn) && (c.jump !== true || !Array.isArray(c.into) || c.into.length > 0)) {
        errors.push(`moves.${mn}.cancel: a special (command target) cannot cancel into a special; only a jump cancel (into: [], jump: true) is allowed`);
      }
      if (!Array.isArray(c.into)) continue;
      c.into.forEach((id: unknown, i: number) => {
        const ip = `moves.${mn}.cancel.into[${i}]`;
        if (typeof id !== 'string' || !(id in moves)) errors.push(`${ip}: unknown move "${String(id)}"`);
        else if (!targets.includes(id)) errors.push(`${ip}: "${id}" is not the target of a command`);
      });
    }
  }
  if (j.runSpecial !== undefined) {
    const rs = j.runSpecial;
    if (typeof rs !== 'string' || !moves || !(rs in moves)) errors.push(`runSpecial: unknown move "${String(rs)}"`);
    else if (!((moves[rs] as { mpCost?: unknown }).mpCost as number > 0)) errors.push(`runSpecial: move "${rs}" must cost MP`);
  }
  if (errors.length) return finish(errors, json);
  return { ok: true, value: standardizeBasics(json as CharacterDef) };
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

/** Skins must name every part of `rig` and nothing else. */
export function validateSkin(json: unknown, rig: RigDef): Result<SkinDef> {
  const errors: string[] = [];
  const j = obj(json, 'skin', errors);
  if (!j) return finish(errors, json);
  str(j, 'id', 'skin', errors);
  str(j, 'source', 'skin', errors);
  for (const k of ['scale', 'rootYScale']) {
    num(j, k, 'skin', errors);
    if (isNum(j[k]) && j[k] <= 0) errors.push(`skin.${k}: expected > 0`);
  }
  const parts = obj(j.parts, 'skin.parts', errors);
  if (parts) {
    for (const p of rig.parts) if (!(p.name in parts)) errors.push(`skin.parts.${p.name}: missing`);
    for (const [name, v] of Object.entries(parts)) {
      const path = `skin.parts.${name}`;
      if (!rig.parts.some((p) => p.name === name)) errors.push(`${path}: unknown part`);
      const o = obj(v, path, errors);
      if (!o) continue;
      str(o, 'image', path, errors);
      vec2(o.pivot, `${path}.pivot`, errors);
      vec2(o.offset, `${path}.offset`, errors);
      num(o, 'length', path, errors);
    }
  }
  if (j.gear !== undefined) {
    if (!Array.isArray(j.gear)) errors.push('skin.gear: expected array');
    else j.gear.forEach((g: unknown, i: number) => {
      const path = `skin.gear[${i}]`;
      const o = obj(g, path, errors);
      if (!o) return;
      str(o, 'image', path, errors);
      str(o, 'part', path, errors);
      if (typeof o.part === 'string' && !rig.parts.some((p) => p.name === o.part)) errors.push(`${path}.part: unknown part "${o.part}"`);
      vec2(o.pivot, `${path}.pivot`, errors);
      vec2(o.offset, `${path}.offset`, errors);
      num(o, 'layer', path, errors);
      optNum(o, 'spin', path, errors);
      optNum(o, 'flicker', path, errors);
    });
  }
  return finish(errors, json);
}
