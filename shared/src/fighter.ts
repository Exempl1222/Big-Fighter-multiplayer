import { COMMAND_WINDOW_TICKS, FALL_DECAY_PER_TICK, GRAVITY, LYING_TICKS } from './constants';
import { Button } from './input';
import type { MoveDef, MoveFrame } from './schema';
import { dropItem, nearbyPickable, pickUp } from './items';
import { applyFrameEffects } from './effects';
import { hasTurret } from './helpers';
import { nearestEnemy } from './projectiles';
import { hasStatus, speedMult } from './status';
import type { Fighter, StateId, World } from './world';

export function setState(f: Fighter, s: StateId): void {
  if (f.state === s) return;
  f.state = s;
  f.stateTick = 0;
}

/** Frame being played by a move/getUp state, else null. */
export function currentFrame(f: Fighter): MoveFrame | null {
  if ((f.state !== 'move' && f.state !== 'getUp') || f.moveId === null) return null;
  return f.def.moves[f.moveId]?.frames[f.frameIndex] ?? null;
}

/** Lying, getting-up and KO'd fighters, freshly respawned fighters and moves on an `invuln` frame cannot be hit. */
export function isInvulnerable(f: Fighter): boolean {
  return f.state === 'lying' || f.state === 'getUp' || f.state === 'ko' || f.respawnInvuln > 0 || currentFrame(f)?.invuln === true;
}

/**
 * How a lying fighter gets up: holding forward or back (relative to facing) rolls that way, keeping its facing;
 * otherwise it stands in place. A character without the roll moves always stands in place.
 */
function wakeUpMove(f: Fighter): string {
  const dx = (f.input.held(Button.Right) ? 1 : 0) - (f.input.held(Button.Left) ? 1 : 0);
  if (dx === 0) return 'getUp';
  const roll = dx === f.facing ? 'getUpRoll' : 'getUpRollBack';
  return f.def.moves[roll] ? roll : 'getUp';
}

/** Per-tick update for one fighter. The input buffer already holds this tick's frame. */
export function updateFighter(w: World, f: Fighter): void {
  if (f.state === 'ko') return; // frozen
  if (f.state === 'held') { f.stateTick++; return; } // no input; position is driven by updateHolds, which times the hold out
  if ((hasStatus(f, 'stun') || hasStatus(f, 'freeze')) && stunGate(w, f)) return;
  f.fall = Math.max(0, f.fall - FALL_DECAY_PER_TICK);
  const prev = f.state;
  switch (f.state) {
    case 'idle': case 'walk': case 'run': case 'defend':
      groundLocomotion(w, f);
      break;
    case 'jump':
      jumping(w, f);
      break;
    case 'move': case 'getUp':
      updateMove(w, f);
      break;
    case 'hurt':
      hurt(f);
      break;
    case 'fall':
      if (airStep(f)) setState(f, 'lying');
      break;
    case 'lying':
      if (f.stateTick >= LYING_TICKS - 1) {
        startMove(f, wakeUpMove(f), 'getUp');
        applyFrame(w, f);
      }
      break;
    default:
      break;
  }
  if (f.state === prev) f.stateTick++;
}

/**
 * Entering stun: cancel move/charge, drop the crate and go to `hurt` (airborne fighters fall instead).
 * Fallen, lying and KO'd fighters are left alone. Returns true when the fighter is held in place this tick.
 */
export function enterStun(w: World, f: Fighter): boolean {
  if (f.state === 'fall' || f.state === 'ko') return false;
  if (f.state === 'lying') return true;
  dropItem(w, f);
  f.moveId = null; f.chainQueued = false; f.chargeTicks = 0;
  if (f.y > 0 || f.vy > 0) { setState(f, 'fall'); f.vx = 0; f.vz = 0; return false; }
  if (f.state !== 'hurt') { setState(f, 'hurt'); f.vx = 0; f.vz = 0; }
  f.stun = Math.max(f.stun, 1); // held in hurt until the status expires
  return true;
}

/** Per-tick stun hold: true means skip the normal update. */
function stunGate(w: World, f: Fighter): boolean {
  if (!enterStun(w, f)) return false;
  if (f.state === 'hurt' && !hasStatus(f, 'freeze')) slide(f); // hit knockback keeps sliding while stunned; ice holds in place
  f.stateTick++;
  return true;
}

/** Self movement; a snared fighter cannot move itself (knockback in fall/hurt is not self movement). */
function moveXZ(f: Fighter): void {
  if (f.state !== 'fall' && f.state !== 'hurt' && hasStatus(f, 'snare')) return;
  f.x += f.vx;
  f.z += f.vz;
}

