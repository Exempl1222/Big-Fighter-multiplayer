import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { BOT_PROFILES, createAiState, createWorld, spawnFighter, step, validateStage } from '../src';
import { testChar } from './fixtures';

const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const stageR = validateStage(load('../../data/stages/training-yard.json'));
if (!stageR.ok) throw new Error('stage invalid');

/** A bot standing on top of its foe against a stage wall, facing the wall (so "backing off" is blocked) used to walk into the wall forever. */
describe('bot wall pin', () => {
  for (const side of ['left', 'right'] as const) {
    it(`a bot pinned on its foe at the ${side} wall turns around and fights`, () => {
      const w = createWorld(stageR.value, 5);
      const x = side === 'left' ? 4 : stageR.value.width - 4;
      const bot = spawnFighter(w, testChar({ stats: { hp: 5000 } }), 0, x, 100, 1, createAiState(11, BOT_PROFILES.normal));
      const foe = spawnFighter(w, testChar({ stats: { hp: 5000 } }), 1, x, 100, 1);
      bot.facing = side === 'left' ? -1 : 1; // facing the wall, away from the foe's side
      let attacked = false;
      for (let i = 0; i < 120; i++) {
        foe.x = x; foe.z = 100; // the foe stays put
        step(w, {});
        if (bot.state === 'move') attacked = true;
      }
      expect(attacked).toBe(true);
    });
  }
});
