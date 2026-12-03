import {
  CHECKSUM_EVERY, SNAPSHOT_EVERY, type ChecksumMsg, type ClientInput, type MatchStart, type SnapshotMsg, type TickInputs,
} from './net';
import type { StageDef } from './schema';
import { checksumWorld, snapshotWorld, type CharacterRegistry } from './snapshot';
import { addFighter, createWorld, step, type World } from './world';

/** Inputs further ahead than this many ticks are dropped (bounds memory against a misbehaving client). */
const MAX_AHEAD_TICKS = 300;
/** Frames beyond this per message are ignored. */
const MAX_FRAMES = 64;

/** Pure authoritative match: buffers inputs per seat and tick, steps the world. No I/O, no clocks. */
export class ServerMatch {
  readonly world: World;
  private readonly seats: number;
  private readonly pending: Map<number, number>[];
  private readonly last: number[];

  /** Seat index = fighter id (seats must be listed in seat order 0..n-1). Spawn = seat index (stage has >= MAX_SEATS spawns; wraps otherwise). */
  constructor(start: MatchStart, stage: StageDef, registry: CharacterRegistry) {
    this.world = createWorld(stage, start.seed);
    const seats = [...start.seats].sort((a, b) => a.seat - b.seat);
    seats.forEach((s, i) => {
      if (s.seat !== i) throw new Error(`seats must be contiguous from 0, got ${s.seat} at ${i}`);
      const def = registry[s.defId];
      if (!def) throw new Error(`unknown character ${s.defId}`);
      addFighter(this.world, def, s.team, i % stage.spawns.length);
    });
    this.seats = seats.length;
    this.pending = seats.map(() => new Map());
    this.last = seats.map(() => 0);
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
      if (got === undefined) lateSeats.push(i); else this.last[i] = got;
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
