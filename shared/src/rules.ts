import { TICK_HZ } from './constants';

/** ffa: every seat is its own team (the server forces team = seat). teams: seats share teams. */
export type TeamMode = 'ffa' | 'teams';

/** Match rules. They travel in MatchStart and live in World, so they are part of every snapshot and checksum. */
export interface ArenaRules {
  mode: TeamMode;
  /** Lives per fighter, 1..MAX_STOCKS. 1 = single life (Phase 1 and 2 behaviour). */
  stocks: number;
  /** 0 = no limit; else MIN_TIME_LIMIT_TICKS..MAX_TIME_LIMIT_TICKS. */
  timeLimitTicks: number;
  stageId: string;
}

export const MAX_STOCKS = 9;
export const MIN_TIME_LIMIT_TICKS = 60 * TICK_HZ;
export const MAX_TIME_LIMIT_TICKS = 600 * TICK_HZ;

/** What a world gets when no rules are given: one life, no timer (local versus and pre-Phase-4 tests). */
export const CLASSIC_RULES: Readonly<ArenaRules> = Object.freeze({ mode: 'ffa', stocks: 1, timeLimitTicks: 0, stageId: 'training-yard' });

/** The lobby's starting rules (decision A2): free-for-all, 3 stocks, 3 minutes. */
export const DEFAULT_RULES: Readonly<ArenaRules> = Object.freeze({ mode: 'ffa', stocks: 3, timeLimitTicks: 180 * TICK_HZ, stageId: 'training-yard' });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/**
 * Clamp untrusted rules field by field; a missing or malformed field takes `base`'s value. `stageIds` lists the stages that
 * exist (an unknown stage falls back to base.stageId, or the first known stage if base's is unknown too).
 */
export function validateRules(r: unknown, stageIds: readonly string[], base: Readonly<ArenaRules> = DEFAULT_RULES): ArenaRules {
  const o = isObj(r) ? r : {};
  const mode: TeamMode = o.mode === 'ffa' || o.mode === 'teams' ? o.mode : base.mode;
  const stocks = typeof o.stocks === 'number' && Number.isFinite(o.stocks)
    ? Math.min(MAX_STOCKS, Math.max(1, Math.trunc(o.stocks))) : base.stocks;
  let timeLimitTicks = base.timeLimitTicks;
  if (typeof o.timeLimitTicks === 'number' && Number.isFinite(o.timeLimitTicks)) {
    const t = Math.trunc(o.timeLimitTicks);
    timeLimitTicks = t <= 0 ? 0 : Math.min(MAX_TIME_LIMIT_TICKS, Math.max(MIN_TIME_LIMIT_TICKS, t));
  }
  let stageId = typeof o.stageId === 'string' && stageIds.includes(o.stageId) ? o.stageId : base.stageId;
  if (!stageIds.includes(stageId) && stageIds.length > 0) stageId = stageIds[0]!;
  return { mode, stocks, timeLimitTicks, stageId };
}
