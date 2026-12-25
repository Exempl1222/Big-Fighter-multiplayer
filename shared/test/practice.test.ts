import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  addFighter, blockingDummyInput, botInput, Button, CLASSIC_RULES, createBotMind, createRng, createWorld, MP_MAX, PRACTICE_REFILL_TICKS,
  step, validateCharacter, validateRig, validateRules, validateStage, type World,
} from '../src';

const load = (rel: string) => JSON.parse(readFileSync(new URL(`../../data/${rel}`, import.meta.url), 'utf8'));
const ok = <T>(r: { ok: true; value: T } | { ok: false; errors: string[] }): T => { if (!r.ok) throw new Error(r.errors.join()); return r.value; };
const rig = ok(validateRig(load('rigs/humanoid.json')));
const kael = ok(validateCharacter(load('characters/kael.json'), rig));
const stage = { ...ok(validateStage(load('stages/training-yard.json'))), crates: [] };

function world(practice: boolean): World {
  const w = createWorld(stage, 1, { ...CLASSIC_RULES, practice });
  addFighter(w, kael, 0, 0); addFighter(w, kael, 1, 1);
  return w;
}

describe('practice rule', () => {
  it('a hard bot beating on a dummy never KOs it, and never ends the match', () => {
    const w = world(true), mind = createBotMind(createRng(1), 'hard');
    let low = Infinity, hits = 0;
    for (let t = 0; t < 1800; t++) {
      step(w, { 0: botInput(w, 0, mind) });
      hits += w.events.filter((e) => e.type === 'hit').length;
      expect(w.events.some((e) => e.type === 'ko')).toBe(false);
      low = Math.min(low, w.fighters[1]!.hp);
      expect(w.fighters[0]!.mp).toBe(MP_MAX);
    }
    expect(hits).toBeGreaterThan(20);
    expect(low).toBeGreaterThanOrEqual(1);
    expect(w.over).toBe(false);
  });
  it('health refills once nothing has touched it for a while; not in a normal match', () => {
    for (const practice of [true, false]) {
      const w = world(practice), max = kael.stats.hp;
      w.fighters[1]!.hp = 50;
      for (let t = 0; t < PRACTICE_REFILL_TICKS - 1; t++) step(w, {});
      expect(w.fighters[1]!.hp).toBe(50);
      for (let t = 0; t < 3; t++) step(w, {});
      expect(w.fighters[1]!.hp).toBe(practice ? max : 50);
    }
  });
  it('lobby rules cannot switch it on', () => {
    expect(validateRules({ practice: true }, ['training-yard'])).not.toHaveProperty('practice');
  });
});

describe('blocking dummy', () => {
  it.each([[-60, 'left'], [60, 'right']])('turns to a foe at %i px (%s) and blocks its attacks', (dx) => {
    for (const facing of [1, -1] as const) {
      const w = world(true), [foe, dummy] = [w.fighters[0]!, w.fighters[1]!];
      dummy.x = 800; dummy.facing = facing; foe.x = 800 + dx; foe.z = dummy.z; foe.facing = dx < 0 ? 1 : -1;
      const hits: boolean[] = [];
      for (let t = 0; t < 60; t++) {
        step(w, { 0: t > 15 && t % 8 === 0 ? Button.Attack : 0, 1: blockingDummyInput(w, 1) });
        for (const e of w.events) if (e.type === 'hit') hits.push(e.defended);
      }
      expect(hits.length).toBeGreaterThan(0);
      expect(hits.every(Boolean)).toBe(true);
    }
  });
});
