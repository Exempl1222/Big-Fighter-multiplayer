// Pure sound mapping: sim events and frame-to-frame world changes -> sound cues. No Phaser, so it is testable.
// Effects are built by tools/build_sfx.py (names must match its SFX table); levels are mixed there, not here.
import { ITEM_MOVES, type CharacterDef, type HazardKind, type SimEvent, type World } from '@bf/shared';

export const SFX_KEYS = [
  'hit_light1', 'hit_light2', 'hit_light3', 'hit_heavy1', 'hit_heavy2', 'hit_heavy3',
  'block1', 'block2', 'block3', 'swing1', 'swing2', 'swing3', 'blade1', 'blade2', 'blade3',
  'thud', 'land', 'jump', 'ko',
  'cast_fire', 'cast_wind', 'cast_water', 'cast_earth', 'cast_shadow', 'cast_glitch', 'cast_arcane', 'cast_steel',
  'cast_clockwork', 'cast_forest', 'teleport', 'counter', 'status',
  'ui_move', 'ui_select', 'ui_back',
  'vo_ready', 'vo_fight', 'vo_winner', 'vo_tie', 'vo_choose',
] as const;
export type SfxKey = (typeof SFX_KEYS)[number];

export const MUSIC_KEYS = ['menu', 'fight1', 'fight2'] as const;
export type MusicKey = (typeof MUSIC_KEYS)[number];

export interface Cue { key: SfxKey; /** 0..1, default 1 */ volume?: number; /** playback rate, default 1 */ rate?: number; /** ms */ delay?: number }

/** Damage at or above this (or any knockdown) plays a heavy hit. */
export const HEAVY_DAMAGE = 30;

/** Deterministic variant pick (1..n) from a few integers, so a replayed event sounds the same. */
export function variant(n: number, ...seed: number[]): number {
  let h = 2166136261;
  for (const s of seed) h = Math.imul(h ^ (s | 0), 16777619);
  return ((h >>> 0) % n) + 1;
}

/** Bigger fighters sound lower: rate 1 at rigScale 1, ~0.93 for the 1.15 brute. */
export const pitchFor = (rigScale: number): number => 1 / Math.sqrt(rigScale);

const CAST = new Set(['fire', 'wind', 'water', 'earth', 'shadow', 'glitch', 'arcane', 'steel', 'clockwork', 'forest']);
export const castKey = (element: string): SfxKey => (CAST.has(element) ? `cast_${element}` : 'cast_arcane') as SfxKey;

const HAZARD_SOUNDS: Readonly<Record<HazardKind, Cue[]>> = {
  barrels: [{ key: 'cast_earth', volume: 0.5, rate: 0.8 }],
  arrows: [{ key: 'swing3', volume: 0.4, rate: 1.4 }],
  eruption: [{ key: 'cast_fire', volume: 0.8 }],
  lightning: [{ key: 'cast_arcane', volume: 0.8, rate: 0.7 }, { key: 'thud', volume: 0.7, delay: 50 }],
  chandeliers: [{ key: 'thud', rate: 0.7 }, { key: 'blade2', volume: 0.7, rate: 0.6 }],
};

