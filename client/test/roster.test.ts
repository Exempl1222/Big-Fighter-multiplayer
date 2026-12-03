import { describe, it, expect } from 'vitest';
import { ROSTER, ARCHETYPES, RIG, rosterIndex } from '../src/roster';

const ORDER = ['kael', 'brakka', 'morrow', 'vesh', 'tide', 'pyra', 'sable', 'wren', 'rook', 'echo'];

describe('roster', () => {
  it('has all 10 validated fighters in docs/ROSTER.md order', () => {
    expect(ROSTER.map((c) => c.id)).toEqual(ORDER);
    expect(RIG.poses['idle']).toBeDefined();
  });
  it('names an archetype for each fighter', () => {
    expect(ARCHETYPES).toEqual(['All-rounder', 'Grappler', 'Mage', 'Rushdown', 'Control', 'Burst', 'Swordsman', 'Archer', 'Summoner', 'Mimic']);
  });
  it('looks up indices by id, -1 when unknown', () => {
    expect(rosterIndex('echo')).toBe(9);
    expect(rosterIndex('nobody')).toBe(-1);
    expect(rosterIndex(null)).toBe(-1);
  });
});
