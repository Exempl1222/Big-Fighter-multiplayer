import { dataVersion, validateStage, type CharacterRegistry, type StageDef } from '@bf/shared';
import stageJson from '../../data/stages/training-yard.json';
import { ROSTER } from './roster';

/** Every playable character by id (the client's copy of the server's registry). */
export const REGISTRY: CharacterRegistry = Object.fromEntries(ROSTER.map((c) => [c.id, c]));

export function loadStage(): StageDef {
  const r = validateStage(stageJson);
  if (!r.ok) throw new Error(`invalid stage: ${r.errors.join('; ')}`);
  return r.value;
}

/** Hash of this build's character + stage data. Sent when creating/joining a room; the server refuses a different one. */
export const clientDataVersion = (): number => dataVersion(REGISTRY, loadStage());
