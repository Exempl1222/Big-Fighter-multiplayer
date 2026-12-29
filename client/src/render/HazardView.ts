import type Phaser from 'phaser';
import { HAZARDS, type Hazard } from '@bf/shared';
import { stageTexKey } from './backdrop';
import { FLOOR_SQUASH, FX_ANIMS, eruptHeight, fxAnimKey, placeFxAnim } from './fxAnim';
import { itemKey, itemScale } from './itemArt';

type Project = (x: number, y: number, z: number) => [number, number];

/** The two bolts of the keep's sky, without the glow round them: where the bolt starts, where its tip is, and how far its top is to the side of that. */
const BOLTS = [{ image: 'bolt_left', top: 126, tip: [187, 298], lean: 8 }, { image: 'bolt_right', top: 149, tip: [175, 298], lean: -7 }] as const;
/** Colour of the mark a hazard puts on the floor. */
const MARKS = { arrows: 0xf0e6c8, eruption: 0xff7a2b, lightning: 0xd9b8ff, chandeliers: 0xffd76a } as const;
/** ticks a falling thing takes to come down: the end of its warning */
const FALL = { arrows: 9, eruption: 12, chandeliers: 14 } as const;
const CROWN_TOP = 64;

interface Parts { mark: Phaser.GameObjects.Container | null; body: Phaser.GameObjects.Image; extra: Phaser.GameObjects.Image | null }

/** A stage's signature moment (shared/src/moments.ts), drawn from the sim's own ticks: the mark on the floor, what comes down on it, what is left. */
export class HazardViews {
  private readonly live = new Map<number, Parts>();

  constructor(private readonly scene: Phaser.Scene, private readonly onCreate: (o: Phaser.GameObjects.GameObject) => void) {}

  update(shots: readonly Hazard[], project: Project, shadows: Phaser.GameObjects.Graphics): void {
    for (const s of shots) {
      let p = this.live.get(s.id);
      if (!p) this.live.set(s.id, (p = this.make(s)));
      this.draw(s, p, project, shadows);
    }
    for (const [id, p] of this.live) if (!shots.some((s) => s.id === id)) { this.drop(p); this.live.delete(id); }
  }

  private add<T extends Phaser.GameObjects.GameObject>(o: T): T { this.onCreate(o); return o; }

  private make(s: Hazard): Parts {
    const img = (key: string) => this.add(this.scene.add.image(0, 0, key).setVisible(false));
    const mark = s.kind === 'barrels' ? null : this.add(this.scene.add.container(0, 0, [this.scene.add.image(0, 0, fxAnimKey('floorRing')).setTint(MARKS[s.kind])]));
    switch (s.kind) {
      case 'barrels': return { mark, body: img(itemKey('barrel')), extra: null };
      case 'arrows': return { mark, body: img(fxAnimKey('arrow')), extra: null };
      case 'eruption': return { mark, body: img(fxAnimKey('flame')), extra: img(fxAnimKey('fireBolt')) };
      case 'lightning': return { mark, body: img(stageTexKey('hollow-keep', BOLTS[s.id % 2]!.image)), extra: img(stageTexKey('hollow-keep', BOLTS[s.id % 2]!.image)) };
      case 'chandeliers': return { mark, body: img(stageTexKey('hollow-throne', 'crown_chandelier')), extra: null };
    }
  }

