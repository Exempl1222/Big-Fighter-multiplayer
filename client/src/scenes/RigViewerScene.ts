import Phaser from 'phaser';
import { lerpPose, validateRig, type Pose, type RigDef } from '@bf/shared';
import rigJson from '../../../data/rigs/humanoid.json';
import { RigView } from '../render/RigView';
import { preloadArt, skinFor } from '../render/skins';
import { viewExtras } from '../render/aura';
import { REGISTRY } from '../gameData';

const TRANSITION_TICKS = 8;
const TICK_MS = 1000 / 30;
const CYCLE = ['idle', 'punchWind', 'punchHit'];

export class RigViewerScene extends Phaser.Scene {
  private rig!: RigDef;
  private view!: RigView;
  private facing: 1 | -1 = 1;
  private fixedPose: string | null = null;
  private tickAcc = 0;
  private cycleTicks = 0;
  private label!: Phaser.GameObjects.Text;

  constructor() {
    super('rig');
  }

  preload(): void {
    preloadArt(this);
  }

  create(): void {
    const res = validateRig(rigJson);
    if (!res.ok) {
      this.add.text(20, 20, 'Invalid rig:\n' + res.errors.join('\n'), { color: '#ff6666', fontSize: '16px' });
      return;
    }
    this.rig = res.value;
    // ?skin=<fighter id> shows that fighter's cutout art instead of the shapes
    const id = new URLSearchParams(location.search).get('skin') ?? '';
    const def = REGISTRY[id];
    this.view = new RigView(this, this.rig, 0x4488cc, 3, 0, def?.weapon, skinFor(id), null, def ? viewExtras(def.theme.element) : undefined);
    this.label = this.add.text(480, 20, '', { fontSize: '18px', color: '#ffffff' }).setOrigin(0.5, 0);
    this.add.text(480, 520, 'Click a pose (or keys 1-9) to hold it, click again to resume cycle. F flips facing.', { fontSize: '14px', color: '#aaaaaa' }).setOrigin(0.5, 1);

    Object.keys(this.rig.poses).forEach((name, i) => {
      const col = i % 7;
      const row = Math.floor(i / 7);
      const b = this.add
        .text(20 + col * 128, 50 + row * 26, `${i < 9 ? i + 1 + ' ' : ''}${name}`, { fontSize: '13px', color: '#ffffff', backgroundColor: '#445' , padding: { x: 4, y: 2 } })
        .setInteractive({ useHandCursor: true });
      b.on('pointerdown', () => this.togglePose(name));
    });
    this.add
      .text(940, 520, 'Flip (F)', { fontSize: '13px', color: '#ffffff', backgroundColor: '#554', padding: { x: 4, y: 2 } })
      .setOrigin(1, 1)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.flip());

    const kb = this.input.keyboard;
    kb?.on('keydown-F', () => this.flip());
    const names = Object.keys(this.rig.poses);
    for (let n = 1; n <= 9; n++) {
      kb?.on(`keydown-${['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'][n - 1]}`, () => {
        const name = names[n - 1];
        if (name) this.togglePose(name);
      });
    }
    this.render();
  }

  private flip(): void {
    this.facing = this.facing === 1 ? -1 : 1;
    this.render();
  }

  private togglePose(name: string): void {
    this.fixedPose = this.fixedPose === name ? null : name;
    this.render();
  }

  override update(_t: number, dt: number): void {
    if (!this.view || this.fixedPose) return;
    this.tickAcc += dt;
    while (this.tickAcc >= TICK_MS) {
      this.tickAcc -= TICK_MS;
      this.cycleTicks++;
    }
    this.render();
  }

  private currentPose(): { pose: Pose; name: string } {
    if (this.fixedPose) return { pose: this.rig.poses[this.fixedPose], name: this.fixedPose };
    const total = CYCLE.length * TRANSITION_TICKS;
    const pos = (this.cycleTicks + this.tickAcc / TICK_MS) % total;
    const seg = Math.floor(pos / TRANSITION_TICKS);
    const t = (pos % TRANSITION_TICKS) / TRANSITION_TICKS;
    const a = CYCLE[seg];
    const b = CYCLE[(seg + 1) % CYCLE.length];
    return { pose: lerpPose(this.rig.poses[a], this.rig.poses[b], t), name: `${a} -> ${b}` };
  }

  private render(): void {
    const { pose, name } = this.currentPose();
    this.view.draw(pose, this.facing, 480, 440, 10);
    this.label.setText(`${name}  facing ${this.facing === 1 ? 'right' : 'left'}`);
  }
}
