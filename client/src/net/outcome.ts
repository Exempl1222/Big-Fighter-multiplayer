import { isOut, type World } from '@bf/shared';
import { teamName } from '../teams';

export interface Outcome { kind: 'win' | 'draw'; text: string }

type OutcomeWorld = Pick<World, 'fighters' | 'over' | 'result' | 'rules'>;

/** Banner text for the winning team: its colour in team mode, else the fighter's name. */
export function winnerText(w: Pick<World, 'fighters' | 'rules'>, team: number): string {
  if (w.rules.mode === 'teams') return `${teamName(team)} TEAM WINS`;
  const f = w.fighters.find((x) => x.team === team);
  return `${(f?.def.name ?? `TEAM ${team + 1}`).toUpperCase()} WINS`;
}

/** Match result from the world STATE (so it can be read from the confirmed world without replaying events). Null while running. */
export function outcomeOf(w: OutcomeWorld): Outcome | null {
  if (!w.over) return null;
  const time = w.result?.reason === 'time' ? 'TIME! ' : '';
  let team = w.result ? w.result.winnerTeam : null;
  if (!w.result) { // a world that ended before results existed: the last team standing
    const alive = new Set(w.fighters.filter((f) => !isOut(f)).map((f) => f.team));
    team = alive.size === 1 ? [...alive][0]! : null;
  }
  if (team === null) return { kind: 'draw', text: `${time}DRAW` };
  return { kind: 'win', text: `${time}${winnerText(w, team)}` };
}

/** Reports each lost stock once ("KAEL -1") and the final KO ("KAEL KO"), from whichever world it is fed (feed the confirmed one). */
export class KoAnnouncer {
  private readonly seen = new Map<number, number>();

  fresh(w: Pick<World, 'fighters'>): string[] {
    const out: string[] = [];
    for (const f of w.fighters) {
      const falls = f.stats.falls;
      if (falls <= (this.seen.get(f.id) ?? 0)) continue;
      this.seen.set(f.id, falls);
      out.push(`${f.def.name.toUpperCase()} ${isOut(f) ? 'KO' : '-1'}`);
    }
    return out;
  }
}
