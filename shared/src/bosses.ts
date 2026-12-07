import { createAiState, BOT_PROFILES } from './bot';
import { applyFrame, startMove } from './fighter';
import { validateCharacter, type CharacterDef, type Result, type RigDef, type SummonSpec } from './schema';
import { spawnFighter, type Fighter, type World } from './world';

/**
 * Campaign bosses (docs/specs/bosses.md): data/bosses/<id>.json holds a base kit plus `phaseKits`, overlays that become
 * one full CharacterDef per phase (`malcor@2`, ...). A boss changes phase by swapping `f.def` for the phase def, so a
 * snapshot (which stores fighters by def id) carries the phase with no extra state but `Fighter.phase`.
 */

/** Overlay for one phase: replaces or adds moves, commands, projectiles and stats on top of the base kit. */
export interface PhaseKit {
  name?: string;
  moves?: CharacterDef['moves'];
  commands?: CharacterDef['commands'];
  projectiles?: CharacterDef['projectiles'];
  stats?: Partial<CharacterDef['stats']>;
}

/** The base id of a boss phase def (`malcor@2` -> `malcor`); other ids are returned as they are. */
export const baseDefId = (id: string): string => id.split('@')[0]!;

/**
 * Validate a boss file: the base kit, then each phase def (base + overlay). Returns the base def first, then every
 * phase def, all with `boss: true` and the same `phases` list. Every phase must name a kit, its `transition` must be a
 * move of that phase def, and every base move must survive into each phase (overlays only add or replace).
 */
export function validateBoss(json: unknown, rig: RigDef): Result<CharacterDef[]> {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return { ok: false, errors: ['boss: expected object'] };
  const { phaseKits, ...rest } = json as Record<string, unknown> & { phaseKits?: Record<string, PhaseKit> };
  const base = validateCharacter({ ...rest, boss: true }, rig);
  if (!base.ok) return base;
  const errors: string[] = [];
  const kits = phaseKits ?? {};
  const phases = base.value.phases ?? [];
  const id = base.value.id;
  const out: CharacterDef[] = [base.value];
  for (const [i, ph] of phases.entries()) {
    const kit = kits[ph.def];
    if (!ph.def.startsWith(`${id}@`)) { errors.push(`phases[${i}].def: expected "${id}@<n>", got "${ph.def}"`); continue; }
    if (!kit) { errors.push(`phases[${i}].def: no phaseKits entry "${ph.def}"`); continue; }
    const merged = {
      ...rest, boss: true, id: ph.def, name: kit.name ?? base.value.name,
      stats: { ...(rest.stats as object), ...kit.stats },
      moves: { ...(rest.moves as object), ...kit.moves },
      commands: { ...(rest.commands as object), ...kit.commands },
      projectiles: { ...(rest.projectiles as object | undefined), ...kit.projectiles },
    };
    const r = validateCharacter(merged, rig);
    if (!r.ok) { errors.push(...r.errors.map((e) => `${ph.def}: ${e}`)); continue; }
    if (!(ph.transition in r.value.moves)) errors.push(`phases[${i}].transition: unknown move "${ph.transition}" in ${ph.def}`);
    out.push(r.value);
  }
  for (const k of Object.keys(kits)) if (!phases.some((p) => p.def === k)) errors.push(`phaseKits.${k}: no phase uses it`);
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

/** States a boss may not change phase in: it waits until it is free, so a transition never cuts into a player's combo. */
const BUSY = new Set(['ko', 'hurt', 'fall', 'lying', 'getUp', 'held']);

/** Per tick: a boss below its next phase's HP threshold (and free to act) becomes that phase's def and plays its roar. */
export function updatePhases(w: World): void {
  for (const f of w.fighters) {
    const phases = f.def.phases;
    if (!phases || f.phase >= phases.length || f.hp <= 0 || f.hitstop > 0 || BUSY.has(f.state)) continue;
    const frac = f.hp / f.def.stats.hp;
    let next = f.phase;
    while (next < phases.length && frac < phases[next]!.below) next++;
    if (next === f.phase) continue;
    const ph = phases[next - 1]!;
    const def = w.defs[ph.def];
    if (!def) continue;
    f.def = def;
    f.phase = next;
    // like the command path: the roar's first frame fires its effects (armour, haste) on entry
    if (f.grabbedId === null) { startMove(f, ph.transition); applyFrame(w, f); }
    w.events.push({ type: 'phase', id: f.id, phase: next });
  }
}

/** A respawning boss starts again from its first phase. */
export function resetPhase(w: World, f: Fighter): void {
  if (f.phase === 0) return;
  const def = w.defs[baseDefId(f.def.id)];
  if (def) f.def = def;
  f.phase = 0;
}

/** A summon frame: `count` AI fighters of `s.def` join the owner's team beside it (up to `s.max` alive), for `s.ttl` ticks. */
export function summonAllies(w: World, owner: Fighter, s: SummonSpec): void {
  const def = w.defs[s.def];
  if (!def) return;
  const alive = w.fighters.filter((g) => g.summonedBy === owner.id && g.def.id === s.def && g.state !== 'ko').length;
  const n = Math.min(s.count, s.max - alive);
  const profile = w.campaign?.profiles[s.def] ?? BOT_PROFILES.normal;
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = Math.min(Math.max(owner.x + side * (60 + 20 * i), 20), w.stage.width - 20);
    const seed = (Math.imul(w.tick + 1, 2654435761) ^ (owner.id * 97 + i * 7919)) >>> 0;
    const g = spawnFighter(w, def, owner.team, x, owner.z, 1, createAiState(seed, profile));
    g.facing = owner.facing;
    g.summonedBy = owner.id;
    g.expiresAt = w.tick + s.ttl;
    w.events.push({ type: 'summon', id: g.id, by: owner.id });
  }
}
