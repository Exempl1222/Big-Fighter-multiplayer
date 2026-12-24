import { describe, expect, it } from 'vitest';
import { framesFor } from '../src/render/frames';
import { BOSSES, ROSTER } from '../src/roster';
import { portraitCrop } from '../src/render/portrait';

describe('menu portraits', () => {
  it('every pickable fighter has idle art and a crop inside it', () => {
    for (const def of [...ROSTER, ...BOSSES]) {
      const set = framesFor(def.id), pose = set?.poses['idle'];
      const f = pose && set!.frames[pose.cycle?.frames[0] ?? pose.frame];
      expect(f, def.id).toBeTruthy();
      for (const [w, h] of [[140, 108], [108, 94], [54, 60]] as const) {
        const c = portraitCrop(f!, w, h);
        expect(c.x, def.id).toBeGreaterThanOrEqual(0);
        expect(c.x + c.w, def.id).toBeLessThanOrEqual(f!.size[0]);
        expect(c.w <= w && c.h === h, def.id).toBe(true);
      }
    }
  });
});
