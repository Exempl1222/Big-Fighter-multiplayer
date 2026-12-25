import { COMMAND_WINDOW_TICKS, FALL_DECAY_PER_TICK, GRAVITY, LYING_TICKS } from './constants';
import { Button } from './input';
import type { Hitbox, MoveBranch, MoveDef, MoveFrame } from './schema';
import { ITEM_SPECS, drink, dropItem, heldItem, isHeavy, isWeapon, knockLoose, nearbyPickable, pickUp } from './items';
import { moveOf, weaponMove } from './moves';
import { summonHero } from './summon';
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
  return moveOf(f, f.moveId)?.frames[f.frameIndex] ?? null;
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
  return moveOf(f, roll) ? roll : 'getUp';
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
      if (airStep(f)) {
        setState(f, 'lying');
        f.juggle = 0; // landed: the juggle count starts over
        if (f.landingShock) f.landingShock.landed = true; // combat fires it this tick, then clears it
      }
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
  if (f.y <= 0 && f.state !== 'jump') f.airJumpsLeft = f.def.stats.airJumps ?? 0; // back on the ground: air jumps refill
  if (f.state === prev) f.stateTick++;
}

/**
 * Entering stun: cancel move/charge, drop the crate and go to `hurt` (airborne fighters fall instead).
 * Fallen, lying and KO'd fighters are left alone. Returns true when the fighter is held in place this tick.
 */
