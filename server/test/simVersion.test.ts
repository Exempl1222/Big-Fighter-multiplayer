import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, SIM_VERSION, botInput, checksumWorld, createBotMind, createMatchWorld, createRng, matchRegistry, step, type MatchStart } from '@bf/shared';
import { loadGameData, stageById } from '../src/data';

/** What these fixed bot matches end as. Data changes alter them too (dataVersion covers those): then only refresh the numbers. */
const EXPECTED = { version: 3, checksums: [1285551374, 3583324398, 231219679] };

const TICKS = 900;
const data = loadGameData();

function play(start: MatchStart): number {
  const world = createMatchWorld(start, stageById(data, start.stageId), matchRegistry(start, data.registry, data.npcs, data.campaign), data.campaign);
  const minds = start.seats.map((s) => createBotMind(createRng(100 + s.seat), 'hard'));
  for (let t = 0; t < TICKS; t++) step(world, Object.fromEntries(start.seats.map((s) => [s.seat, botInput(world, s.seat, minds[s.seat]!)])));
  return checksumWorld(world);
}

describe('SIM_VERSION', () => {
  it('is raised when the same inputs play out differently', () => {
    const ids = Object.keys(data.registry).sort();
    const seats = (list: string[]) => list.map((defId, seat) => ({ seat, defId, team: seat }));
    const half = Math.ceil(ids.length / 2);
    const starts: MatchStart[] = [ids.slice(0, half), ids.slice(half)].map((list, i) => ({
      seed: 7 + i, stageId: 'training-yard', seats: seats(list), startTick: 0, rules: { ...DEFAULT_RULES },
    }));
    const stage = data.campaign.stages[0]!.stage;
    starts.push({ seed: 9, stageId: stage, seats: seats(['kael', 'brakka']).map((s) => ({ ...s, team: 0 })), startTick: 0, campaign: { stage: 0, difficulty: 'normal' } });
    const got = { version: SIM_VERSION, checksums: starts.map(play) };
    expect(got, `The simulation plays out differently. Changed code in shared/src? Raise SIM_VERSION (shared/src/snapshot.ts). Then set EXPECTED here to ${JSON.stringify(got)}`).toEqual(EXPECTED);
  });
});
