import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { BURN_DAMAGE, BURN_EVERY, FALL_KNOCKDOWN, MP_MAX, validateCharacter, validateRig, type CharacterDef, type HitSpec } from '../src';

/**
 * Damage budget: every special must out-reward a free basic attack, but stay comparable to the basics.
 * Expected damage (EV) is on one target, from the data alone:
 * - hitboxes, throws (`release`), counters and grabs (their follow-up move) count once each; a hitbox with `rehit` counts
 *   once per pulse, ceil(frame ticks / rehit);
 * - projectiles count `count` times; stationary areas hit ttl/rehit times, or once if a hit knocks down; a moving projectile
 *   with `rehit` hits min(3, ttl/rehit) times per projectile (the cap models the target being carried out of its box);
 * - a pulling projectile (pull + rehit, Tornado) drags its target in and, once it lifts it, juggles it inside: it re-hits
 *   every `rehit` ticks for its whole life, ttl/rehit times (no cap); pull counts as control;
 * - a throw's landing shock hits other fighters, never the thrown one, so it adds nothing on one target;
 *   charge-scaled shots and charge-scaled cuts (hitbox chargeScale) count at mid charge;
 * - burn refreshes rather than stacks: the longest burn on the move counts once (BURN_DAMAGE per BURN_EVERY ticks);
 * - turrets land half their bolts; afterimages and clones replay one basic combo at their damage multiplier;
 *   a turret def with maxActive > 1 (Rook: 2) is still priced per cast: each cast places one turret that lives its full ttl
 *   (a second cast no longer cuts the first short, and a cast past maxActive replaces the oldest), so maxActive adds nothing to
 *   one cast's EV; Overclock and Recall act on every live turret but stay exempt utility (no hit of their own);
 * - a hit that applies a mark (Night Mark) adds MARK_PAYOFF x the fighter's best basic hit for the x1.5 payoff, and the move
 *   counts as control (the payoff silences);
 * - playback counts its fallback bolt (what it fires with nothing sampled);
 * - `ignite` (extra damage against a burning target, consuming the burn) counts at 50%: the target is expected to burn half the time;
 * - `selfDamage` (HP the caster pays on frame entry) is subtracted: the budget compares what a move nets over what it costs.
 * - strings (combos spec; a cancel into the 150-MP signature is held to the signature band only, see 'strings'): a move with `cancel` lets a special follow it, so the EV of that route is the basic string up to
 *   and including the cancelling move plus the special (routeEV); a `branches` finisher replaces the chain, so its route is the
 *   string up to the branching move plus the finisher. The per-special bands above are unchanged; strings are priced separately
 *   (see 'strings': cancel routes stay within CANCEL_ROUTE_MAX x C, branch routes within C, the default string).
 * Bands, from the fighter's own basics (B = best single basic hit, C = attack1-3 combo):
 * - damage specials 1.1B..0.8C; control specials (slow/snare/stun/silence, push, reflect) 0.8B..0.8C;
 * - the 150-MP signature 1.0C..1.6C; specials that deal no damage (shields, teleports, area disables) are exempt.
 */
const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const rigR = validateRig(load('../../data/rigs/humanoid.json'));
if (!rigR.ok) throw new Error('rig invalid');
const char = (name: string): CharacterDef => {
  const r = validateCharacter(load(`../../data/characters/${name}.json`), rigR.value);
  if (!r.ok) throw new Error(`${name}: ${r.errors.join('\n')}`);
  return r.value;
};

const FIGHTERS = ['kael', 'brakka', 'morrow', 'vesh', 'tide', 'pyra', 'sable', 'wren', 'rook', 'echo'];
const CONTROL = ['slow', 'snare', 'stun', 'silence', 'freeze'];
/** a moving re-hitting projectile (a carrying wave) lands at most this many hits on one target: it carries the target out of its box */
const MOVING_REHIT_CAP = 3;

/** A basic's damage: its hitboxes plus the projectiles it fires (Wren's arrows). Burn is not counted on basics. */
const basicHit = (def: CharacterDef, m: string) => def.moves[m]!.frames.reduce((s, f) => s + (f.hitbox?.damage ?? 0)
  + (f.spawn ? (def.projectiles![f.spawn.projectile]!.hit?.damage ?? 0) * (f.spawn.count ?? 1) : 0), 0);
