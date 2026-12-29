import type Phaser from 'phaser';
import { TICK_HZ, botLivesLeft, type CampaignState, type MomentKind, type SimEvent, type World } from '@bf/shared';
import { clockText } from './results';

const DEPTH = 100001;

/** The line under STAGE CLEAR: the bonus lives, when there are any, and what is left with them counted in. */
export const clearLine = (c: CampaignState): string => `${c.clearLives ? `+${c.clearLives} lives    ` : ''}Lives left: ${c.lives}`;

const MOMENT_CALLS: Readonly<Record<MomentKind, string>> = {
  market: 'THE MARKET FIGHTS BACK!', barrels: 'LOOSE BARRELS!', arrows: 'ARROW VOLLEY!', eruption: 'THE VOLCANO WAKES!', lightning: 'THE STORM BREAKS!', chandeliers: 'LOOK UP!',
};

/** The call-out as a wave or a signature moment starts, and how long it stays up (null: neither). */
export function waveCall(w: World, e: SimEvent): [string, number] | null {
  if (e.type === 'moment') return [MOMENT_CALLS[e.kind], 1600];
  const run = e.type === 'wave' ? w.campaign?.waves[e.wave - 1] : undefined;
  if (e.type !== 'wave' || !run) return null;
  const names = [...run.bosses, ...(run.rival ? [run.rival] : [])].map((id) => w.defs[id]!.name.toUpperCase()).join(' & ');
  if (names) return [names, 2200];
  if (run.ambush) return ['AMBUSH!', 1600];
  if (run.survive) return [`HOLD OUT ${Math.round(run.survive / TICK_HZ)} SECONDS!`, 2200];
  return [run.spawn.some((id) => id.startsWith('elite-')) ? `WAVE ${e.wave}: ELITE!` : `WAVE ${e.wave}`, 1600];
}

/** Campaign overlay: stage and wave, shared lives (and each bot friend's own), and a bar per living Hollowed boss along the bottom. */
export class CampaignHud {
  private readonly info: Phaser.GameObjects.Text;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly bossNames: Phaser.GameObjects.Text[] = [];
  private readonly toast: Phaser.GameObjects.Text;
  private toastUntil = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.info = scene.add.text(480, 66, '', { fontSize: '16px', color: '#ffffff', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5, 0).setDepth(DEPTH);
    this.g = scene.add.graphics().setDepth(DEPTH);
    for (let i = 0; i < 2; i++) {
      this.bossNames.push(scene.add.text(0, 0, '', { fontSize: '14px', color: '#e8d8ff', stroke: '#000000', strokeThickness: 4 }).setDepth(DEPTH));
    }
    this.toast = scene.add.text(480, 150, '', { fontSize: '40px', color: '#ffe08a', stroke: '#000000', strokeThickness: 7 }).setOrigin(0.5).setDepth(DEPTH).setVisible(false);
    scene.cameras.main.ignore(this.objects());
  }

  objects(): Phaser.GameObjects.GameObject[] {
    return [this.info, this.g, ...this.bossNames, this.toast];
  }

  /** A short centred message (wave start, boss entrance). */
  flash(text: string, ms = 1600): void {
    this.toast.setText(text).setVisible(true);
    this.toastUntil = this.scene.time.now + ms;
  }

  update(w: World): void {
    const c = w.campaign;
    if (!c) return;
    const wave = c.wave < 0 ? 'Get ready' : `Wave ${c.wave + 1} / ${c.waves.length}`;
    // bot friends keep their own lives: "Bots: Rook 2  Pyra out"
    const bots = botLivesLeft(w).map((l, i) => `${w.fighters[c.botSeats![i]!]!.def.name} ${l < 0 ? 'out' : l}`);
    const hold = c.survive ? `    HOLD OUT ${clockText(c.survive)}` : '';
    this.info.setText(`${c.name}    ${wave}${hold}    Lives ${c.lives}${bots.length ? `    Bots: ${bots.join('  ')}` : ''}`);
    if (this.toast.visible && this.scene.time.now > this.toastUntil) this.toast.setVisible(false);
    const g = this.g.clear();
    const bosses = c.bossIds.map((id) => w.fighters[id]!).filter((f) => f.state !== 'ko');
    const w0 = bosses.length > 1 ? 400 : 640, gap = 20;
    const x0 = 480 - (bosses.length * w0 + (bosses.length - 1) * gap) / 2;
    this.bossNames.forEach((t, i) => {
      const f = bosses[i];
      t.setVisible(!!f);
      if (!f) return;
      const x = x0 + i * (w0 + gap), y = 508;
      const frac = Math.max(0, f.hp) / f.def.stats.hp;
      g.fillStyle(0x000000, 0.65).fillRect(x - 2, y - 2, w0 + 4, 16);
      g.fillStyle(0x7a4fd0, 1).fillRect(x, y, w0 * frac, 12);
      g.lineStyle(1, 0xd9b8ff, 0.8).strokeRect(x - 2, y - 2, w0 + 4, 16);
      t.setText(f.def.name.toUpperCase()).setPosition(x, y - 20);
    });
  }

  destroy(): void {
    for (const o of this.objects()) o.destroy();
  }
}