/** Cues for one sim event. Win/draw announcers are left to the scenes (online plays them only once confirmed). */
export function soundsFor(e: SimEvent, tick: number): Cue[] {
  switch (e.type) {
    case 'hit': {
      const v = variant(3, tick, e.attacker, e.target);
      if (e.defended) return [{ key: `block${v}` as SfxKey, volume: 0.9 }];
      const heavy = e.damage >= HEAVY_DAMAGE || e.knockdown;
      const out: Cue[] = [{ key: `${heavy ? 'hit_heavy' : 'hit_light'}${v}` as SfxKey, volume: heavy ? 1 : 0.75 + Math.min(e.damage, 30) / 120 }];
      if (e.knockdown) out.push({ key: 'thud', volume: 0.8, delay: 180 });
      return out;
    }
    case 'status': return [{ key: 'status', volume: 0.7 }];
    case 'teleport': return [{ key: 'teleport' }];
    case 'counter': return [{ key: 'counter' }];
    case 'markPop': return [{ key: 'counter', volume: 0.8 }];
    case 'sample': return e.caught ? [{ key: 'counter' }, { key: 'cast_glitch', volume: 0.8, delay: 60 }] : [{ key: 'cast_glitch', volume: 0.5 }];
    case 'cloneGone': return [{ key: 'teleport', volume: 0.8 }];
    case 'ignite': return [{ key: 'cast_fire', volume: 0.9 }];
    case 'emp': return [{ key: 'cast_clockwork', volume: 0.9 }];
    // Perfect Guard: a bright steel ring (a blade clash pitched up) over the counter sting
    case 'parry': return [{ key: 'blade1', rate: 1.6 }, { key: 'counter', volume: 0.7, delay: 40 }];
    case 'airJump': return [{ key: 'cast_wind', volume: 0.6 }];
    case 'armor': return [{ key: 'block2', volume: 0.9, rate: 0.7 }];
    case 'quake': return [{ key: 'thud' }, { key: 'cast_earth', volume: 0.9, delay: 40 }];
    case 'ko': return [{ key: 'ko' }, { key: 'thud', delay: 300 }];
    case 'item':
      if (e.action === 'drink') return [{ key: 'status', volume: 0.6, rate: 1.4 }];
      if (e.action === 'read') return [{ key: 'cast_arcane', volume: 0.8 }];
      if (e.action === 'throw' || e.action === 'kick') return [{ key: `swing${variant(3, tick, e.id)}` as SfxKey, volume: 0.8 }];
      return [{ key: 'ui_move', volume: 0.5 }];
    case 'summon': return [{ key: 'teleport', volume: 0.9 }];
    case 'vanish': return [{ key: 'teleport', volume: 0.5, rate: 0.8 }];
    case 'moment': return [{ key: 'thud', rate: 0.6 }, { key: e.kind === 'market' ? 'ui_select' : 'counter', volume: 0.7, delay: 60 }];
    case 'hazard': return HAZARD_SOUNDS[e.kind];
    case 'wave': return [{ key: 'ui_select' }];
    case 'phase': return [{ key: 'thud', rate: 0.7 }, { key: 'cast_arcane', volume: 0.9, rate: 0.6, delay: 80 }];
    case 'boss': return [{ key: 'vo_fight', volume: 0.8, delay: 200 }];
    case 'stageClear': return [{ key: 'vo_winner' }];
    default: return [];
  }
}

/** What starting a move sounds like: a swing for melee moves, nothing for moves that spawn (the projectile casts). */
export function moveSoundKind(def: CharacterDef, moveId: string): 'swing' | 'none' {
  const m = def.moves[moveId] ?? ITEM_MOVES[moveId]; // picked-up weapons swing with the generic item:* moves
  if (!m || m.frames.some((f) => f.spawn)) return 'none';
  return m.frames.some((f) => f.hitbox) ? 'swing' : 'none';
}

/**
 * Watches a rendered world for things that have no sim event (attack swings, jumps, landings, projectile launches)
 * and turns them into cues. Keys are tick-stamped so a world replaced by a rollback does not replay a sound.
 */
export class WorldSounds {
  private readonly seen = new Map<string, number>();
  private prevState: string[] = [];

  update(w: World): Cue[] {
    const out: Cue[] = [];
    const once = (key: string): boolean => {
      if (this.seen.has(key)) return false;
      this.seen.set(key, w.tick);
      return true;
    };
    for (const f of w.fighters) {
      const start = w.tick - f.stateTick;
      const rate = pitchFor(f.def.rigScale);
      if (f.state === 'move' && f.moveId && f.stateTick < 6 && moveSoundKind(f.def, f.moveId) === 'swing'
          && once(`m:${f.id}:${f.moveId}:${start}`)) {
        const blade = f.def.weapon?.kind === 'blade' || f.moveId.startsWith('item:sword') || f.moveId.startsWith('item:spear');
        out.push({ key: `${blade ? 'blade' : 'swing'}${variant(3, start, f.id)}` as SfxKey, rate });
      }
      if (f.state === 'jump' && f.stateTick < 6 && once(`j:${f.id}:${start}`)) out.push({ key: 'jump', rate, volume: 0.8 });
      const prev = this.prevState[f.id];
      if (prev === 'jump' && f.state !== 'jump' && f.state !== 'move' && f.y === 0 && once(`l:${f.id}:${start}`)) {
        out.push({ key: 'land', rate });
      }
      this.prevState[f.id] = f.state;
    }
    for (const p of w.projectiles) {
      const born = w.tick - p.age;
      if (p.age < 6 && once(`p:${p.ownerId}:${p.defKey}:${born}`)) out.push({ key: castKey(p.def.element), volume: 0.8 });
    }
    // forget keys older than any rollback window
    for (const [k, t] of this.seen) if (w.tick - t > 300 || t > w.tick + 300) this.seen.delete(k);
    return out;
  }
}
