import Phaser from 'phaser';
import { MP_MAX, TICK_HZ, type Fighter, type World } from '@bf/shared';
import { barColor, hpFraction, sampleLabel } from './hpbar';
import { formatClock } from './net/lobby';
import { teamColor } from './teams';

const BAR_W = 300;
const HUD_DEPTH = 100000;
const COMPACT_COLS = 4;
const COMPACT_GAP = 8;

interface PanelLayout { x: number; y: number; w: number; left: boolean; compact: boolean }

/** Two fighters: the classic left/right panels. More (online matches): rows of compact panels. */
function layoutFor(i: number, n: number): PanelLayout {
  if (n <= 2) return { x: i === 0 ? 20 : 960 - 20 - BAR_W, y: 8, w: BAR_W, left: i === 0, compact: false };
  const cols = Math.min(n, COMPACT_COLS);
  const w = (960 - 40 - COMPACT_GAP * (cols - 1)) / cols;
  return { x: 20 + (i % cols) * (w + COMPACT_GAP), y: 6 + Math.floor(i / cols) * 36, w, left: true, compact: true };
}

class Panel {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly name: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, private readonly lay: PanelLayout, f: Fighter) {
    const { x, y, w, left, compact } = lay;
    this.g = scene.add.graphics().setScrollFactor(0).setDepth(HUD_DEPTH);
    this.name = scene.add
      .text(left ? x : x + w, y, f.def.name.toUpperCase(), { fontSize: compact ? '11px' : '16px', color: '#ffffff', stroke: '#1d1410', strokeThickness: compact ? 3 : 4 })
      .setOrigin(left ? 0 : 1, 0)
      .setDepth(HUD_DEPTH);
  }

  objects(): Phaser.GameObjects.GameObject[] {
    return [this.g, this.name];
  }

  draw(f: Fighter, confirmedKo: boolean, world: Pick<World, 'tick' | 'rules'>): void {
    const { g } = this;
    const { x, y, w, left, compact } = this.lay;
    const name = f.def.name.toUpperCase();
    const respawnIn = f.state === 'ko' && f.respawnAt >= 0 ? Math.max(1, Math.ceil((f.respawnAt - world.tick) / TICK_HZ)) : 0;
    const sample = sampleLabel(f);
    this.name.setText(respawnIn > 0 ? `${name}  respawn ${respawnIn}` : sample ? `${name}  [${sample}]` : name);
    const hpFrac = hpFraction(f.hp, f.def.stats.hp, confirmedKo);
    const mpFrac = Math.max(0, f.mp) / MP_MAX;
    const hpY = y + (compact ? 14 : 22), hpH = compact ? 10 : 18;
    const mpY = hpY + hpH + (compact ? 2 : 6), mpH = compact ? 4 : 8;
    g.clear();
    g.fillStyle(0x000000, 0.6).fillRect(x - 2, hpY - 2, w + 4, hpH + 4);
    g.fillStyle(0x000000, 0.6).fillRect(x - 2, mpY - 2, w + 4, mpH + 4);
    const fill = (frac: number): number => (left ? x : x + w - w * frac);
    g.fillStyle(barColor(f.def.theme.tint), 1).fillRect(fill(hpFrac), hpY, w * hpFrac, hpH);
    g.fillStyle(0x3b82f6, 1).fillRect(fill(mpFrac), mpY, w * mpFrac, mpH);
    if (world.rules.mode === 'teams') {
      g.fillStyle(teamColor(f.team), 1).fillRect(left ? x - 9 : x + w + 5, hpY - 2, 4, mpY + mpH - hpY + 4);
    }
    if (world.rules.stocks > 1) {
      // one pip per stock, filled while still owned, along the far end of the name line
      const r = compact ? 3 : 4, gap = r * 2 + 3;
      for (let i = 0; i < world.rules.stocks; i++) {
        const px = left ? x + w - r - i * gap : x + r + i * gap;
        const py = y + (compact ? 6 : 9);
        if (i < f.stocks) g.fillStyle(0xffe08a, 1).fillCircle(px, py, r);
        else g.lineStyle(1, 0xffe08a, 0.6).strokeCircle(px, py, r);
      }
    }
  }

  destroy(): void {
    this.g.destroy();
    this.name.destroy();
  }
}

/** HP/MP bars for every fighter plus the end-of-match banner. */
export class Hud {
  private readonly panels: Panel[];
  private readonly banner: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;
  private readonly timer: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, world: Pick<World, 'fighters' | 'rules'>) {
    const fighters = world.fighters;
    this.panels = fighters.map((f, i) => new Panel(scene, layoutFor(i, fighters.length), f));
    const few = fighters.length <= 2;
    const rows = Math.ceil(fighters.length / COMPACT_COLS);
    this.timer = scene.add
      .text(480, few ? 8 : 8 + rows * 36, '', { fontSize: few ? '30px' : '22px', color: '#ffffff', stroke: '#000000', strokeThickness: 5 })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(HUD_DEPTH)
      .setVisible(world.rules.timeLimitTicks > 0);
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
    return [...this.panels.flatMap((p) => p.objects()), this.banner, this.hint, this.timer];
  }

  /** Redraw from the fighters of the current world (a rollback replaces them, so never hold references). `confirmed` is the
   *  server-confirmed world when `fighters` are predicted: a bar only empties for a fighter KO'd there. Omit it when
   *  `fighters` already are the authoritative state (local match). */
  update(world: Pick<World, 'fighters' | 'tick' | 'rules'>, confirmed: readonly Fighter[] = world.fighters): void {
    const fighters = world.fighters;
    this.panels.forEach((p, i) => {
      const c = confirmed[i];
      // a KO'd fighter with a respawn pending gets its bar back on respawn; empty it only while KO'd
      p.draw(fighters[i]!, !c || c.state === 'ko' || c.hp <= 0, world);
    });
    const limit = world.rules.timeLimitTicks;
    if (limit > 0) {
      const left = Math.max(0, limit - world.tick);
      this.timer.setText(formatClock(left)).setColor(left <= 10 * TICK_HZ ? '#ff6b6b' : '#ffffff');
    }
  }

  showBanner(text: string, hint?: string): void {
    this.banner.setText(text).setVisible(true);
    if (hint !== undefined) this.hint.setText(hint);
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
    this.timer.destroy();
  }
}