/** B: the best single basic hit (the Night Mark payoff is +50% of it). */
const bestBasic = (def: CharacterDef) => Math.max(basicHit(def, 'attack3'), basicHit(def, 'runAttack'));
const MARK_PAYOFF = 0.5;
const burnOf = (h?: HitSpec) => (h?.status?.kind === 'burn' ? BURN_DAMAGE * Math.floor(h.status.ticks / BURN_EVERY) : 0);

export function expectedDamage(def: CharacterDef, moveId: string, combo: number, charged = true): number {
  let dmg = 0, burn = 0;
  for (const f of def.moves[moveId]!.frames) {
    if (f.selfDamage) dmg -= f.selfDamage;
    if (f.hitbox) {
      // a lingering box re-hits every `rehit` ticks while it is out (Wildsong's pulses juggle the target inside it)
      const pulses = f.hitbox.rehit ? Math.ceil(f.ticks / f.hitbox.rehit) : 1;
      dmg += pulses * (f.hitbox.chargeScale ? (charged ? (f.hitbox.chargeScale.damage[0] + f.hitbox.chargeScale.damage[1]) / 2 : f.hitbox.chargeScale.damage[0]) : f.hitbox.damage) + 0.5 * (f.hitbox.ignite ?? 0);
      burn = Math.max(burn, burnOf(f.hitbox));
      if (f.hitbox.mark) dmg += MARK_PAYOFF * bestBasic(def); // Night Mark: the marker's next hit deals x1.5, counted as +50% of the best basic hit
    }
    if (f.release) { dmg += f.release.damage; burn = Math.max(burn, burnOf(f.release)); }
    if (f.grab) dmg += expectedDamage(def, f.grab.move, combo);
    if (f.counter) dmg += expectedDamage(def, f.counter.move, combo);
    if (f.spawn) {
      const p = def.projectiles![f.spawn.projectile]!;
      if (p.hit) {
        const count = f.spawn.count ?? 1;
        const hits = p.stationary && p.rehit && p.hit.fall < FALL_KNOCKDOWN ? Math.floor(p.ttl / p.rehit)
          : p.pull && p.rehit ? count * Math.floor(p.ttl / p.rehit)
          : !p.stationary && p.rehit ? count * Math.min(MOVING_REHIT_CAP, Math.floor(p.ttl / p.rehit)) : count;
        const per = p.chargeScale ? (p.chargeScale.damage[0] + p.chargeScale.damage[1]) / 2 : p.hit.damage;
        dmg += hits * per;
        burn = Math.max(burn, burnOf(p.hit));
      }
    }
    if (f.playback) { // nothing sampled yet: the fallback bolt
      const p = def.projectiles![f.playback.fallback]!;
      dmg += p.hit?.damage ?? 0;
      burn = Math.max(burn, burnOf(p.hit));
    }
    if (f.helper && 'kind' in f.helper) {
      if (f.helper.kind === 'turret') {
        const t = def.turret!;
        dmg += 0.5 * Math.floor(t.ttl / t.fireEvery) * def.projectiles![t.projectile]!.hit!.damage;
      } else dmg += (f.helper.kind === 'clone' ? def.clone! : def.afterimage!).damageMult * combo;
    }
  }
  return dmg + burn;
}

/** CANCEL_ROUTE_MAX x C caps a basic string that cancels into a special: cancels buy damage, but only a little over the free string. */
const CANCEL_ROUTE_MAX = 1.2;
/** The `chain` string from attack1 up to and including `moveId`, as damage (basics only). */
const stringPrefix = (def: CharacterDef, moveId: string): number => {
  let total = 0;
  for (let id: string | undefined = 'attack1'; id; id = def.moves[id]?.chain) {
    total += basicHit(def, id);
    if (id === moveId) return total;
  }
  throw new Error(`${def.id}: ${moveId} is not on the attack1 chain`);
};
/** Route damage of a cancel: the string up to the cancelling move, then the special it cancels into (a cancel needs a connected hit).
 *  Charge rule (Sable's Iaido): a cancelled charge special is priced uncharged (`chargeScale.damage[0]`), because a held charge outlasts
 *  the victim's hitstun, so only the instant cut is a hit-confirm; the charged cut is a read, priced by the special's own band. */
