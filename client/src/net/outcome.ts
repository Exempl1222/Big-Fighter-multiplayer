import { isOut, type MatchResult, type TeamMode, type World } from '@bf/shared';
import { teamName } from '../teams';

export interface Outcome { kind: 'win' | 'draw'; text: string }

type OutcomeWorld = Pick<World, 'fighters' | 'over' | 'result' | 'rules'>;

/** Banner text for a finished match: "TIME! " on a time-out, then the winner (team colour in team mode, else the
 *  winning fighter's name from `fighterOfTeam`) or DRAW. */
export function resultText(r: Pick<MatchResult, 'reason' | 'winnerTeam'>, mode: TeamMode, fighterOfTeam: (team: number) => string | undefined): string {
  const time = r.reason === 'time' ? 'TIME! ' : '';
  if (r.winnerTeam === null) return `${time}DRAW`;
  const who = mode === 'teams' ? `${teamName(r.winnerTeam)} TEAM` : (fighterOfTeam(r.winnerTeam) ?? `TEAM ${r.winnerTeam + 1}`).toUpperCase();
  return `${time}${who} WINS`;
}

/** Match result from the world STATE (so it can be read from the confirmed world without replaying events). Null while running. */
export function outcomeOf(w: OutcomeWorld): Outcome | null {
  if (!w.over) return null;
  let r: Pick<MatchResult, 'reason' | 'winnerTeam'> | null = w.result;
  if (!r) { // a world that ended before results existed: the last team standing
    const alive = new Set(w.fighters.filter((f) => !isOut(f)).map((f) => f.team));
    r = { reason: 'last-team', winnerTeam: alive.size === 1 ? [...alive][0]! : null };
  }
  const text = resultText(r, w.rules.mode, (team) => w.fighters.find((f) => f.team === team)?.def.name);
  return { kind: r.winnerTeam === null ? 'draw' : 'win', text };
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
