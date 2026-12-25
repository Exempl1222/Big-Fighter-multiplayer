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
  /** A stage id, or RANDOM_STAGE in a lobby (the server resolves it at Begin; a match never holds it). */
  stageId: string;
  /** random item drops (drinks, weapons, throwables, scrolls) every ITEM_DROP_EVERY ticks */
  items: boolean;
  /** practice (local only; lobby rules never carry it): hits leave at least 1 HP, HP refills once it has held still for
   *  PRACTICE_REFILL_TICKS, MP is always full. Summons can still be KO'd. */
  practice?: boolean;
}

export const PRACTICE_REFILL_TICKS = 60;

/** Lobby stage choice meaning "pick one at Begin". */
export const RANDOM_STAGE = 'random';

export const MAX_STOCKS = 9;
export const MIN_TIME_LIMIT_TICKS = 60 * TICK_HZ;
export const MAX_TIME_LIMIT_TICKS = 600 * TICK_HZ;

/** What a world gets when no rules are given: one life, no timer (local versus and pre-Phase-4 tests). */
export const CLASSIC_RULES: Readonly<ArenaRules> = Object.freeze({ mode: 'ffa', stocks: 1, timeLimitTicks: 0, stageId: 'training-yard', items: false });

/** The lobby's starting rules (decision A2): free-for-all, 3 stocks, 3 minutes. */
export const DEFAULT_RULES: Readonly<ArenaRules> = Object.freeze({ mode: 'ffa', stocks: 3, timeLimitTicks: 180 * TICK_HZ, stageId: 'training-yard', items: true });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/**
 * Clamp untrusted rules field by field; a missing or malformed field takes `base`'s value. `stageIds` lists the stages that
 * exist; RANDOM_STAGE is also accepted (an unknown stage falls back to base.stageId, or the first known stage if base's is
 * unknown too).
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
  const known = (id: unknown): id is string => typeof id === 'string' && (id === RANDOM_STAGE || stageIds.includes(id));
  let stageId = known(o.stageId) ? o.stageId : base.stageId;
  if (!known(stageId) && stageIds.length > 0) stageId = stageIds[0]!;
  const items = typeof o.items === 'boolean' ? o.items : base.items;
  return { mode, stocks, timeLimitTicks, stageId, items };
}

/** The concrete stage for a lobby choice: RANDOM_STAGE draws one of `stageIds` with `r01` (a number in [0, 1)). */
export function resolveStage(choice: string, stageIds: readonly string[], r01: number): string {
  if (choice !== RANDOM_STAGE) return choice;
  return stageIds[Math.min(stageIds.length - 1, Math.floor(r01 * stageIds.length))]!;
}
