export const TICK_HZ = 30;
export const TICK_MS = 1000 / 30;
export const SNAPSHOT_HZ = 20;
export const MAX_CATCHUP_STEPS = 5;
export const GRAVITY = 1.2;
export const Z_HIT_RANGE = 14;
export const DOUBLE_TAP_TICKS = 8;
export const COMMAND_WINDOW_TICKS = 12;
export const FALL_KNOCKDOWN = 60;
export const FALL_DECAY_PER_TICK = 1;
export const LYING_TICKS = 30;
export const DEFEND_DAMAGE_MULT = 0.1;
export const DEFEND_KNOCKBACK_MULT = 0.3;
export const MP_MAX = 300;
export const MP_REGEN_PER_TICK = 0.5;
export const HITSTOP_NORMAL = 3;
export const HITSTOP_KNOCKDOWN = 6;
export const HITSTOP_DEFENDED = 1;
export const BURN_DAMAGE = 3;
export const BURN_EVERY = 10;
export const SLOW_MULT = 0.5;
/** px between a holder and the fighter it holds */
export const HOLD_DIST = 36;
/** a hold that has not been thrown by then is let go */
export const HOLD_MAX_TICKS = 60;
/** px per tick a push (shove) moves its target */
export const SHOVE_SPEED = 10;
/** Perfect Guard (CharacterDef.parry): a hit landing this many ticks or fewer after entering defend is parried */
export const PARRY_WINDOW = 4;
/** ticks a parried attacker (fighter or clone) is stunned */
export const PARRY_STUN_TICKS = 20;
/** extra damage when a hit lands on a frozen fighter (the hit also shatters the ice and knocks down) */
export const FREEZE_SHATTER_BONUS = 30;
/** walk/run/z speed multiplier while hasted (move frames also run 1.5x, see updateMove) */
export const HASTE_MULT = 1.4;
/** juggle (H3): each earlier air hit since landing scales a knockdown's launch vy by this */
export const JUGGLE_VY_DECAY = 0.85;
/** juggle: a decayed launch never drops below this vy */
export const JUGGLE_MIN_VY = 4;
/** juggle: from this many air hits since landing on, a hit deals half damage and no longer lifts */
export const JUGGLE_MAX = 4;
/** launchers: a knockdown hit with at least this much lift (and no more push than lift) is boosted, never a throw */
export const LAUNCH_MIN_KBY = 7;
/** launchers: weight-adjusted launch vy is multiplied by this, then limited to LAUNCH_VY_CAP (never lowered) */
export const LAUNCH_VY_BOOST = 1.5;
/** launchers: the boost never takes vy above this (a normal jump is 13) */
export const LAUNCH_VY_CAP = 12;
