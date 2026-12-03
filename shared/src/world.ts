import { MP_MAX, MP_REGEN_PER_TICK } from './constants';
import { InputBuffer, type InputFrame } from './input';
import { createRng, type Rng } from './rng';
import type { CharacterDef, StageDef } from './schema';
import { resolveHits } from './combat';
import { updateFighter } from './fighter';
import { updateItems } from './items';

export type StateId =
  | 'idle' | 'walk' | 'run' | 'jump' | 'move' | 'defend' | 'hurt' | 'fall' | 'lying' | 'getUp' | 'ko';

export interface Fighter {
  id: number; def: CharacterDef; team: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; facing: 1 | -1;
  hp: number; mp: number; fall: number; /** remaining hitstun ticks while in 'hurt' */ stun: number; state: StateId; stateTick: number;
  moveId: string | null; frameIndex: number; frameTick: number; chainQueued: boolean;
  /** true once this jump's single air attack has been used; reset on each new jump */ airAttackUsed: boolean;
  hitTargets: number[]; heldItemId: number | null; input: InputBuffer;
}

export interface Item {
  id: number; kind: 'crate'; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  heldBy: number | null; thrownBy: number | null;
}

export type SimEvent =
  | { type: 'hit'; attacker: number; target: number; damage: number; defended: boolean }
  | { type: 'ko'; id: number } | { type: 'draw' } | { type: 'win'; team: number };

export interface World {
  tick: number; stage: StageDef;
  /** Invariant: fighters[i].id === i and items[i].id === i. Never splice; Phase 2 must keep this or switch to id lookup. */
  fighters: Fighter[]; items: Item[];
  rng: Rng; events: SimEvent[]; over: boolean;
}

export function createWorld(stage: StageDef, seed: number): World {
  const items: Item[] = stage.crates.map((c, i) => ({
    id: i, kind: 'crate', x: c.x, y: 0, z: c.z, vx: 0, vy: 0, vz: 0, heldBy: null, thrownBy: null,
  }));
  return { tick: 0, stage, fighters: [], items, rng: createRng(seed), events: [], over: false };
}

export function addFighter(w: World, def: CharacterDef, team: number, spawnIndex: number): Fighter {
  const spawn = w.stage.spawns[spawnIndex];
  if (!spawn) throw new Error(`no spawn ${spawnIndex}`);
  const f: Fighter = {
    id: w.fighters.length, def, team,
    x: spawn.x, y: 0, z: spawn.z, vx: 0, vy: 0, vz: 0,
    facing: spawn.x < w.stage.width / 2 ? 1 : -1,
    hp: def.stats.hp, mp: MP_MAX, fall: 0, stun: 0, state: 'idle', stateTick: 0,
    moveId: null, frameIndex: 0, frameTick: 0, chainQueued: false, airAttackUsed: false,
    hitTargets: [], heldItemId: null, input: new InputBuffer(),
  };
  w.fighters.push(f);
  return f;
}

/** Advance one tick. Phases: inputs, per-fighter update, (items, combat: later tasks), clamp/bookkeeping. */
export function step(w: World, inputs: Record<number, InputFrame>): void {
  w.events = [];

  // Phase 1: read inputs
  for (const f of w.fighters) f.input.push(inputs[f.id] ?? 0);

  // Phase 2: per-fighter update
  for (const f of w.fighters) updateFighter(w, f);

  // Phase 3: items, then combat
  updateItems(w);
  resolveHits(w);

  // Phase 4: clamp and bookkeeping
  for (const f of w.fighters) {
    f.x = Math.min(Math.max(f.x, 0), w.stage.width);
    f.z = Math.min(Math.max(f.z, 0), w.stage.depth);
    f.mp = Math.min(MP_MAX, f.mp + MP_REGEN_PER_TICK);
  }
  w.tick++;
}