export const cancelRoute = (def: CharacterDef, from: string, special: string, combo: number) =>
  stringPrefix(def, from) + expectedDamage(def, special, combo, false);
/** Route damage of a branch: the string up to the branching move, then the branch finisher. */
export const branchRoute = (def: CharacterDef, from: string, to: string) => stringPrefix(def, from) + basicHit(def, to);

function isControl(def: CharacterDef, moveId: string): boolean {
  const move = def.moves[moveId]!;
  const projs = move.frames.flatMap((f) => [
    ...(f.spawn ? [def.projectiles![f.spawn.projectile]!] : []), ...(f.playback ? [def.projectiles![f.playback.fallback]!] : []),
  ]);
  const text = JSON.stringify([move, projs]);
  return CONTROL.some((k) => text.includes(`"kind":"${k}"`)) || text.includes('"push"') || text.includes('"mark"') || text.includes('"reflects"')
    || text.includes('"pull"');
}

describe('damage budget: specials vs punches and kicks', () => {
  for (const name of FIGHTERS) {
    it(`${name}: every damaging special beats a free basic hit and stays comparable to the basic combo`, () => {
      const def = char(name);
      const B = bestBasic(def);
      const C = basicHit(def, 'attack1') + basicHit(def, 'attack2') + basicHit(def, 'attack3');
      const report: string[] = [];
      for (const moveId of Object.values(def.commands)) {
        const ev = expectedDamage(def, moveId!, C);
        if (ev === 0) continue; // pure utility
        const signature = def.moves[moveId!]!.mpCost === MP_MAX / 2;
        const [lo, hi] = signature ? [C, 1.6 * C] : isControl(def, moveId!) ? [0.8 * B, 0.8 * C] : [1.1 * B, 0.8 * C];
        if (ev < lo - 0.5 || ev > hi + 0.5) report.push(`${moveId}: EV ${ev.toFixed(1)} outside ${lo.toFixed(0)}..${hi.toFixed(0)}`);
      }
      expect(report).toEqual([]);
    });
  }

  it('strings: cancel routes stay within 1.2 C, branch routes within C (the free default string)', () => {
    const report: string[] = [];
    for (const name of FIGHTERS) {
      const def = char(name);
      const C = basicHit(def, 'attack1') + basicHit(def, 'attack2') + basicHit(def, 'attack3');
      for (const [id, m] of Object.entries(def.moves)) {
        const into = m.cancel ? (m.cancel.into ?? Object.values(def.commands) as string[]) : [];
        for (const sp of into) {
          // signature rule: a cancel into the 150-MP signature (the whole MP bar) is priced by the signature band alone (1.0C..1.6C,
          // tested above), not by the 1.2C route cap: any 150-MP special is >= 1.0C, so prefix + special can never fit under 1.2C
          const signature = def.moves[sp]!.mpCost === MP_MAX / 2;
          const ev = signature ? expectedDamage(def, sp, C) : cancelRoute(def, id, sp, C);
          if (ev > (signature ? 1.6 : CANCEL_ROUTE_MAX) * C + 0.5) report.push(`${name} ${id} cancel ${sp}: route ${ev} > ${(signature ? 1.6 : CANCEL_ROUTE_MAX) * C}`);
        }
        for (const b of m.branches ?? []) {
          const ev = branchRoute(def, id, b.to);
          if (ev > C + 0.5) report.push(`${name} ${id} branch ${b.to}: route ${ev} > ${C}`);
        }
      }
    }
    expect(report).toEqual([]);
  });

  it('the model sees what the sim does: a few anchor values', () => {
    const C = (n: string) => { const d = char(n); return basicHit(d, 'attack1') + basicHit(d, 'attack2') + basicHit(d, 'attack3'); };
    expect(expectedDamage(char('tide'), 'icePillars', C('tide'))).toBe(4 * 30); // a row of 4 pillars, one freeze hit each
    expect(expectedDamage(char('tide'), 'tidalWave', C('tide'))).toBe(3 * 19); // moving rehit: min(3, 60 / 6) hits
    expect(expectedDamage(char('pyra'), 'emberVolley', C('pyra'))).toBe(3 * 18 + 9); // burn 30 once, not per ember
    expect(expectedDamage(char('pyra'), 'kindle', C('pyra'))).toBe(55 + 0.5 * 90); // ignite at 50%
    expect(expectedDamage(char('pyra'), 'detonation', C('pyra'))).toBe(80 + 27 - 30); // burn 90 ticks = 27, minus the 30 HP self-cost
    expect(expectedDamage(char('brakka'), 'avalancheGrab', C('brakka'))).toBe(78); // grab counts its throw
    expect(expectedDamage(char('tide'), 'geyser', C('tide'))).toBe(55); // knockdown column: one hit
    expect(expectedDamage(char('vesh'), 'nightMark', C('vesh'))).toBe(20 + 0.5 * 50); // mark hit + payoff of half her best basic (attack3 = 50)
    expect(expectedDamage(char('morrow'), 'glyphTrap', C('morrow'))).toBe(55); // one glyph, consumed by its first hit
    expect(expectedDamage(char('sable'), 'iaido', C('sable'))).toBe((65 + 135) / 2); // charged cut at mid charge (sable.test.ts)
    expect(expectedDamage(char('kael'), 'tornado', C('kael'))).toBe(6 * 12); // pulled in, lifted on hit 3, juggled to the end of its life: 6 hits (kits.test.ts, kael.test.ts)
    // strings (combos-kael.md): A, A, then each cancel / branch; Kael's default string A A A = C = 100
    const kael = char('kael'), KC = C('kael');
    expect(cancelRoute(kael, 'attack1', 'galeShot', KC)).toBe(25 + 55); // attack1 cancels into Gale Shot only
    expect(cancelRoute(kael, 'attack2', 'spinKick', KC)).toBe(25 + 30 + 60);
    expect(cancelRoute(kael, 'attack2', 'downburst', KC)).toBe(25 + 30 + 55);
    expect(branchRoute(kael, 'attack2', 'galeKick')).toBe(25 + 30 + 35);
    expect(branchRoute(kael, 'attack2', 'sweep')).toBe(25 + 30 + 30);
    expect(branchRoute(kael, 'attack1', 'risingKnee')).toBe(25 + 40);
    expect(expectedDamage(char('brakka'), 'avalancheThrow', C('brakka'))).toBe(78); // the landing shock hits others, not the thrown fighter
    // strings (combos-roster.md, group 3): Brakka (C = 120), Sable and Echo (C = 100)
    const brakka = char('brakka'), sable = char('sable'), echo = char('echo');
    expect(cancelRoute(brakka, 'attack2', 'avalancheGrab', C('brakka'))).toBe(30 + 36 + 78); // = 1.2 C, the payoff sits exactly at the cap
    expect(branchRoute(brakka, 'attack2', 'shoulderCharge')).toBe(30 + 36 + 40);
    expect(branchRoute(sable, 'attack2', 'lungeThrust')).toBe(25 + 30 + 35);
    expect(cancelRoute(sable, 'attack2', 'iaido', C('sable'))).toBe(25 + 30 + 65); // charge rule: priced uncharged, = 1.2 C
    expect(cancelRoute(echo, 'attack2', 'bassDrop', C('echo'))).toBe(25 + 30 + 40);
    expect(cancelRoute(echo, 'attack2', 'playback', C('echo'))).toBe(25 + 30 + 40); // nothing sampled: the Feedback bolt
    // turrets (Rook, maxActive 2): one cast = one turret's full life, half its bolts land: 0.5 x (300 / 20) x 16 = 120 = C
    const rook = char('rook');
    expect(rook.turret!.maxActive).toBe(2);
    expect(expectedDamage(rook, 'deployTurret', C('rook'))).toBe(0.5 * 15 * 16);
    // Wren's bow-shot cancels (a linked shot's hit opens the cancel): Volley arrow 25 -> 21 so attack2 into Volley fits 1.2 C
    const wren = char('wren');
    expect(cancelRoute(wren, 'attack1', 'volley', C('wren'))).toBe(25 + 3 * 21);
    expect(cancelRoute(wren, 'attack2', 'volley', C('wren'))).toBe(25 + 30 + 3 * 21); // 118 <= 1.2 C = 120
    expect(cancelRoute(wren, 'attack2', 'snareArrow', C('wren'))).toBe(25 + 30 + 40);
    expect(cancelRoute(wren, 'attack2', 'retreatShot', C('wren'))).toBe(25 + 30 + 55);
  });
});
