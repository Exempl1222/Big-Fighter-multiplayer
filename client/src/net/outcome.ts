import type { World } from '@bf/shared';

export interface Outcome { kind: 'win' | 'draw'; text: string }

/** Match result from the world STATE (so it can be read from the confirmed world without replaying events). Null while running. */
export function outcomeOf(w: Pick<World, 'fighters' | 'over'>): Outcome | null {
  if (!w.over) return null;
  const alive = w.fighters.filter((f) => f.state !== 'ko');
  if (alive.length === 0) return { kind: 'draw', text: 'DRAW' };
  return { kind: 'win', text: `${alive[0]!.def.name.toUpperCase()} WINS` };
}

/** Reports each fighter's KO once, from whichever world it is fed (feed the confirmed one). */
export class KoAnnouncer {
  private readonly seen = new Set<number>();

  fresh(w: Pick<World, 'fighters'>): string[] {
    const out: string[] = [];
    for (const f of w.fighters) {
      if (f.state === 'ko' && !this.seen.has(f.id)) { this.seen.add(f.id); out.push(`${f.def.name.toUpperCase()} KO`); }
    }
    return out;
  }
}