  private draw(s: Hazard, p: Parts, project: Project, shadows: Phaser.GameObjects.Graphics): void {
    const spec = HAZARDS[s.kind], [sx, gy] = project(s.x, 0, s.z), left = spec.life - s.age;
    const fade = Math.max(0, Math.min(1, left / 8)), lean = s.id % 2 ? 1 : -1;
    if (p.mark && s.kind !== 'barrels') {
      // the ground that will be hit, filled in, so it reads on every floor
      if (s.warn > 0) shadows.fillStyle(MARKS[s.kind], 0.28).fillEllipse(sx, gy, spec.w * 2, spec.w * 2 * FLOOR_SQUASH).fillStyle(0x000000, 0.35);
      // closes in on the spot as the time runs out
      const k = (spec.w * 2 * (1 + (0.6 * s.warn) / spec.warn)) / FX_ANIMS.floorRing.body[2]!;
      (p.mark.list[0] as Phaser.GameObjects.Image).setAngle(s.warn * 3);
      p.mark.setPosition(sx, gy).setScale(k, k * FLOOR_SQUASH).setDepth(-0.5).setVisible(s.warn > 0).setAlpha(Math.min(1, (spec.warn - s.warn + 2) / 8));
    }
    /** 0 as it starts to fall, 1 on the floor */
    const fallen = (ticks: number): number => (s.warn > 0 ? 1 - s.warn / ticks : 1);
    switch (s.kind) {
      case 'barrels': {
        const g = p.body, k = itemScale(g, 'barrel'), hop = Math.abs(Math.sin(s.age * 0.35)) * 5;
        shadows.fillEllipse(sx, gy, 44, 8);
        g.setVisible(s.warn === 0).setPosition(sx, gy - (g.height * k) / 2 - hop).setScale(k).setAngle(s.age * 17 * Math.sign(s.vx)).setDepth(s.z);
        return;
      }
      case 'arrows': {
        // every arrow of a volley comes in on the same slant, and stays in the ground where it struck
        const t = fallen(FALL.arrows), steep = 1.15 + (s.id % 3) * 0.05, away = (1 - t) * 420, k = 0.75;
        p.body.setVisible(t >= 0).setOrigin(0.95, 0.5).setScale(k).setRotation(steep).setAlpha(fade).setDepth(s.z)
          .setPosition(sx - Math.cos(steep) * away, gy + 4 - Math.sin(steep) * away);
        return;
      }
      case 'eruption': {
        const t = fallen(FALL.eruption), away = (1 - t) * 460, a = Math.PI / 2 - lean * 0.35;
        p.extra!.setVisible(s.warn > 0 && t >= 0).setRotation(a).setScale(1.1).setDepth(s.z).setPosition(sx - Math.cos(a) * away, gy - 14 - Math.sin(a) * away);
        if (s.warn === 0) placeFxAnim(p.body, 'flame', s.age + s.id * 3, sx, gy, (84 + (s.id % 3) * 14) * eruptHeight(s.age, left), lean < 0).setDepth(s.z + 0.3);
        return;
      }
      case 'lightning': {
        // one bolt on top of another, so it comes out of the sky and not out of thin air
        const b = BOLTS[s.id % 2]!, k = 1.7, tall = b.tip[1] - b.top;
        [p.body, p.extra!].forEach((img, i) => img.setVisible(s.warn === 0).setCrop(0, b.top, img.width, tall).setOrigin(b.tip[0] / img.width, b.tip[1] / img.height)
          .setPosition(sx + i * b.lean * k, gy - i * tall * k).setScale(k).setDepth(s.z + 0.3).setAlpha(Math.min(1, left / 9)));
        return;
      }
      case 'chandeliers': {
        const t = fallen(FALL.chandeliers), img = p.body, k = 1.05;
        if (t >= 0) shadows.fillEllipse(sx, gy, spec.w * 2 * (0.4 + 0.6 * t), 22);
        // down, only the crown is left: it tips over a little and fades
        if (s.warn === 0) img.setCrop(0, CROWN_TOP, img.width, img.height - CROWN_TOP);
        img.setVisible(t >= 0).setOrigin(0.5, 1).setScale(k).setPosition(sx, gy + 8 - (1 - t * t) * 420).setAngle(s.warn > 0 ? 0 : lean * Math.min(6, s.age * 2)).setAlpha(fade).setDepth(s.z);
      }
    }
  }

  private drop(p: Parts): void { p.mark?.destroy(); p.body.destroy(); p.extra?.destroy(); }
  destroy(): void { for (const p of this.live.values()) this.drop(p); this.live.clear(); }
}