export function enterStun(w: World, f: Fighter): boolean {
  if (f.state === 'fall' || f.state === 'ko') return false;
  if (f.state === 'lying') return true;
  f.moveId = null; f.chainQueued = false; f.chainBranch = null; f.chargeTicks = 0;
  // only falling loses the held item; a stun on the ground keeps it in hand
  if (f.y > 0 || f.vy > 0) { knockLoose(w, f, -f.facing); setState(f, 'fall'); f.vx = 0; f.vz = 0; return false; }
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

  // Defend+Attack with a weapon in hand throws it flat across the field
  if (input.held(Button.Defend) && input.pressed(Button.Attack) && isWeapon(heldItem(w, f))) {
    startMove(f, 'item:toss');
    applyFrame(w, f);
    return;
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
    f.airJumpsLeft = def.stats.airJumps ?? 0;
    setState(f, 'jump');
    return;
  }

  if (input.pressed(Button.Attack)) {
    // Holding a throwable: attack throws it. Holding a weapon: the generic weapon attacks. Otherwise an item in reach is
    // picked up (drinks are drunk and scrolls read on the spot) in place of attack1.
    let moveId = f.state === 'run' ? 'runAttack' : 'attack1';
    const held = heldItem(w, f);
    // Attack out of a run with a weapon in hand throws it (the way to get rid of one); standing, Attack swings it
    if (held) moveId = isWeapon(held) && f.state === 'run' ? 'item:runToss' : weaponMove(held.kind, 'attack1') ?? 'throw';
    else {
      const item = f.id < 0 ? null : nearbyPickable(w, f); // clones (negative ids) never pick up items
      const rush = f.state === 'run' && !item ? runSpecialCost(f) : null;
      if (rush !== null) { f.mp -= rush; moveId = def.runSpecial!; } // e.g. Avalanche Rush: the run's Attack becomes a cheaper grab
      else if (item) {
        const use = ITEM_SPECS[item.kind].use;
        if (use === 'drink') { drink(f, item); moveId = 'item:drink'; }
        else if (use === 'read') { item.gone = true; moveId = 'item:read'; summonHero(w, f); }
        else { pickUp(f, item); moveId = 'pick'; }
        w.events.push({ type: 'item', id: f.id, kind: item.kind, action: use === 'drink' ? 'drink' : use === 'read' ? 'read' : 'pick' });
      }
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

  // a crate or barrel overhead is too heavy to run with: the double tap just walks
  if (!isHeavy(heldItem(w, f)) && (input.doubleTapped(Button.Left) || input.doubleTapped(Button.Right))) {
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

/** MP cost of the fighter's run special when it can fire now (has one, enough MP, not silenced), else null. */
function runSpecialCost(f: Fighter): number | null {
  const id = f.def.runSpecial;
  const move = id === undefined ? undefined : f.def.moves[id];
  if (!move || hasStatus(f, 'silence')) return null;
  const cost = move.mpCost ?? 0;
  return f.mp >= cost ? cost : null;
}

function jumping(w: World, f: Fighter): void {
  if (!f.airAttackUsed && f.input.pressed(Button.Attack)) {
    const { vx, vz } = f; // airborne moves keep their momentum
    f.airAttackUsed = true; // one air attack per jump
    const held = heldItem(w, f);
    // weapon in hand: its air swing. Anything else in hand is thrown, as on the ground
    startMove(f, held ? weaponMove(held.kind, 'jumpAttack') ?? 'throw' : 'jumpAttack');
    f.vx = vx; f.vz = vz;
    applyFrame(w, f);
    return;
  }
  if (f.airJumpsLeft > 0 && f.input.pressed(Button.Jump)) { airJump(w, f); return; }
  if (airStep(f)) setState(f, 'idle');
}

/** Air jump (Tempest Step): a fresh, slightly lower jump steered by the held direction; the air attack is back. */
const AIR_JUMP_VY = 0.85;
function airJump(w: World, f: Fighter): void {
  const dx = (f.input.held(Button.Right) ? 1 : 0) - (f.input.held(Button.Left) ? 1 : 0);
  f.airJumpsLeft--;
  f.vy = AIR_JUMP_VY * f.def.stats.jumpVy;
  f.vx = dx * f.def.stats.walkX * speedMult(f);
  f.vz = 0;
  if (dx !== 0) f.facing = dx > 0 ? 1 : -1;
  f.airAttackUsed = false;
  f.stateTick = 0;
  w.events.push({ type: 'airJump', id: f.id, x: f.x, y: f.y, z: f.z });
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
  f.moveSeq++;
  f.frameIndex = 0;
  f.frameTick = 0;
  f.chainQueued = false;
  f.chainBranch = null;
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
    return !!p && !p.stationary && !p.target && p.speed > 0; // a floor trap (speed 0) does not repeat
  });
  if (!travels) return null;
  return commandButton(f, moveId);
}

/** The last button (A or J) of the command that starts `moveId`, or null when no command maps to it. */
export function commandButton(f: Fighter, moveId: string): number | null {
  for (const [cmd, target] of Object.entries(f.def.commands)) {
    if (target === moveId) return cmd.endsWith('J') ? Button.Jump : Button.Attack;
  }
  return null;
}

/** How far the current move's charge got: chargeTicks / the move's charge.maxTicks, 0..1 (0 without a charge frame). */
export function chargeFraction(f: Fighter): number {
  const frames = f.moveId === null ? undefined : moveOf(f, f.moveId)?.frames;
  const max = frames?.find((fr) => fr.charge)?.charge?.maxTicks ?? 0;
  return max > 0 ? Math.min(1, f.chargeTicks / max) : 0;
}

/** A hitbox with `chargeScale` takes its width and damage from the move's charge; others are returned as they are. */
export function chargedHitbox(f: Fighter, hb: Hitbox): Hitbox {
  const cs = hb.chargeScale;
  if (!cs) return hb;
  const t = chargeFraction(f);
  return { ...hb, w: Math.round(cs.w[0] + (cs.w[1] - cs.w[0]) * t), damage: Math.round(cs.damage[0] + (cs.damage[1] - cs.damage[0]) * t) };
}

/** Attack queues a chain; a projectile special instead queues a repeat on its command's last button (A or J). */
export function queueButton(f: Fighter): number {
  const move = f.moveId === null ? undefined : f.def.moves[f.moveId];
  return (move && f.moveId !== null && repeatButton(f, f.moveId, move)) || Button.Attack;
}

/**
 * The chain press: Attack (or a projectile special's repeat button, see queueButton) during a move queues its chain. An
 * Attack press also records the directional branch held at this tick (H2), or null when none of the move's branches is
 * held; the last press wins. With several branch directions held, the first in the move's `branches` list wins.
 */
export function queueChain(f: Fighter, button: number = queueButton(f)): void {
  if (f.state !== 'move' || !f.input.pressed(button)) return;
  f.chainQueued = true;
  const branches = button === Button.Attack && f.moveId !== null ? moveOf(f, f.moveId)?.branches : undefined;
  if (branches) f.chainBranch = heldBranch(f, branches);
}

function heldBranch(f: Fighter, branches: MoveBranch[]): string | null {
  const dx = (f.input.held(Button.Right) ? 1 : 0) - (f.input.held(Button.Left) ? 1 : 0);
  for (const b of branches) {
    if (b.dir === 'up' ? f.input.held(Button.Up) : b.dir === 'down' ? f.input.held(Button.Down) : dx === f.facing) return b.to;
  }
  return null;
}

/** Leave the current move for a ground jump (steered by the held direction), with the air jump and air attack refreshed. */
function jumpOutOfMove(f: Fighter): void {
  const dx = (f.input.held(Button.Right) ? 1 : 0) - (f.input.held(Button.Left) ? 1 : 0);
  f.moveId = null; f.chainQueued = false; f.chainBranch = null;
  f.vx = dx * f.def.stats.walkX * speedMult(f);
  f.vz = 0;
  f.vy = f.def.stats.jumpVy;
  f.airAttackUsed = false;
  f.airJumpsLeft = f.def.stats.airJumps ?? 0;
  setState(f, 'jump');
}

/**
 * Cancel window (H1): from the move's `cancel.from` frame on, a matched special command cancels the move into its special
 * once the move has connected (hitTargets not empty; blocked hits count), paying MP as usual. Inside the window the command
 * is always matched, so its presses are consumed even when the cancel fails (whiff, a target outside `into`, silence, low
 * MP, an unmet requirement) and the move carries on, like an unmapped command. Returns true when the move was cancelled.
 */
export function tryCancel(w: World, f: Fighter): boolean {
  if (f.state !== 'move' || f.moveId === null) return false;
  const move = moveOf(f, f.moveId);
  // wind-up jump out (a feint): before the move's first active frame a Jump press on the ground leaves it; the MP is not refunded
  if (move?.jumpOut && f.frameIndex < move.jumpOut.until && f.y <= 0 && f.input.pressed(Button.Jump)) {
    jumpOutOfMove(f);
    return true;
  }
  const c = move?.cancel;
  if (!c || f.frameIndex < c.from) return false;
  // jump cancel: once the move connected, a Jump press on the ground leaves the move for a jump (the chase after a launcher)
  if (c.jump && f.hitTargets.length > 0 && f.y <= 0 && f.input.pressed(Button.Jump)) {
    jumpOutOfMove(f);
    return true;
  }
  const cmd = f.input.matchCommand(f.facing);
  if (cmd === null) return false;
  const target = f.def.commands[cmd];
  const special = target === undefined ? undefined : f.def.moves[target];
  if (target === undefined || !special || f.hitTargets.length === 0 || (c.into && !c.into.includes(target))
    || hasStatus(f, 'silence') || f.mp < (special.mpCost ?? 0) || !requirementMet(w, f, special)) return false;
  f.mp -= special.mpCost ?? 0;
  startMove(f, target);
  applyFrame(w, f);
  return true;
}

function updateMove(w: World, f: Fighter): void {
  const move = f.moveId === null ? undefined : moveOf(f, f.moveId);
  if (!move) { endMove(w, f, null); return; }
  if (tryCancel(w, f)) return; // before the frame advances: the basic's remaining frames never play
  queueChain(f);
  const cur = move.frames[f.frameIndex]!;
  // a charge frame holds while the command's last button (A or J; Attack for moves no command starts) stays down
  if (cur.charge && f.state === 'move' && f.chargeTicks < cur.charge.maxTicks && f.moveId !== null
    && f.input.held(commandButton(f, f.moveId) ?? Button.Attack)) {
    f.chargeTicks++; // frame effects already fired on entry
    applyFrame(w, f, true);
    return;
  }
  f.frameTick++;
  if (hasStatus(f, 'haste') && f.activeTicks % 2 === 0) f.frameTick++; // haste: frames run 1.5x (an extra tick every other active tick)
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
  if (move && moveId !== null && f.chainQueued && f.state === 'move' && canRepeat(w, f, moveId, move)) {
    // projectile special repeated by tapping its last button: costs MP again, stops when MP runs out
    f.mp -= move.mpCost ?? 0;
    startMove(f, moveId);
    applyFrame(w, f);
    return;
  }
  // a queued directional branch wins over the chain, and works on a move without one
  const target = (f.chainQueued && (f.chainBranch ?? move?.chain)) || move?.next;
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
