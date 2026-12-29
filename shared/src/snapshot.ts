import { InputBuffer, type InputBufferState } from './input';
import type { Helper } from './helpers';
import type { Projectile } from './projectiles';
import { createRng } from './rng';
import type { CharacterDef, StageDef } from './schema';
import type { MatchResult } from './arena';
import type { ArenaRules } from './rules';
import type { CampaignState } from './campaign';
import type { Fighter, Item, World } from './world';

export type CharacterRegistry = Record<string, CharacterDef>;

export interface WorldSnapshot {
  v: 2; tick: number; stageId: string; rngState: number; nextId: number; over: boolean; rules: ArenaRules; result: MatchResult | null;
  campaign: CampaignState | null;
  fighters: (Omit<Fighter, 'def' | 'input'> & { defId: string; input: InputBufferState })[];
  items: Item[]; projectiles: Omit<Projectile, 'def'>[]; helpers: Helper[];
}

/** Deep copy via JSON (every field is a number, string, boolean, null, or plain array/object of those). */
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** JSON-safe deep copy of everything that drives the sim. Events are not included. */
export function snapshotWorld(w: World): WorldSnapshot {
  return {
    v: 2, tick: w.tick, stageId: w.stage.id, rngState: w.rng.state(), nextId: w.nextId, over: w.over, rules: { ...w.rules }, result: clone(w.result), campaign: clone(w.campaign),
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
    const def = fighters[sp.defFrom]?.def.projectiles?.[sp.defKey];
    if (!def) throw new Error(`projectile ${sp.defKey} has no def on fighter ${sp.defFrom}`);
    return { ...sp, def };
  });
  return {
    tick: c.tick, stage, fighters, items: c.items, projectiles, helpers: c.helpers, nextId: c.nextId,
    rng: createRng(c.rngState), events: [], over: c.over, rules: c.rules, result: c.result,
    campaign: c.campaign ?? null, defs: registry,
  };
}

/** FNV-1a 32-bit over the UTF-16 code units of a string. */
export function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** FNV-1a over the snapshot JSON (all ASCII in practice). */
export function checksumWorld(w: World): number {
  return fnv1a(JSON.stringify(snapshotWorld(w)));
}

/** JSON with object keys sorted at every depth (array order is kept), so equal data hashes equal whatever the key order. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (typeof v === 'object' && v !== null) {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/**
 * Version of the simulation code. Raise it by 1 whenever a change in shared/src makes the same inputs play out differently:
 * a page left open on the old code is then told to reload instead of drifting away from the server. server/test/simVersion.test.ts fails when it is forgotten.
 */
export const SIM_VERSION = 2;

/** Hash of the simulation version, every character and every stage (order-independent): client and server must agree on all of them, since any
 *  stage can be picked in a lobby. `extra`: other match data (campaign NPCs and script). */
export function dataVersion(registry: CharacterRegistry, stages: readonly StageDef[], extra?: unknown): number {
  return fnv1a(canonical({ sim: SIM_VERSION, registry, stages: [...stages].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)), extra }));
}

/** Shown to the player when client and server data differ (join/create is refused). */
export const DATA_MISMATCH_MESSAGE = 'This page and the game server run different versions - reload the page, or try again in a minute';
