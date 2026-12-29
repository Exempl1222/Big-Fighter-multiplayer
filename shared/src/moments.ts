import { GRAVITY } from './constants';
import { newItem } from './items';
import type { HitSpec } from './schema';
import type { Fighter, ItemKind, World } from './world';

/**
 * Signature moments: once a campaign stage gets going, the place itself joins in. A moment comes in bursts: a call-out, then
 * `count` shots one after another. Every hazard is announced on the floor first and hurts whoever stands there, enemies too,
 * so it can be dodged or used. `market` is the friendly one: the stalls throw things to fight with.
 */
export type MomentKind = 'market' | 'barrels' | 'arrows' | 'eruption' | 'lightning' | 'chandeliers';
export type HazardKind = Exclude<MomentKind, 'market'>;

export interface HazardSpec {
  /** shots in a burst, ticks between them */ count: number; gap: number;
  /** ticks its mark shows on the floor before it strikes */ warn: number;
  /** ticks it can hit for, and ticks it stays to be seen */ active: number; life: number;
  /** half its width, its height, half its depth */ w: number; h: number; z: number;
  /** px a tick along the floor (rolling things only) */ vx: number;
  element: string; hit: HitSpec;
}
export const HAZARDS: Readonly<Record<HazardKind, HazardSpec>> = {
  barrels: { count: 4, gap: 18, warn: 24, active: 170, life: 170, w: 16, h: 30, z: 13, vx: 8, element: 'barrel', hit: { damage: 50, knockback: [6, 7], fall: 100, hitstun: 0 } },
  arrows: { count: 14, gap: 3, warn: 28, active: 3, life: 40, w: 20, h: 60, z: 14, vx: 0, element: 'forest', hit: { damage: 32, knockback: [3, 2], fall: 35, hitstun: 12 } },
  eruption: { count: 6, gap: 14, warn: 36, active: 14, life: 26, w: 30, h: 100, z: 20, vx: 0, element: 'fire', hit: { damage: 60, knockback: [3, 11], fall: 100, hitstun: 0, unblockable: true } },
  lightning: { count: 5, gap: 24, warn: 30, active: 4, life: 14, w: 28, h: 400, z: 18, vx: 0, element: 'arcane', hit: { damage: 65, knockback: [2, 8], fall: 100, hitstun: 0, unblockable: true } },
  chandeliers: { count: 3, gap: 40, warn: 45, active: 4, life: 60, w: 58, h: 90, z: 28, vx: 0, element: 'steel', hit: { damage: 90, knockback: [7, 6], fall: 100, hitstun: 0, unblockable: true } },
};
export const MOMENT_KINDS = ['market', ...Object.keys(HAZARDS)] as MomentKind[];

/** One shot of a burst. `warn` counts down first, then `age` up. */
export interface Hazard { id: number; kind: HazardKind; x: number; z: number; vx: number; warn: number; age: number; hit: number[] }
export interface MomentState {
  kind: MomentKind;
  /** ticks to the next burst (-1 = no more) */ nextIn: number;
  /** shots still to come in this burst, ticks to the next one */ left: number; gapIn: number;
  /** the burst runs this way, from here; barrels: `lane` is the one left free */ dir: 1 | -1; x: number; lane: number;
  shots: Hazard[]; seq: number;
}

/** first burst this long into the wave, then this long after each burst; the shots follow the call-out by LEAD_TICKS */
const FIRST_TICKS = 150, REST_TICKS = 480, LEAD_TICKS = 25;
const MARKET_COUNT = 7, MARKET_GAP = 7;
const MARKET_KINDS: readonly ItemKind[] = ['potion', 'sword', 'ball', 'milk', 'spear', 'shuriken', 'rock', 'beer', 'boomerang'];
const LANES = 5;
/** barrels start this far from the player they are aimed past: just off the screen */
const ROLL_FROM = 560;
/** the storm leaves fighters further than this from every player alone: nobody would see it */
const SIGHT = 420;

export const newMoment = (kind: MomentKind): MomentState => ({ kind, nextIn: FIRST_TICKS, left: 0, gapIn: 0, dir: 1, x: 0, lane: 0, shots: [], seq: 0 });

const pick = <T>(w: World, list: readonly T[]): T | undefined => list[Math.floor(w.rng.next() * list.length)];
const within = (v: number, max: number): number => Math.max(0, Math.min(max, Math.round(v)));

/** The stalls toss one thing over the counter: it flies in from the back of the stage. */
function toss(w: World, m: MomentState): void {
  const c = newItem(w, pick(w, MARKET_KINDS)!, within(m.x + (w.rng.next() - 0.5) * 520, w.stage.width), 0, 70);
  c.vy = 8 + Math.round(w.rng.next() * 3);
  const flight = (2 * c.vy) / GRAVITY + 6;
  c.vz = Math.round(((0.25 + w.rng.next() * 0.6) * w.stage.depth * 100) / flight) / 100;
}

