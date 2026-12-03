import { GRAVITY } from './constants';
import { Button } from './input';
import type { Fighter, StateId, World } from './world';

function setState(f: Fighter, s: StateId): void {
  if (f.state === s) return;
  f.state = s;
  f.stateTick = 0;
}

/** Per-tick update for one fighter. The input buffer already holds this tick's frame. */
export function updateFighter(w: World, f: Fighter): void {
  const prev = f.state;
  switch (f.state) {
    case 'idle': case 'walk': case 'run': case 'defend':
      groundLocomotion(f);
      break;
    case 'jump':
      airborne(f);
      break;
    default:
      break; // move/hurt/fall/lying/getUp/ko: later tasks
  }
  if (f.state === prev) f.stateTick++;
}

function groundLocomotion(f: Fighter): void {
  const { input, def } = f;
  const s = def.stats;
  const left = input.held(Button.Left), right = input.held(Button.Right);
  const up = input.held(Button.Up), down = input.held(Button.Down);
  const dx = (right ? 1 : 0) - (left ? 1 : 0);
  const dz = (down ? 1 : 0) - (up ? 1 : 0);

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
    setState(f, 'jump');
    return;
  }

  if (f.state === 'run') {
    if (dx !== 0 && dx !== f.facing) {
      setState(f, 'idle'); // opposite direction ends the run
      f.vx = 0;
    } else {
      f.vx = f.facing * s.runX;
      f.vz = dz * s.walkZ;
      f.x += f.vx;
      f.z += f.vz;
      return;
    }
  }

  if (input.doubleTapped(Button.Left) || input.doubleTapped(Button.Right)) {
    f.facing = input.doubleTapped(Button.Right) ? 1 : -1;
    setState(f, 'run');
    f.vx = f.facing * s.runX;
    f.vz = dz * s.walkZ;
    f.x += f.vx;
    f.z += f.vz;
    return;
  }

  if (dx !== 0) f.facing = dx > 0 ? 1 : -1;
  f.vx = dx * s.walkX;
  f.vz = dz * s.walkZ;
  f.x += f.vx;
  f.z += f.vz;
  setState(f, dx !== 0 || dz !== 0 ? 'walk' : 'idle');
}

function airborne(f: Fighter): void {
  f.x += f.vx;
  f.z += f.vz;
  f.y += f.vy;
  f.vy -= GRAVITY;
  if (f.y <= 0) {
    f.y = 0; f.vy = 0; f.vx = 0; f.vz = 0;
    setState(f, 'idle');
  }
}
