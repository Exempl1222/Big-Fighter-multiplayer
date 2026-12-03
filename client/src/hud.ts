import Phaser from 'phaser';
import { MP_MAX, type Fighter } from '@bf/shared';

const BAR_W = 300;
const HUD_DEPTH = 100000;

class Panel {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly name: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, private readonly left: boolean, private readonly f: Fighter) {
    const x = left ? 20 : 960 - 20 - BAR_W;
    this.g = scene.add.graphics().setScrollFactor(0).setDepth(HUD_DEPTH);
    this.name = scene.add
      .text(left ? x : x + BAR_W, 8, f.def.name.toUpperCase(), { fontSize: '16px', color: '#ffffff' })
      .setOrigin(left ? 0 : 1, 0)
      .setDepth(HUD_DEPTH);
  }

  objects(): Phaser.GameObjects.GameObject[] {
    return [this.g, this.name];
  }

  draw(): void {
    const { f, g } = this;
    const x = this.left ? 20 : 960 - 20 - BAR_W;
    const hpFrac = Math.max(0, f.hp) / f.def.stats.hp;
    const mpFrac = Math.max(0, f.mp) / MP_MAX;
    g.clear();
    g.fillStyle(0x000000, 0.6).fillRect(x - 2, 28, BAR_W + 4, 22);
    g.fillStyle(0x000000, 0.6).fillRect(x - 2, 52, BAR_W + 4, 12);
    const fill = (frac: number): number => (this.left ? x : x + BAR_W - BAR_W * frac);
    g.fillStyle(f.def.theme.tint, 1).fillRect(fill(hpFrac), 30, BAR_W * hpFrac, 18);
    g.fillStyle(0x3b82f6, 1).fillRect(fill(mpFrac), 54, BAR_W * mpFrac, 8);
  }

  destroy(): void {
    this.g.destroy();
    this.name.destroy();
  }
}

/** HP/MP bars for both fighters plus the end-of-match banner. */
export class Hud {
  private readonly panels: Panel[];
  private readonly banner: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, fighters: Fighter[]) {
    this.panels = [new Panel(scene, true, fighters[0]!), new Panel(scene, false, fighters[1]!)];
    this.banner = scene.add
      .text(480, 200, '', { fontSize: '64px', color: '#ffffff', stroke: '#000000', strokeThickness: 8, align: 'center' })
      .setOrigin(0.5)
      .setDepth(HUD_DEPTH)
      .setVisible(false);
    this.hint = scene.add
      .text(480, 260, 'Enter: rematch    Esc: character select', { fontSize: '24px', color: '#ffffff', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(HUD_DEPTH)
      .setVisible(false);
  }

  /** Every game object the HUD owns (so a camera can include or ignore them). */
  objects(): Phaser.GameObjects.GameObject[] {
    return [...this.panels.flatMap((p) => p.objects()), this.banner, this.hint];
  }

  update(): void {
    for (const p of this.panels) p.draw();
  }

  showBanner(text: string): void {
    this.banner.setText(text).setVisible(true);
    this.hint.setVisible(true);
  }

  hideBanner(): void {
    this.banner.setVisible(false);
    this.hint.setVisible(false);
  }

  destroy(): void {
    for (const p of this.panels) p.destroy();
    this.banner.destroy();
    this.hint.destroy();
  }
}
