import Phaser from 'phaser';
import { BOT_DIFFICULTIES } from '@bf/shared';
import { AUDIO } from '../audio/audio';
import { DIFFICULTY_LABEL } from '../campaignData';
import { onPadKeys } from '../input/padKeys';
import { LOCAL_LIVES } from '../localSetup';
import { drawIdle, menuBackdrop, menuFighter } from '../render/menuBackdrop';
import type { FighterView } from '../render/FighterView';
import { ROSTER } from '../roster';
import { TOURNEY, newTourney, type TourneySetup } from '../tourney';
import { onKeyDown } from '../ui';

interface Row { label: string; value: string; change(dir: 1 | -1): void }

const next = <T>(list: readonly T[], cur: T, dir: 1 | -1): T => list[(list.indexOf(cur) + dir + list.length) % list.length]!;

/** Tournament setup: 1v1 or 2v2, how many sides, who plays. */
export class TourneyScene extends Phaser.Scene {
  private row = 0;
  private texts: Phaser.GameObjects.Text[] = [];
  private previews: FighterView[] = [];

  constructor() {
    super('tourney');
  }

  /** The rows this setup needs, top to bottom; after them comes START. */
  private rows(): Row[] {
    const s: TourneySetup = TOURNEY.setup;
    const fighter = (label: string, list: [number, number], i: 0 | 1): Row =>
      ({ label, value: ROSTER[list[i]]!.name, change: (dir) => { list[i] = (list[i] + dir + ROSTER.length) % ROSTER.length; } });
    const pairs = s.side === 2, mates = pairs && !(s.players === 2 && s.together);
    return [
      { label: 'Format', value: pairs ? '2 v 2' : '1 v 1', change: () => { s.side = pairs ? 1 : 2; } },
      { label: pairs ? 'Teams' : 'Fighters', value: String(s.sides), change: () => { s.sides = s.sides === 8 ? 4 : 8; } },
      { label: 'Players', value: String(s.players), change: () => { s.players = s.players === 1 ? 2 : 1; } },
      ...(pairs && s.players === 2 ? [{ label: 'P1 and P2', value: s.together ? 'One team' : 'Rivals', change: () => { s.together = !s.together; } }] : []),
      fighter('Player 1', s.picks, 0), ...(mates ? [fighter('  Partner', s.mates, 0)] : []),
      ...(s.players === 2 ? [fighter('Player 2', s.picks, 1), ...(mates ? [fighter('  Partner', s.mates, 1)] : [])] : []),
      { label: 'Bots', value: DIFFICULTY_LABEL[s.level], change: (dir) => { s.level = next(BOT_DIFFICULTIES, s.level, dir); } },
      { label: 'Lives', value: String(s.lives), change: (dir) => { s.lives = next(LOCAL_LIVES, s.lives, dir); } },
    ];
  }

  create(): void {
    AUDIO.attach(this);
    AUDIO.music('menu');
    this.row = 0;
    this.previews = [];
    menuBackdrop(this, 'harbour-docks', 0.6);
    this.add.text(480, 40, 'TOURNAMENT', { fontSize: '48px', color: '#ffffff', stroke: '#000000', strokeThickness: 7 }).setOrigin(0.5);
    this.add.text(480, 84, 'Win and go through, lose and you are out. The bots fight each other for real too.', { fontSize: '15px', color: '#c8c8e0' }).setOrigin(0.5);
    this.texts = Array.from({ length: 11 }, (_, i) => this.add.text(310, 122 + i * 35, '', { fontSize: '22px', color: '#ffffff' }).setOrigin(0, 0.5));
    this.add.text(480, 526, 'Up/Down: choose   Left/Right: change   Enter: start   Esc: back', { fontSize: '14px', color: '#c8c8e0' }).setOrigin(0.5, 1);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { for (const p of this.previews) p.destroy(); this.previews = []; });
    onKeyDown(this, (e) => this.onKey(e));
    onPadKeys(this, (e) => this.onKey(e));
    this.draw();
  }

  override update(): void {
    this.previews.forEach((v, i) => drawIdle(this, v, i === 0 ? 150 : 810, 430, i === 0 ? 1 : -1));
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    const rows = this.rows(), n = rows.length + 1;
    const dir = e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : 0;
    if (e.code === 'Escape') { AUDIO.play({ key: 'ui_back' }); this.scene.start('title'); return; }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') this.row = (this.row + n - 1) % n;
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') this.row = (this.row + 1) % n;
    else if (dir !== 0) rows[this.row]?.change(dir);
    else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ') {
      if (this.row === rows.length) {
        AUDIO.play({ key: 'ui_select' });
        TOURNEY.run = newTourney(TOURNEY.setup, Math.random);
        this.scene.start('bracket');
        return;
      }
      this.row = rows.length;
    } else return;
    AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  private draw(): void {
    const rows = this.rows();
    this.texts.forEach((t, i) => {
      const r = rows[i];
      t.setText(`${i === this.row ? '> ' : '  '}${r ? `${r.label.padEnd(12)}< ${r.value} >` : i === rows.length ? 'START' : ''}`).setColor(i === this.row ? '#ffe08a' : '#ffffff').setVisible(i <= rows.length);
    });
    for (const p of this.previews) p.destroy();
    const { setup } = TOURNEY;
    // the second figure: player 2, or player 1's partner
    const second = setup.players === 2 ? setup.picks[1] : setup.side === 2 ? setup.mates[0] : null;
    this.previews = [setup.picks[0], ...(second === null ? [] : [second])].map((i) => menuFighter(this, ROSTER[i]!.id, 1.8));
  }
}
