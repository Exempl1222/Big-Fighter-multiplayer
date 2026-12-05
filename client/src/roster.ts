import { validateCharacter, validateRig, type CharacterDef, type RigDef } from '@bf/shared';
import rigJson from '../../data/rigs/humanoid.json';
import kael from '../../data/characters/kael.json';
import brakka from '../../data/characters/brakka.json';
import morrow from '../../data/characters/morrow.json';
import vesh from '../../data/characters/vesh.json';
import tide from '../../data/characters/tide.json';
import pyra from '../../data/characters/pyra.json';
import sable from '../../data/characters/sable.json';
import wren from '../../data/characters/wren.json';
import rook from '../../data/characters/rook.json';
import echo from '../../data/characters/echo.json';

function load<T>(res: { ok: true; value: T } | { ok: false; errors: string[] }, what: string): T {
  if (!res.ok) throw new Error(`invalid ${what}: ${res.errors.join('; ')}`);
  return res.value;
}

/** The shared rig, validated once. */
export const RIG: RigDef = load(validateRig(rigJson), 'rig');

/** Fighters in docs/ROSTER.md table order, validated once at module load. */
export const ROSTER: CharacterDef[] = [kael, brakka, morrow, vesh, tide, pyra, sable, wren, rook, echo].map((j) =>
  load(validateCharacter(j, RIG), `character ${(j as { id: string }).id}`),
);

/** Archetype labels (docs/ROSTER.md §1), index-aligned with ROSTER. */
export const ARCHETYPES: readonly string[] = [
  'All-rounder', 'Grappler', 'Mage', 'Rushdown', 'Control', 'Burst', 'Swordsman', 'Archer', 'Summoner', 'Mimic',
];

export function rosterIndex(id: string | null): number {
  return ROSTER.findIndex((c) => c.id === id);
}

// Campaign enemies (data/npcs): never in character select, only spawned by the campaign director.
const npcJson = import.meta.glob<unknown>('../../data/npcs/*.json', { eager: true, import: 'default' });

/** Campaign NPC characters, by id order. */
export const NPCS: CharacterDef[] = Object.values(npcJson)
  .map((j) => load(validateCharacter(j, RIG), `npc ${(j as { id: string }).id}`))
  .sort((a, b) => a.id.localeCompare(b.id));