/** One airborne integration step. Returns true (and zeroes velocity) on landing. */
function airStep(f: Fighter): boolean {
  moveXZ(f);
  f.y += f.vy;
  f.vy -= GRAVITY;
  if (f.y <= 0) {
    f.y = 0; f.vy = 0; f.vx = 0; f.vz = 0;
    return true;
  }
  return false;
}

function groundLocomotion(w: World, f: Fighter): void {
  const { input, def } = f;
  const s = { ...def.stats };
  const mult = speedMult(f);
  s.walkX *= mult; s.walkZ *= mult; s.runX *= mult;
  const left = input.held(Button.Left), right = input.held(Button.Right);
  const up = input.held(Button.Up), down = input.held(Button.Down);
  const dx = (right ? 1 : 0) - (left ? 1 : 0);
  const dz = (down ? 1 : 0) - (up ? 1 : 0);

  // Commands first: matchCommand consumes the presses and Defend may already be released.
  // A command that cannot run (unmapped / low MP) still consumes its presses: no plain attack or jump fires.
  const cmd = input.matchCommand(f.facing);
  if (cmd !== null) {
    const target = def.commands[cmd];
    const move = target === undefined ? undefined : def.moves[target];
    // Silence: specials fail like an unmapped command (presses consumed, nothing fires).
    if (target !== undefined && move !== undefined && !hasStatus(f, 'silence') && f.mp >= (move.mpCost ?? 0) && requirementMet(w, f, move)) {
      f.mp -= move.mpCost ?? 0;
      startMove(f, target);
      applyFrame(w, f);
      return;
    }
  }

  if (input.held(Button.Defend)) {
    setState(f, 'defend');
    f.vx = 0; f.vz = 0;
    return;
  }

  if (input.pressed(Button.Jump)) {
    // Dash jump keeps run speed; otherwise keeps walk vx (0 without horizontal input).
    f.vx = f.state === 'run' ? f.facing * s.runX : dx * s.walkX;
    f.vz = 0;
    f.vy = s.jumpVy;
    f.airAttackUsed = false;
    setState(f, 'jump');
    return;
  }

  if (input.pressed(Button.Attack)) {
    // Holding a crate: attack throws it. Otherwise a crate in reach is picked up in place of attack1.
    let moveId = f.state === 'run' ? 'runAttack' : 'attack1';
    if (f.heldItemId !== null) moveId = 'throw';
    else {
      const crate = f.id < 0 ? null : nearbyPickable(w, f); // clones (negative ids) never pick up crates
      if (crate) { pickUp(f, crate); moveId = 'pick'; }
    }
    startMove(f, moveId);
    applyFrame(w, f);
    return;
  }

  if (f.state === 'run') {
    if (dx !== 0 && dx !== f.facing) {
      setState(f, 'idle'); // opposite direction ends the run
      f.vx = 0;
    } else {
      f.vx = f.facing * s.runX;
      f.vz = dz * s.walkZ;
      moveXZ(f);
      if (f.x <= 0 || f.x >= w.stage.width) { setState(f, 'idle'); f.vx = 0; } // wall ends the run
      return;
    }
  }

  if (input.doubleTapped(Button.Left) || input.doubleTapped(Button.Right)) {
    f.facing = input.doubleTapped(Button.Right) ? 1 : -1;
    setState(f, 'run');
    f.vx = f.facing * s.runX;
    f.vz = dz * s.walkZ;
    moveXZ(f);
    return;
  }

  if (dx !== 0) f.facing = dx > 0 ? 1 : -1;
  f.vx = dx * s.walkX;
  f.vz = dz * s.walkZ;
  moveXZ(f);
  setState(f, dx !== 0 || dz !== 0 ? 'walk' : 'idle');
}

function jumping(w: World, f: Fighter): void {
  if (!f.airAttackUsed && f.input.pressed(Button.Attack)) {
    const { vx, vz } = f; // airborne moves keep their momentum
    f.airAttackUsed = true; // one air attack per jump
    startMove(f, 'jumpAttack');
    f.vx = vx; f.vz = vz;
    applyFrame(w, f);
    return;
  }
  if (airStep(f)) setState(f, 'idle');
}

function slide(f: Fighter): void {
  f.x += f.vx;
  f.vx = Math.abs(f.vx * 0.5) < 0.1 ? 0 : f.vx * 0.5;
}

function hurt(f: Fighter): void {
  slide(f);
  f.stun--;
  if (f.stun <= 0) setState(f, 'idle');
}

/** Enter a move: resets frame cursor and per-move hit memory. Call applyFrame afterwards for this tick's effects. */
export function startMove(f: Fighter, moveId: string, state: StateId = 'move'): void {
  setState(f, state);
  f.stateTick = 0;
  f.moveId = moveId;
  f.frameIndex = 0;
  f.frameTick = 0;
  f.chainQueued = false;
  f.chargeTicks = 0; // a new move never inherits an interrupted charge
  f.hitTargets = [];
  f.vx = 0; f.vz = 0;
}

