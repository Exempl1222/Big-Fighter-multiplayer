import type Phaser from 'phaser';
import type { World } from '@bf/shared';
import { frameTextureKey, framesFor } from './frames';

/**
 * Stage 6: Malcor waits on the throne while the players walk in, rises, turns and leaps down to the spot the fight
 * starts on. The sim only waits (CampaignState.entrance); this draws the wait from the intro countdown, so local,
 * online and rolled-back frames all show the same thing.
 */
export const BEATS = { rise: 50, turn: 66, leap: 86, land: 108, stand: 120 } as const;
/** the platform under the throne's seat, above the floor's back edge (the throne art's top step) */
export const DAIS_HEIGHT = 90;
const LEAP_HEIGHT = 46;

export interface EntranceFrame { pose: string; y: number; z: number; /** 0 seated .. 5 standing on the floor */ beat: number }

/** Where he is and which sprite pose shows, `t` ticks into the intro; `z` is the depth he lands at. */
export function entranceAt(t: number, z: number): EntranceFrame {
  if (t < BEATS.rise) return { pose: 'intro:sit', y: DAIS_HEIGHT, z: 0, beat: 0 };
  if (t < BEATS.turn) return { pose: 'intro:rise', y: DAIS_HEIGHT, z: 0, beat: 1 };
  if (t < BEATS.leap) return { pose: 'intro:turn', y: DAIS_HEIGHT, z: 0, beat: 2 };
  if (t < BEATS.land) {
    const k = (t - BEATS.leap) / (BEATS.land - BEATS.leap);
    return { pose: k < 0.3 ? 'jump:rise' : k < 0.6 ? 'jump' : 'jump:fall', y: DAIS_HEIGHT * (1 - k * k) + LEAP_HEIGHT * 4 * k * (1 - k), z: z * k, beat: 3 };
  }
  return { pose: t < BEATS.stand ? 'crouch' : 'idle', y: 0, z, beat: t < BEATS.stand ? 4 : 5 };
}

/** The boss making an entrance right now: his def id, where the fight will start and ticks into the intro. */
export function entranceOf(w: World): { boss: string; x: number; z: number; t: number } | null {
  const c = w.campaign;
  const boss = c?.waves[0]?.bosses[0];
  if (!c?.entrance || c.phase !== 'intro' || !boss) return null;
  return { boss, x: c.entrance.x, z: c.entrance.z, t: c.entrance.ticks - c.timer };
}

/** Draws the entrance; `onBeat` fires once as each new beat begins. */
export class EntranceView {
  private img: Phaser.GameObjects.Image | null = null;
  private seen = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly hideFromHud: (o: Phaser.GameObjects.GameObject) => void, private readonly onBeat: (beat: number, x: number, z: number) => void) {}

  update(w: World, project: (x: number, y: number, z: number) => [number, number], shadows: Phaser.GameObjects.Graphics): void {
    const e = entranceOf(w);
    const set = e && framesFor(e.boss);
    if (!e || !set) { this.img?.setVisible(false); return; }
    const at = entranceAt(e.t, e.z);
    const def = w.defs[e.boss]!;
    const f = set.frames[set.poses[at.pose]!.frame]!;
    this.img ??= this.scene.add.image(0, 0, frameTextureKey(set, f.image));
    this.hideFromHud(this.img);
    const near = w.fighters.reduce<number | null>((x, p) => (p.state !== 'ko' && (x === null || Math.abs(p.x - e.x) < Math.abs(x - e.x)) ? p.x : x), null);
    const flip = at.beat >= 2 && near !== null && near < e.x ? -1 : 1; // he turns to the nearest player
    const [sx, sy] = project(e.x, at.y, at.z);
    const k = set.scale * def.rigScale;
    // on the steps he is part of the scenery, behind every fighter
    this.img.setTexture(frameTextureKey(set, f.image)).setOrigin(f.anchor[0] / f.size[0], f.anchor[1] / f.size[1])
      .setPosition(sx, sy).setScale(flip * k, k).setDepth(at.beat < 3 ? -2 : at.z).setVisible(true);
    if (at.beat >= 3) {
      const [gx, gy] = project(e.x, 0, at.z);
      shadows.fillEllipse(gx, gy, 60 * def.rigScale, 14);
    }
    if (at.beat > this.seen) { this.seen = at.beat; this.onBeat(at.beat, e.x, at.z); }
  }

  destroy(): void { this.img?.destroy(); }
}
