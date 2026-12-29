import Phaser from 'phaser';
import type { Difficulty } from '@bf/shared';
import { AUDIO } from '../audio/audio';
import { CAMPAIGN, CAMPAIGN_MAX_SEATS, DIFFICULTIES, DIFFICULTY_LABEL, type CampaignRun } from '../campaignData';
import { getBindings, keyLabel, moveKeys } from '../input/bindings';
import type { FighterView } from '../render/FighterView';
import { ROSTER } from '../roster';
import { drawIdle, menuBackdrop, menuFighter } from '../render/menuBackdrop';
import { onPadKeys } from '../input/padKeys';
import { onKeyDown } from '../ui';

type Row = 'mode' | 'difficulty' | 'players' | 'friends' | 'p1' | 'p2' | 'f1' | 'f2' | 'f3' | 'start';
const FRIEND_ROWS: readonly Row[] = ['f1', 'f2', 'f3'];

/**
 * Campaign setup: difficulty, 1 or 2 local players and their fighters, and up to 3 bot friends (AI allies, 4 fighters at
 * most on the players' side) with theirs. Online co-op is set up from the lobby.
 */
export class CampaignSelectScene extends Phaser.Scene {
  private rush = false;
  private difficulty: Difficulty = 'normal';
  private players = 1;
  private friends = 0;
  private picks = [0, 1];
  /** roster index per bot friend */
  private friendPicks = [2, 3, 4];
  private row = 0;
  private about!: Phaser.GameObjects.Text;
  private texts: Phaser.GameObjects.Text[] = [];
  private previews: (FighterView | null)[] = [null, null];

  constructor() {
    super('campaignSelect');
  }

  private rows(): Row[] {
    return ['mode', 'difficulty', 'players', 'friends', 'p1', ...(this.players === 2 ? ['p2' as const] : []), ...FRIEND_ROWS.slice(0, this.friends), 'start'];
  }

  private maxFriends(): number {
    return CAMPAIGN_MAX_SEATS - this.players;
  }

  create(): void {
    AUDIO.attach(this);
    this.row = 0;
    menuBackdrop(this, 'watchtower-road', 0.65);
    this.add.text(480, 40, 'CAMPAIGN', { fontSize: '48px', color: '#ffffff', stroke: '#000000', strokeThickness: 7 }).setOrigin(0.5);
    this.about = this.add.text(480, 84, '', { fontSize: '15px', color: '#c8c8e0' }).setOrigin(0.5);
    this.texts = Array.from({ length: 9 }, (_, i) => this.add.text(290, 126 + i * 37, '', { fontSize: '24px', color: '#ffffff' }).setOrigin(0, 0.5));
    this.add.text(480, 520, 'Up/Down: choose   Left/Right: change   Enter: start   Esc: back', { fontSize: '14px', color: '#c8c8e0' }).setOrigin(0.5, 1);
    const keys = getBindings().map((m, i) => `P${i + 1}: ${moveKeys(m)}  attack ${keyLabel(m.attack)}  jump ${keyLabel(m.jump)}  defend ${keyLabel(m.defend)}`).join('    ');
    this.add.text(480, 470, `${keys}    Defend+Attack throws a weapon`, { fontSize: '13px', color: '#c8c8e0' }).setOrigin(0.5, 1);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { for (const p of this.previews) p?.destroy(); this.previews = [null, null]; });
    onKeyDown(this, (e) => this.onKey(e));
    onPadKeys(this, (e) => this.onKey(e));
    this.draw();
  }

  override update(): void {
    this.previews.forEach((v, i) => { if (v) drawIdle(this, v, i === 0 ? 150 : 810, 420, i === 0 ? 1 : -1); });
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
      if (row === 'mode') this.rush = !this.rush;
      else if (row === 'difficulty') this.difficulty = DIFFICULTIES[(DIFFICULTIES.indexOf(this.difficulty) + dir + 3) % 3]!;
      else if (row === 'players') {
        this.players = this.players === 1 ? 2 : 1;
        this.friends = Math.min(this.friends, this.maxFriends());
        this.row = Math.min(this.row, this.rows().length - 1);
      } else if (row === 'friends') this.friends = (this.friends + dir + this.maxFriends() + 1) % (this.maxFriends() + 1);
      else if (row === 'p1' || row === 'p2') {
        const i = row === 'p1' ? 0 : 1;
        this.picks[i] = (this.picks[i]! + dir + ROSTER.length) % ROSTER.length;
      } else if (FRIEND_ROWS.includes(row)) {
        const i = FRIEND_ROWS.indexOf(row);
        this.friendPicks[i] = (this.friendPicks[i]! + dir + ROSTER.length) % ROSTER.length;
      }
    } else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ') {
      if (row !== 'start') { this.row = rows.length - 1; this.draw(); return; }
      AUDIO.play({ key: 'ui_select' });
      const seats = [...this.picks.slice(0, this.players), ...this.friendPicks.slice(0, this.friends)];
      const run: CampaignRun = {
        difficulty: this.difficulty, picks: seats.map((i) => ROSTER[i]!.id), bots: this.friends, stage: 0, kos: [], ...(this.rush ? { rush: true } : {}),
      };
      this.scene.start('campaign', run);
      return;
    } else return;
    AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  private draw(): void {
    const rows = this.rows();
    this.about.setText(this.rush ? 'Every boss back to back, on one set of lives and against the clock.' : `${CAMPAIGN.stages.length} stages: waves of the Hollow, then a Hollowed champion. Bot friends fight on your side.`);
    const label = (r: Row): string => {
      if (r === 'mode') return `Mode         < ${this.rush ? 'Boss Rush' : 'Story'} >`;
      if (r === 'difficulty') return `Difficulty   < ${DIFFICULTY_LABEL[this.difficulty]} >`;
      if (r === 'players') return `Players      < ${this.players} >`;
      if (r === 'p1') return `Player 1     < ${ROSTER[this.picks[0]!]!.name} >`;
      if (r === 'p2') return `Player 2     < ${ROSTER[this.picks[1]!]!.name} >`;
      if (r === 'friends') return `Bot friends  < ${this.friends} >`;
      if (FRIEND_ROWS.includes(r)) return `  Bot ${FRIEND_ROWS.indexOf(r) + 1}      < ${ROSTER[this.friendPicks[FRIEND_ROWS.indexOf(r)]!]!.name} >`;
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
      this.previews[i] = menuFighter(this, ROSTER[this.picks[i]!]!.id, 1.8);
    }
  }
}