function canRepeat(w: World, f: Fighter, moveId: string, move: MoveDef): boolean {
  return repeatButton(f, moveId, move) !== null && !move.next && !hasStatus(f, 'silence')
    && f.mp >= (move.mpCost ?? 0) && requirementMet(w, f, move);
}

/** A move's first frame may demand a precondition; failing it behaves like too little MP (presses consumed, nothing happens). */
function requirementMet(w: World, f: Fighter, move: MoveDef): boolean {
  const req = move.frames[0]?.requires;
  if (req === 'target') return nearestEnemy(w, f) !== null;
  if (req === 'turret') return hasTurret(w, f);
  // Running: the command's Defend press ends the run, so look back over the command window in the history.
  if (req === 'running') return f.state === 'run' || f.history.slice(-COMMAND_WINDOW_TICKS).some((h) => h.state === 'run');
  return true;
}

/**
 * The button that repeats a projectile special: the last button of its command (A or J), when the move has an MP cost,
 * no chain of its own and spawns at least one travelling projectile (not a field, wall or sky strike). Otherwise null.
 */
export function repeatButton(f: Fighter, moveId: string, move: MoveDef): number | null {
  if (move.chain || !(move.mpCost ?? 0)) return null;
  const travels = move.frames.some((fr) => {
    const p = fr.spawn ? f.def.projectiles?.[fr.spawn.projectile] : undefined;
    return !!p && !p.stationary && !p.target;
  });
  if (!travels) return null;
  for (const [cmd, target] of Object.entries(f.def.commands)) {
    if (target === moveId) return cmd.endsWith('J') ? Button.Jump : Button.Attack;
  }
  return null;
}

/** Attack queues a chain; a projectile special instead queues a repeat on its command's last button (A or J). */
export function queueButton(f: Fighter): number {
  const move = f.moveId === null ? undefined : f.def.moves[f.moveId];
  return (move && f.moveId !== null && repeatButton(f, f.moveId, move)) || Button.Attack;
}

function updateMove(w: World, f: Fighter): void {
  const move = f.moveId === null ? undefined : f.def.moves[f.moveId];
  if (!move) { endMove(w, f, null); return; }
  if (f.state === 'move' && f.input.pressed(queueButton(f))) f.chainQueued = true;
  const cur = move.frames[f.frameIndex]!;
  if (cur.charge && f.state === 'move' && f.input.held(Button.Attack) && f.chargeTicks < cur.charge.maxTicks) {
    f.chargeTicks++; // hold the frame while Attack stays down; frame effects already fired on entry
    applyFrame(w, f, true);
    return;
  }
  f.frameTick++;
  if (f.frameTick >= move.frames[f.frameIndex]!.ticks) {
    f.frameTick = 0;
    f.frameIndex++;
    if (f.frameIndex >= move.frames.length) {
      if (move.loop) f.frameIndex = 0;
      else { endMove(w, f, move); return; }
    }
  }
  applyFrame(w, f);
}

/** Apply the current frame's velocities and physics for this tick. */
export function applyFrame(w: World, f: Fighter, held = false): void {
  const frame = currentFrame(f);
  if (!frame) return;
  if (f.frameTick === 0 && frame.vy !== undefined) f.vy = frame.vy;
  if (f.frameTick === 0 && !held) applyFrameEffects(w, f);
  const airborne = f.y > 0 || f.vy > 0;
  if (frame.vx !== undefined) f.vx = f.facing * frame.vx;
  else if (!airborne) f.vx = 0;
  if (airborne) {
    if (airStep(f)) { f.moveId = null; setState(f, 'idle'); }
  } else {
    f.vz = 0;
    moveXZ(f);
  }
}

function endMove(w: World, f: Fighter, move: MoveDef | null): void {
  const moveId = f.moveId;
  if (move && moveId !== null && f.chainQueued && f.state === 'move' && f.y <= 0 && canRepeat(w, f, moveId, move)) {
    // projectile special repeated by tapping its last button: costs MP again, stops when MP runs out
    f.mp -= move.mpCost ?? 0;
    startMove(f, moveId);
    applyFrame(w, f);
    return;
  }
  const target = (f.chainQueued && move?.chain) || move?.next;
  f.moveId = null;
  if (!target) f.chargeTicks = 0;
  if (target) {
    startMove(f, target);
    applyFrame(w, f);
  } else if (f.y > 0) {
    setState(f, 'jump'); // airborne move ran out: keep falling
  } else {
    setState(f, 'idle');
    groundLocomotion(w, f);
  }
}
