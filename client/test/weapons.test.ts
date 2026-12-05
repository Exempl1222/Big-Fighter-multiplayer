import { describe, it, expect } from 'vitest';
import { ITEM_MOVES, addFighter, createWorld, type Fighter } from '@bf/shared';
import { REGISTRY, loadStage } from '../src/gameData';
import { RIG } from '../src/roster';
import { fighterPose } from '../src/render/pose';
import { swooshFor } from '../src/render/elementFx';
import { moveSoundKind } from '../src/audio/sounds';

/** Kael mid-swing of a generic item move (a picked-up weapon), on its hitbox frame. */
const swinging = (move: string): Fighter => {
  const w = createWorld(loadStage(), 1);
  const f = addFighter(w, REGISTRY.kael!, 0, 0);
  f.state = 'move'; f.moveId = move; f.frameTick = 0;
  f.frameIndex = ITEM_MOVES[move]!.frames.findIndex((fr) => fr.hitbox);
  return f;
};

describe('picked-up weapon swings (item:* moves) are animated', () => {
  const weaponMoves = Object.keys(ITEM_MOVES).filter((id) => ITEM_MOVES[id]!.frames.some((fr) => fr.hitbox));

  it('draw their own poses, not the idle pose (they are not in the character\'s move list)', () => {
    expect(weaponMoves.length).toBeGreaterThan(0);
    for (const id of weaponMoves) {
      const f = swinging(id);
      expect(f.def.moves[id], id).toBeUndefined();
      expect(fighterPose(RIG, f), id).not.toEqual(RIG.poses.idle);
    }
  });

  it('show a steel swing arc over the hitbox and play a swing sound', () => {
    for (const id of weaponMoves) {
      const s = swooshFor(swinging(id));
      expect(s, id).not.toBeNull();
      expect(s!.shape).toBe('crescent');
      expect(moveSoundKind(REGISTRY.kael!, id), id).toBe('swing');
    }
  });
});
