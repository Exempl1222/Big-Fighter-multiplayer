import { describe, it } from 'vitest';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BOT_PROFILES, CLASSIC_RULES, createAiState, createWorld, deployTurret, spawnFighter, step, validateCharacter, validateRig, validateStage,
  type BotDifficulty, type CharacterDef, type World,
} from '../src';

/**
 * Bot balance simulation. Skipped unless BALANCE=1 (use `node tools/balance.mjs`). Env: SEEDS (20), PROFILE (normal), TICK_CAP (5400),
 * STOCKS (1), OUT (tools/balance-out.json). Both sides run the in-sim AI at one fixed profile, both seat orders, training-yard.
 * ROOK_TURRETS (0): scripted upper bound for turret kits; every fighter with a turret def deploys this many turrets for free
 * on tick 0 (capped by its turret.maxActive). The bots deploy turrets rarely on their own (about one every two matches).
 * The bots play the combo layer at their profile (branches, hit-confirm cancels, jump-cancel chases; see bot.ts), so this
 * measures the kits as the bots use them; PROFILE=easy measures base kits without combos.
 */
const on = process.env.BALANCE === '1';
const load = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const num = (k: string, d: number) => { const v = Number(process.env[k]); return Number.isFinite(v) && v > 0 ? Math.trunc(v) : d; };

describe.skipIf(!on)('balance', () => {
  it('round-robin', () => {
    const SEEDS = num('SEEDS', 20), CAP = num('TICK_CAP', 5400), STOCKS = num('STOCKS', 1), TURRETS = num('ROOK_TURRETS', 0);
    const profile = (process.env.PROFILE ?? 'normal') as BotDifficulty;
    if (!BOT_PROFILES[profile]) throw new Error(`unknown PROFILE ${profile}`);
    const rigR = validateRig(load('../../data/rigs/humanoid.json'));
    if (!rigR.ok) throw new Error('rig invalid');
    const roster: CharacterDef[] = readdirSync(new URL('../../data/characters/', import.meta.url)).filter((n) => n.endsWith('.json')).sort().map((n) => {
      const r = validateCharacter(load(`../../data/characters/${n}`), rigR.value);
      if (!r.ok) throw new Error(`${n}: ${r.errors.join('; ')}`);
      return r.value;
    });
    const stageR = validateStage(load('../../data/stages/training-yard.json'));
    if (!stageR.ok) throw new Error('stage invalid');
    const stage = stageR.value;
    const N = roster.length, ids = roster.map((d) => d.id);
    const rules = { ...CLASSIC_RULES, stocks: STOCKS, timeLimitTicks: 0, items: false };

    /** winner = index into [left, right] seat, -1 = draw (tick cap). Left fighter spawns at spawn 0. */
    const play = (a: CharacterDef, b: CharacterDef, seed: number): { winner: number; ticks: number } => {
      const w: World = createWorld(stage, seed, rules);
      const mk = (d: CharacterDef, team: number, spawn: number) => {
        const sp = stage.spawns[spawn]!;
        return spawnFighter(w, d, team, sp.x, sp.z, STOCKS, createAiState((Math.imul(seed, 2654435761) + team * 40503 + 1) >>> 0, BOT_PROFILES[profile]));
      };
      mk(a, 0, 0); mk(b, 1, 1);
      for (const f of w.fighters) for (let k = 0; k < TURRETS; k++) deployTurret(w, f); // no-op without a turret def
      while (!w.over && w.tick < CAP) step(w, {});
      const wt = w.over ? w.result?.winnerTeam ?? null : null;
      return { winner: wt === null ? -1 : wt, ticks: w.tick };
    };

    const wins = ids.map(() => ids.map(() => 0)), games = ids.map(() => ids.map(() => 0)), draws = ids.map(() => ids.map(() => 0));
    let totalTicks = 0, totalMatches = 0, totalDraws = 0;
    const lenBy = ids.map(() => ({ ticks: 0, n: 0 }));
    for (let i = 0; i < N; i++) for (let j = i; j < N; j++) {
      for (let s = 0; s < SEEDS; s++) for (const swap of [false, true]) {
        const seed = 1000 + s;
        const [l, r] = swap ? [j, i] : [i, j];
        const res = play(roster[l]!, roster[r]!, seed);
        totalMatches++; totalTicks += res.ticks; if (res.winner < 0) totalDraws++;
        const sides = [l, r];
        for (const f of sides) { lenBy[f]!.ticks += res.ticks; lenBy[f]!.n++; }
        if (i === j) continue; // mirrors count toward length and draw totals only
        games[i]![j]!++; games[j]![i]!++;
        if (res.winner < 0) { draws[i]![j]!++; draws[j]![i]!++; } else wins[sides[res.winner]!]![sides[1 - res.winner]!]!++;
      }
    }
    const mean = (n: number, d: number) => (d ? n / d : 0);
    const matrix = ids.map((_, i) => ids.map((_, j) => (i === j || !games[i]![j] ? null : wins[i]![j]! / games[i]![j]!)));
    const overall = ids.map((id, i) => {
      const g = games[i]!.reduce((a, b) => a + b, 0), w = wins[i]!.reduce((a, b) => a + b, 0), d = draws[i]!.reduce((a, b) => a + b, 0);
      return { id, matches: g, wins: w, draws: d, winRate: mean(w, g), drawRate: mean(d, g), flagged: mean(w, g) < 0.4 || mean(w, g) > 0.6 };
    });
    const out = {
      config: { seeds: SEEDS, profile, tickCap: CAP, stocks: STOCKS, stage: 'training-yard', rookTurrets: TURRETS }, ids, matrix, overall,
      avgTicks: mean(totalTicks, totalMatches), drawRate: mean(totalDraws, totalMatches), matches: totalMatches,
      avgTicksByFighter: ids.map((id, i) => ({ id, avgTicks: mean(lenBy[i]!.ticks, lenBy[i]!.n) })),
    };
    writeFileSync(resolve(process.cwd(), process.env.OUT ?? 'tools/balance-out.json'), JSON.stringify(out, null, 1));

    const pad = (s: string, n: number) => s.padStart(n);
    const lines = [`Balance: profile=${profile} seeds=${SEEDS} cap=${CAP} stocks=${STOCKS}${TURRETS ? ` rookTurrets=${TURRETS}` : ''} matches=${totalMatches} (a draw counts as a non-win for both)`, ''];
    lines.push(pad('', 8) + ids.map((id) => pad(id.slice(0, 7), 8)).join(''));
    ids.forEach((id, i) => lines.push(pad(id.slice(0, 7), 8) + matrix[i]!.map((v) => pad(v === null ? '--' : (v * 100).toFixed(0), 8)).join('')));
    lines.push('', 'Overall (non-mirror matches):');
    for (const o of overall) lines.push(`${o.id.padEnd(10)} win ${(o.winRate * 100).toFixed(1).padStart(5)}%  draw ${(o.drawRate * 100).toFixed(1).padStart(5)}%  matches ${o.matches}${o.flagged ? '  FLAG (outside 40-60%)' : ''}`);
    lines.push('', 'Avg length by fighter: ' + out.avgTicksByFighter.map((x) => `${x.id} ${x.avgTicks.toFixed(0)}`).join(', '));
    lines.push(`Average match length: ${out.avgTicks.toFixed(0)} ticks; draw/timeout rate: ${(out.drawRate * 100).toFixed(1)}%`);
    process.stdout.write(lines.join('\n') + '\n');
  }, 900_000);
});
