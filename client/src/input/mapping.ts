import { Button, type InputFrame } from '@bf/shared';

export type KeyMap = Record<'up' | 'down' | 'left' | 'right' | 'attack' | 'jump' | 'defend', string>; // KeyboardEvent.code

export const P1_KEYS: KeyMap = {
  up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', attack: 'KeyJ', jump: 'KeyK', defend: 'KeyL',
};
export const P2_KEYS: KeyMap = {
  up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', attack: 'Comma', jump: 'Period', defend: 'Slash',
};

const BITS: Record<keyof KeyMap, number> = {
  up: Button.Up, down: Button.Down, left: Button.Left, right: Button.Right,
  attack: Button.Attack, jump: Button.Jump, defend: Button.Defend,
};

export function keysToFrame(down: ReadonlySet<string>, map: KeyMap): InputFrame {
  let f = 0;
  for (const k of Object.keys(BITS) as (keyof KeyMap)[]) if (down.has(map[k])) f |= BITS[k];
  return f;
}

const DEADZONE = 0.4;

export function padToFrame(pad: {
  left: boolean; right: boolean; up: boolean; down: boolean;
  a: boolean; b: boolean; x: boolean; stickX: number; stickY: number;
}): InputFrame {
  let f = 0;
  if (pad.left || pad.stickX < -DEADZONE) f |= Button.Left;
  if (pad.right || pad.stickX > DEADZONE) f |= Button.Right;
  if (pad.up || pad.stickY < -DEADZONE) f |= Button.Up;
  if (pad.down || pad.stickY > DEADZONE) f |= Button.Down;
  if (pad.a) f |= Button.Jump;
  if (pad.x) f |= Button.Attack;
  if (pad.b) f |= Button.Defend;
  return f;
}

/**
 * Held keys plus keys pressed since the last read. A tap (down and up between two 33ms sim ticks)
 * is still seen by the next read() exactly once. Each key map (player) tracks its own last read,
 * so reading one player never swallows another player's tap.
 */
export class KeyLatch {
  private readonly held = new Set<string>();
  private readonly pressSeq = new Map<string, number>(); // code -> sequence number of its latest fresh press
  private readonly readSeq = new Map<KeyMap, number>(); // map -> sequence number it has consumed up to
  private seq = 0;
  private floor = 0; // presses at or below this were dropped by clear()

  keyDown(code: string, repeat: boolean): void {
    if (!repeat) this.pressSeq.set(code, ++this.seq);
    this.held.add(code);
  }

  keyUp(code: string): void {
    this.held.delete(code);
  }

  clear(): void {
    this.held.clear();
    this.floor = this.seq;
  }

  isDown(code: string): boolean {
    return this.held.has(code);
  }

  read(map: KeyMap): InputFrame {
    const since = Math.max(this.readSeq.get(map) ?? 0, this.floor);
    const fresh = new Set<string>();
    for (const [code, n] of this.pressSeq) if (n > since) fresh.add(code);
    this.readSeq.set(map, this.seq);
    return keysToFrame(this.held, map) | keysToFrame(fresh, map);
  }
}
