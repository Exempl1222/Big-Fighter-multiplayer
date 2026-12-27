import { describe, expect, it } from 'vitest';
import {
  ACTIONS, DEFAULT_BINDINGS, STORAGE_KEY, duplicates, keyLabel, loadBindings, moveKeys, parseBindings, rebind, saveBindings, type KVStore,
} from '../src/input/bindings';

const mem = (): KVStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
};

describe('bindings', () => {
  it('defaults have no duplicate keys', () => {
    expect(duplicates(DEFAULT_BINDINGS)).toEqual([]);
  });

  it('rebinding to a free key changes only that slot', () => {
    const b = rebind(DEFAULT_BINDINGS, 0, 'attack', 'KeyU');
    expect(b[0].attack).toBe('KeyU');
    expect(b[0].jump).toBe(DEFAULT_BINDINGS[0].jump);
    expect(b[1]).toEqual(DEFAULT_BINDINGS[1]);
    expect(DEFAULT_BINDINGS[0].attack).toBe('KeyJ'); // not mutated
  });

  it('rebinding to a used key swaps, within and across players', () => {
    const within = rebind(DEFAULT_BINDINGS, 0, 'attack', DEFAULT_BINDINGS[0].jump);
    expect(within[0].attack).toBe('KeyK');
    expect(within[0].jump).toBe('KeyJ');
    const across = rebind(DEFAULT_BINDINGS, 1, 'up', 'KeyW');
    expect(across[1].up).toBe('KeyW');
    expect(across[0].up).toBe('ArrowUp');
    expect(duplicates(across)).toEqual([]);
  });

  it('refuses reserved and junk codes', () => {
    expect(rebind(DEFAULT_BINDINGS, 0, 'up', 'Escape')).toBe(DEFAULT_BINDINGS);
    expect(rebind(DEFAULT_BINDINGS, 0, 'up', '')).toBe(DEFAULT_BINDINGS);
  });

  it('round-trips through storage', () => {
    const s = mem();
    const b = rebind(DEFAULT_BINDINGS, 1, 'defend', 'Numpad0');
    saveBindings(s, b);
    expect(s.data.has(STORAGE_KEY)).toBe(true);
    expect(loadBindings(s)).toEqual(b);
  });

  it('falls back to defaults for missing, malformed or clashing data', () => {
    expect(parseBindings(null)).toEqual(DEFAULT_BINDINGS);
    expect(parseBindings('{not json')).toEqual(DEFAULT_BINDINGS);
    const partial = parseBindings(JSON.stringify([{ up: 'KeyI', left: 42 }]));
    expect(partial[0].up).toBe('KeyI');
    expect(partial[0].left).toBe(DEFAULT_BINDINGS[0].left);
    expect(partial[1]).toEqual(DEFAULT_BINDINGS[1]);
    const clash = parseBindings(JSON.stringify([{ ...DEFAULT_BINDINGS[0], up: 'ArrowUp' }, DEFAULT_BINDINGS[1]]));
    expect(clash).toEqual(DEFAULT_BINDINGS);
    for (const a of ACTIONS) expect(typeof clash[0][a]).toBe('string');
  });

  it('labels keys readably', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('ArrowLeft')).toBe('←');
    expect(keyLabel('Digit3')).toBe('3');
    expect(keyLabel('Numpad4')).toBe('Num 4');
    expect(keyLabel('Comma')).toBe(',');
    expect(DEFAULT_BINDINGS.map(moveKeys)).toEqual(['WASD', '↑←↓→']);
  });
});
