import { P1_KEYS, P2_KEYS, type KeyMap } from './mapping';

/** Keyboard bindings for the two local players, editable on the Controls screen and kept in localStorage. Pure apart from
 *  the storage object passed in, so it is unit tested without a browser. */

export type Action = keyof KeyMap;
export const ACTIONS: readonly Action[] = ['up', 'down', 'left', 'right', 'attack', 'jump', 'defend'];
export type Bindings = readonly [KeyMap, KeyMap];

export const DEFAULT_BINDINGS: Bindings = [{ ...P1_KEYS }, { ...P2_KEYS }];
export const STORAGE_KEY = 'bf.bindings.v1';
/** Keys that always mean something else (Esc pauses / backs out of menus). */
export const RESERVED_CODES: ReadonlySet<string> = new Set(['Escape']);

export interface KVStore { getItem(k: string): string | null; setItem(k: string, v: string): void }

const isCode = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9]{1,24}$/.test(v) && !RESERVED_CODES.has(v);

/** Parse stored JSON. Anything missing, malformed or duplicated falls back to the defaults for that player. */
export function parseBindings(json: string | null): Bindings {
  let raw: unknown;
  try { raw = json ? JSON.parse(json) : null; } catch { raw = null; }
  const arr = Array.isArray(raw) ? raw : [];
  const out = [0, 1].map((p) => {
    const src = arr[p] as Record<string, unknown> | undefined;
    const def = DEFAULT_BINDINGS[p as 0 | 1];
    if (!src || typeof src !== 'object') return { ...def };
    const m = {} as KeyMap;
    for (const a of ACTIONS) m[a] = isCode(src[a]) ? src[a] : def[a];
    return m;
  }) as [KeyMap, KeyMap];
  // one key may drive only one action across both players; on a clash keep the defaults
  return duplicates(out).length === 0 ? out : [{ ...DEFAULT_BINDINGS[0] }, { ...DEFAULT_BINDINGS[1] }];
}

/** Codes used by more than one slot. */
export function duplicates(b: Bindings): string[] {
  const seen = new Map<string, number>();
  for (const m of b) for (const a of ACTIONS) seen.set(m[a], (seen.get(m[a]) ?? 0) + 1);
  return [...seen].filter(([, n]) => n > 1).map(([c]) => c);
}

/**
 * Bind `code` to player `p`'s `action`. If another slot (either player) already uses `code`, that slot takes over the
 * code this slot had, so no key is ever bound twice and nothing is left unbound. Reserved codes are refused (unchanged).
 */
export function rebind(b: Bindings, p: 0 | 1, action: Action, code: string): Bindings {
  if (!isCode(code)) return b;
  const next: [KeyMap, KeyMap] = [{ ...b[0] }, { ...b[1] }];
  const old = next[p][action];
  for (const m of next) for (const a of ACTIONS) if (m[a] === code) m[a] = old;
  next[p][action] = code;
  return next;
}

export function loadBindings(store: KVStore | null): Bindings {
  try { return parseBindings(store?.getItem(STORAGE_KEY) ?? null); } catch { return parseBindings(null); }
}

export function saveBindings(store: KVStore | null, b: Bindings): void {
  try { store?.setItem(STORAGE_KEY, JSON.stringify(b)); } catch { /* private mode / quota: bindings last this session only */ }
}

const NAMED: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Comma: ',', Period: '.', Slash: '/', Semicolon: ';',
  Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', Space: 'Space',
  ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt',
  Enter: 'Enter', Backspace: 'Bksp', Tab: 'Tab', NumpadEnter: 'Num Enter',
};

/** Short on-screen name for a KeyboardEvent.code ('KeyW' -> 'W', 'ArrowUp' -> '↑', 'Numpad4' -> 'Num 4'). */
export function keyLabel(code: string): string {
  if (NAMED[code]) return NAMED[code]!;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

/** "WASD + J/K/L" style one-line summary, for menu hints. */
export function bindingHint(m: KeyMap): string {
  const l = (a: Action) => keyLabel(m[a]);
  return `${l('up')}${l('left')}${l('down')}${l('right')} move, ${l('attack')} attack, ${l('jump')} jump, ${l('defend')} defend`;
}

// ---- the live bindings every Devices reads ------------------------------------------------------------------------

const storage = (): KVStore | null => (typeof localStorage === 'undefined' ? null : localStorage);
let current: Bindings | null = null;

export function getBindings(): Bindings {
  return (current ??= loadBindings(storage()));
}

export function setBindings(b: Bindings): void {
  current = b;
  saveBindings(storage(), b);
}
