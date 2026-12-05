import {
  CHECKSUM_EVERY, SNAPSHOT_EVERY, type ChecksumMsg, type ClientInput, type MatchStart, type SnapshotMsg, type TickInputs,
} from './net';
import { campaignRegistry, createCampaignWorld, type CampaignDef } from './campaign';
import type { StageDef } from './schema';
import { checksumWorld, snapshotWorld, type CharacterRegistry } from './snapshot';
import { addFighter, createWorld, step, type World } from './world';

/** Inputs further ahead than this many ticks are dropped (bounds memory against a misbehaving client). */
const MAX_AHEAD_TICKS = 300;
/** Frames beyond this per message are ignored. */
const MAX_FRAMES = 64;
/** A seat late for more than this many consecutive ticks (1 s) goes neutral until a real input arrives: a dropped socket,
 *  half-open connection or backgrounded tab must not leave a fighter walking or defending forever. */
export const SILENT_NEUTRAL_TICKS = 30;

/** The tick-0 world of a match, built identically on server and clients. Seat index = fighter id (seats must be
 *  contiguous from 0); spawn = seat index (stage has >= MAX_SEATS spawns; wraps otherwise). */
/** The character registry a match runs on: the roster for an arena match; for a co-op campaign match, roster + NPCs + the
 *  run's Hollowed defs. Pass the result to createMatchWorld, ServerMatch and RollbackClient. */
export function matchRegistry(start: MatchStart, roster: CharacterRegistry, npcs: CharacterRegistry, campaign?: CampaignDef): CharacterRegistry {
  if (!start.campaign) return roster;
  if (!campaign) throw new Error('campaign match without campaign data');
  return campaignRegistry({ ...roster, ...npcs }, campaign, start.campaign.difficulty, start.seats.length);
}

/** `registry` comes from matchRegistry; `campaign` is required when start.campaign is set. */
export function createMatchWorld(start: MatchStart, stage: StageDef, registry: CharacterRegistry, campaign?: CampaignDef): World {
  const seats = [...start.seats].sort((a, b) => a.seat - b.seat);
  seats.forEach((s, i) => { if (s.seat !== i) throw new Error(`seats must be contiguous from 0, got ${s.seat} at ${i}`); });
  if (start.campaign) {
    if (!campaign) throw new Error('campaign match without campaign data');
    const c = start.campaign;
    return createCampaignWorld({
      def: campaign, stage: c.stage, difficulty: c.difficulty, players: seats.map((s) => s.defId), registry, stageDef: stage,
      seed: start.seed, ...(c.lives === undefined ? {} : { lives: c.lives }),
    });
  }
  // the registry also lets a scroll summon a helper hero
  const world = createWorld(stage, start.seed, start.rules, registry);
  seats.forEach((s, i) => {
    const def = registry[s.defId];
    if (!def) throw new Error(`unknown character ${s.defId}`);
    addFighter(world, def, s.team, i % stage.spawns.length);
  });
  return world;
}

/** Pure authoritative match: buffers inputs per seat and tick, steps the world. No I/O, no clocks. */
export class ServerMatch {
  readonly world: World;
  private readonly seats: number;
  private readonly pending: Map<number, number>[];
  private readonly last: number[];
  private readonly lateRun: number[];

  /** See createMatchWorld for seat/spawn rules. */
  constructor(start: MatchStart, stage: StageDef, registry: CharacterRegistry, campaign?: CampaignDef) {
    this.world = createMatchWorld(start, stage, registry, campaign);
    this.seats = this.world.fighters.length;
    this.pending = this.world.fighters.map(() => new Map());
    this.last = this.world.fighters.map(() => 0);
    this.lateRun = this.world.fighters.map(() => 0);
  }

  receive(seat: number, msg: ClientInput): void {
    if (!Number.isInteger(seat) || seat < 0 || seat >= this.seats) return;
    if (!msg || !Number.isInteger(msg.fromTick) || !Array.isArray(msg.frames)) return;
    const buf = this.pending[seat];
    const n = Math.min(msg.frames.length, MAX_FRAMES);
    for (let k = 0; k < n; k++) {
      const tick = msg.fromTick + k;
      const f = msg.frames[k];
      if (tick <= this.world.tick || tick > this.world.tick + MAX_AHEAD_TICKS) continue;
      if (typeof f !== 'number' || !Number.isFinite(f)) continue;
      buf.set(tick, Math.trunc(f) & 127);
    }
  }

  step(): { inputs: TickInputs; checksum?: ChecksumMsg; snapshot?: SnapshotMsg } {
    const tick = this.world.tick + 1;
    const inputs: number[] = [];
    const lateSeats: number[] = [];
    const frames: Record<number, number> = {};
    for (let i = 0; i < this.seats; i++) {
      const buf = this.pending[i];
      const got = buf.get(tick);
      if (got === undefined) {
        lateSeats.push(i);
        if (++this.lateRun[i] > SILENT_NEUTRAL_TICKS) this.last[i] = 0;
      } else { this.last[i] = got; this.lateRun[i] = 0; }
      for (const t of buf.keys()) if (t <= tick) buf.delete(t);
      inputs.push(this.last[i]);
      frames[i] = this.last[i];
    }
    step(this.world, frames);
    const out: { inputs: TickInputs; checksum?: ChecksumMsg; snapshot?: SnapshotMsg } = { inputs: { tick, inputs, lateSeats } };
    if (tick % CHECKSUM_EVERY === 0) out.checksum = { tick, sum: checksumWorld(this.world) };
    if (tick % SNAPSHOT_EVERY === 0) out.snapshot = this.snapshot();
    return out;
  }

  snapshot(): SnapshotMsg {
    return { tick: this.world.tick, snap: snapshotWorld(this.world) };
  }
}
