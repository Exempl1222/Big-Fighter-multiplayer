// Debug overlay (`?boxes=1`): the sim's real boxes drawn over the match, so hitbox size reports can be checked by eye.
// Pure (no Phaser): boxesFor lists the boxes in world space; MatchView draws them.
import { Z_HIT_RANGE, chargedHitbox, moveOf, type Fighter, type World } from '@bf/shared';

/** Mirrors the sim's isInvulnerable (down, getting up, fresh respawn, an invuln frame): those hurtboxes are drawn faded. */
const untouchable = (f: Fighter): boolean => f.state === 'lying' || f.state === 'getUp' || f.respawnInvuln > 0
  || (f.state === 'move' && f.moveId !== null && moveOf(f, f.moveId)?.frames[f.frameIndex]?.invuln === true);

export type BoxKind = 'hurt' | 'hit' | 'grab' | 'projectile';
/** World-space box: x0..x1 across, y0..y1 height, at depth z, reaching zRange in depth. */
export interface DebugBox { kind: BoxKind; x0: number; x1: number; y0: number; y1: number; z: number; zRange: number; faded: boolean }

export const BOX_COLORS: Readonly<Record<BoxKind, number>> = { hurt: 0x3fa0ff, hit: 0xff3030, grab: 0xffd23a, projectile: 0xff8a2b };

export const boxesEnabled = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('boxes') === '1';

export function boxesFor(w: World): DebugBox[] {
  const out: DebugBox[] = [];
  for (const f of w.fighters) {
    if (f.state === 'ko') continue;
    const hurt = f.def.stats.hurtbox;
    out.push({ kind: 'hurt', x0: f.x - hurt.w / 2, x1: f.x + hurt.w / 2, y0: f.y, y1: f.y + hurt.h, z: f.z, zRange: 0, faded: untouchable(f) });
    if (f.state !== 'move' || f.moveId === null) continue;
    const frame = moveOf(f, f.moveId)?.frames[f.frameIndex];
    const place = (b: { x: number; y: number; w: number; h: number }) => {
      const x0 = f.facing === 1 ? f.x + b.x : f.x - b.x - b.w;
      return { x0, x1: x0 + b.w, y0: f.y + b.y, y1: f.y + b.y + b.h, z: f.z };
    };
    if (frame?.hitbox) {
      const hb = chargedHitbox(f, frame.hitbox);
      out.push({ kind: 'hit', ...place(hb), zRange: hb.zRange ?? Z_HIT_RANGE, faded: false });
    }
    if (frame?.grab) out.push({ kind: 'grab', ...place(frame.grab), zRange: Z_HIT_RANGE, faded: false });
  }
  for (const p of w.projectiles) {
    out.push({ kind: 'projectile', x0: p.x - p.def.w / 2, x1: p.x + p.def.w / 2, y0: p.y, y1: p.y + p.def.h, z: p.z, zRange: p.def.zRange ?? Z_HIT_RANGE, faded: !p.armed });
  }
  return out;
}
