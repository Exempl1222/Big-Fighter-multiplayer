import { InputBuffer, type InputBufferState } from './input';
import type { Helper } from './helpers';
import type { Projectile } from './projectiles';
import { createRng } from './rng';
import type { CharacterDef, StageDef } from './schema';
import type { Fighter, Item, World } from './world';

export type CharacterRegistry = Record<string, CharacterDef>;

export interface WorldSnapshot {
  v: 1; tick: number; stageId: string; rngState: number; nextId: number; over: boolean;
  fighters: (Omit<Fighter, 'def' | 'input'> & { defId: string; input: InputBufferState })[];
  items: Item[]; projectiles: Omit<Projectile, 'def'>[]; helpers: Helper[];
}

/** Deep copy via JSON (every field is a number, string, boolean, null, or plain array/object of those). */
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** JSON-safe deep copy of everything that drives the sim. Events are not included. */
export function snapshotWorld(w: World): WorldSnapshot {
  return {
    v: 1, tick: w.tick, stageId: w.stage.id, rngState: w.rng.state(), nextId: w.nextId, over: w.over,
    fighters: w.fighters.map((f) => {
      const { def, input, ...rest } = f;
      return { ...clone(rest), defId: def.id, input: input.toJSON() };
    }),
    items: clone(w.items),
    projectiles: w.projectiles.map((p) => {
      const { def: _def, ...rest } = p;
      return clone(rest);
    }),
    helpers: clone(w.helpers),
  };
}

/** Rebuild a live World from a snapshot; defs come from `registry` (by id), the stage is supplied. events = []. */
export function restoreWorld(s: WorldSnapshot, stage: StageDef, registry: CharacterRegistry): World {
  const c = clone(s);
  const fighters: Fighter[] = c.fighters.map((sf) => {
    const { defId, input, ...rest } = sf;
    const def = registry[defId];
    if (!def) throw new Error(`unknown character ${defId}`);
    return { ...rest, def, input: InputBuffer.fromJSON(input) };
  });
  const projectiles: Projectile[] = c.projectiles.map((sp) => {
    const owner = fighters[sp.ownerId];
    const def = owner?.def.projectiles?.[sp.defKey];
    if (!def) throw new Error(`projectile ${sp.defKey} has no def on owner ${sp.ownerId}`);
    return { ...sp, def };
  });
  return {
    tick: c.tick, stage, fighters, items: c.items, projectiles, helpers: c.helpers, nextId: c.nextId,
    rng: createRng(c.rngState), events: [], over: c.over,
  };
}

/** FNV-1a 32-bit over the UTF-16 code units of the snapshot JSON (all ASCII in practice). */
export function checksumWorld(w: World): number {
  const str = JSON.stringify(snapshotWorld(w));
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
