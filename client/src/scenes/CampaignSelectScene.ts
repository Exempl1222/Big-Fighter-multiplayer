import Phaser from 'phaser';
import type { Difficulty } from '@bf/shared';
import { AUDIO } from '../audio/audio';
import { CAMPAIGN, DIFFICULTIES, DIFFICULTY_LABEL, type CampaignRun } from '../campaignData';
import { viewExtras } from '../render/aura';
import { RigView } from '../render/RigView';
import { skinFor } from '../render/skins';
import { RIG, ROSTER } from '../roster';
import { onKeyDown } from '../ui';

type Row = 'difficulty' | 'players' | 'p1' | 'p2' | 'start';

/** Campaign setup: difficulty, 1 or 2 local players and their fighters. Online co-op is set up from the lobby. */
export class CampaignSelectScene extends Phaser.Scene {
  private difficulty: Difficulty = 'normal';
  private players = 1;
  private picks = [0, 1];
  private row = 0;
  private texts: Phaser.GameObjects.Text[] = [];
  private previews: (RigView | null)[] = [null, null];

  constructor() {
    super('campaignSelect');
  }

  private rows(): Row[] {
    return this.players === 2 ? ['difficulty', 'players', 'p1', 'p2', 'start'] : ['difficulty', 'players', 'p1', 'start'];
  }

  create(): void {
    AUDIO.attach(this);
    this.row = 0;
    this.add.text(480, 40, 'CAMPAIGN', { fontSize: '48px', color: '#ffffff', stroke: '#000000', strokeThickness: 7 }).setOrigin(0.5);
    this.add.text(480, 84, `${CAMPAIGN.stages.length} stages: waves of the Hollow, then a Hollowed champion`, { fontSize: '15px', color: '#c8c8e0' }).setOrigin(0.5);
    this.texts = [0, 1, 2, 3, 4].map((i) => this.add.text(300, 140 + i * 52, '', { fontSize: '26px', color: '#ffffff' }).setOrigin(0, 0.5));
    this.add.text(480, 520, 'Up/Down: choose   Left/Right: change   Enter: start   Esc: back', { fontSize: '14px', color: '#9a9ab8' }).setOrigin(0.5, 1);
    this.add.text(480, 470, 'P1: WASD, J attack, K jump, L defend    P2: arrows, comma, period, slash    Defend+Attack throws a weapon', { fontSize: '13px', color: '#9a9ab8' }).setOrigin(0.5, 1);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { for (const p of this.previews) p?.destroy(); this.previews = [null, null]; });
    onKeyDown(this, (e) => this.onKey(e));
    this.draw();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    const rows = this.rows();
    const row = rows[this.row]!;
    const dir = e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : 0;
    if (e.code === 'Escape') { AUDIO.play({ key: 'ui_back' }); this.scene.start('title'); return; }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') this.row = (this.row + rows.length - 1) % rows.length;
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') this.row = (this.row + 1) % rows.length;
    else if (dir !== 0) {
      if (row === 'difficulty') this.difficulty = DIFFICULTIES[(DIFFICULTIES.indexOf(this.difficulty) + dir + 3) % 3]!;
      else if (row === 'players') { this.players = this.players === 1 ? 2 : 1; this.row = Math.min(this.row, this.rows().length - 1); }
      else if (row === 'p1' || row === 'p2') {
        const i = row === 'p1' ? 0 : 1;
        this.picks[i] = (this.picks[i]! + dir + ROSTER.length) % ROSTER.length;
      }
    } else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ') {
      if (row !== 'start') { this.row = rows.length - 1; this.draw(); return; }
      AUDIO.play({ key: 'ui_select' });
      const run: CampaignRun = {
        difficulty: this.difficulty, picks: this.picks.slice(0, this.players).map((i) => ROSTER[i]!.id), stage: 0, kos: [],
      };
      this.scene.start('campaign', run);
      return;
    } else return;
    AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  private draw(): void {
    const rows = this.rows();
    const label = (r: Row): string => {
      if (r === 'difficulty') return `Difficulty   < ${DIFFICULTY_LABEL[this.difficulty]} >`;
      if (r === 'players') return `Players      < ${this.players} >`;
      if (r === 'p1') return `Player 1     < ${ROSTER[this.picks[0]!]!.name} >`;
      if (r === 'p2') return `Player 2     < ${ROSTER[this.picks[1]!]!.name} >`;
      return 'START';
    };
    this.texts.forEach((t, i) => {
      const r = rows[i];
      t.setVisible(r !== undefined);
      if (r) t.setText((i === this.row ? '> ' : '  ') + label(r)).setColor(i === this.row ? '#ffe08a' : '#ffffff');
    });
    for (let i = 0; i < 2; i++) {
      this.previews[i]?.destroy();
      this.previews[i] = null;
      if (i >= this.players) continue;
      const def = ROSTER[this.picks[i]!]!;
      const v = new RigView(this, RIG, def.theme.tint, 1.4, 0, def.weapon, skinFor(def.id), null, viewExtras(def.theme.element));
      v.draw(RIG.poses.idle!, i === 0 ? 1 : -1, i === 0 ? 150 : 810, 360, 10);
      this.previews[i] = v;
    }
  }
}