function shoot(w: World, m: MomentState, kind: HazardKind, victims: readonly Fighter[]): void {
  const s = HAZARDS[kind], i = s.count - m.left, { width, depth } = w.stage;
  // the storm strikes at anyone in sight of a player; the rest is after the players, every other shot straight at one and the others round about
  const inSight = (f: Fighter): boolean => f.state !== 'ko' && victims.some((v) => Math.abs(v.x - f.x) < SIGHT);
  const t = pick(w, kind === 'lightning' ? w.fighters.filter(inSight) : victims);
  const near = i % 2 === 0 ? 0 : 1, spread = (px: number): number => (w.rng.next() - 0.5) * 2 * px * near;
  let x = (t?.x ?? m.x) + spread(240), z = (t?.z ?? depth / 2) + spread(90);
  if (kind === 'arrows') { x = m.x + m.dir * (i - (s.count - 1) / 2) * 50; z = w.rng.next() * depth; } // a volley sweeps across
  if (kind === 'barrels') { x = m.x - m.dir * ROLL_FROM; z = (((m.lane + 1 + [0, 2, 1, 3][i]!) % LANES) + 0.5) * (depth / LANES); }
  m.shots.push({ id: m.seq++, kind, x: within(x, width), z: within(z, depth), vx: s.vx * m.dir, warn: s.warn, age: 0, hit: [] });
}

/** Per tick while the stage runs. `on`: the wave is being fought and the moment may start; `victims`: the players' side, still standing. */
export function updateMoment(w: World, m: MomentState, on: boolean, victims: readonly Fighter[]): void {
  for (const s of m.shots) {
    if (s.warn > 0) { if (--s.warn === 0) w.events.push({ type: 'hazard', kind: s.kind, id: s.id, x: s.x, z: s.z }); continue; }
    s.age++; s.x += s.vx;
  }
  m.shots = m.shots.filter((s) => s.age < HAZARDS[s.kind].life && s.x >= 0 && s.x <= w.stage.width);
  if (!on) { m.left = 0; m.shots = m.shots.filter((s) => s.warn === 0); return; } // the fight is won: nothing new comes down
  if (victims.length === 0) return;
  if (m.left > 0) {
    if (--m.gapIn > 0) return;
    if (m.kind === 'market') { toss(w, m); m.gapIn = MARKET_GAP; }
    else { shoot(w, m, m.kind, victims); m.gapIn = HAZARDS[m.kind].gap; }
    if (--m.left === 0) m.nextIn = m.kind === 'market' ? -1 : REST_TICKS;
    return;
  }
  if (m.nextIn < 0 || --m.nextIn > 0) return;
  m.left = m.kind === 'market' ? MARKET_COUNT : HAZARDS[m.kind].count;
  m.gapIn = LEAD_TICKS;
  m.dir = w.rng.next() < 0.5 ? 1 : -1;
  m.x = pick(w, victims)!.x;
  m.lane = Math.floor(w.rng.next() * LANES);
  w.events.push({ type: 'moment', kind: m.kind });
}

/** `attacker` of a hazard's hits: nobody (clone bodies use the small negative ids) */
export const HAZARD_ID = -1000000;

/** Whether a striking hazard touches `f` this tick. */
export function hazardHits(s: Hazard, f: Fighter): boolean {
  const spec = HAZARDS[s.kind];
  return s.warn === 0 && s.age <= spec.active && !s.hit.includes(f.id) && f.y < spec.h
    && Math.abs(s.x - f.x) <= spec.w + f.def.stats.hurtbox.w / 2 && Math.abs(s.z - f.z) <= spec.z;
}

/** Where a bot friend should step to get clear of a marked or rolling hazard: 1 = to the front, -1 = to the back, null = it is safe. */
export function hazardStep(w: World, f: Fighter): 1 | -1 | null {
  for (const s of w.campaign?.moment?.shots ?? []) {
    const spec = HAZARDS[s.kind], dx = f.x - s.x, reach = spec.w + f.def.stats.hurtbox.w / 2 + 6;
    const inPath = spec.vx > 0 ? dx * Math.sign(s.vx) > -reach && Math.abs(dx) < 260 : Math.abs(dx) < reach && s.age <= spec.active;
    if (!inPath || Math.abs(f.z - s.z) > spec.z + 6) continue;
    const out = spec.z + 8;
    if (s.z - out < 0) return 1;
    if (s.z + out > w.stage.depth) return -1;
    return f.z >= s.z ? 1 : -1;
  }
  return null;
}
