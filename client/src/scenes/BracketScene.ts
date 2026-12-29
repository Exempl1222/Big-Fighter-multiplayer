import Phaser from 'phaser';
import { boutSides, champion, recordBout, roundName, type BoutId } from '@bf/shared';
import { announceOutcome, AUDIO } from '../audio/audio';
import { onPadKeys } from '../input/padKeys';
import { drawIdle, menuBackdrop, menuFighter } from '../render/menuBackdrop';
import { drawBracketBoxes } from '../render/bracketView';
import { ROSTER } from '../roster';
import { TOURNEY, boutOf, entrantName, fightBout, hasPlayer, nextBout, type Tourney } from '../tourney';
import { onKeyDown, onUpdate } from '../ui';

/** pause before each bot result, so the bracket fills in one by one */
const REVEAL_MS = 450;

/** The bracket between bouts: bot bouts are fought here unseen, a bout with a player in it starts on Enter. */
export class BracketScene extends Phaser.Scene {
  private t!: Tourney;
  private wait = REVEAL_MS;
  private drawn: Phaser.GameObjects.GameObject[] = [];
  private status!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;

  constructor() {
    super('bracket');
  }

  /** With a finished bout: who won it. */
  init(data: { bout?: BoutId; side?: number }): void {
    this.t = TOURNEY.run!;
    if (data.bout && data.side !== undefined) recordBout(this.t, data.bout, data.side);
  }

  create(): void {
    AUDIO.attach(this);
    AUDIO.music('menu');
    this.wait = REVEAL_MS;
    this.drawn = [];
    menuBackdrop(this, 'harbour-docks', 0.7);
    this.add.text(480, 36, 'TOURNAMENT', { fontSize: '36px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 }).setOrigin(0.5);
    this.status = this.add.text(480, 474, '', { fontSize: '22px', color: '#ffe08a', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5);
    this.hint = this.add.text(480, 520, '', { fontSize: '14px', color: '#c8c8e0' }).setOrigin(0.5, 1);
    onKeyDown(this, (e) => this.onKey(e));
    onPadKeys(this, (e) => this.onKey(e));
    this.draw();
    if (champion(this.t) !== null) this.crown();
  }

  override update(_t: number, dt: number): void {
    const next = nextBout(this.t);
    if (!next || next.players) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = REVEAL_MS;
    recordBout(this.t, next, fightBout(this.t, next, Math.floor(Math.random() * 0x7fffffff) + 1));
    AUDIO.play({ key: 'ui_move' });
    this.draw();
    if (champion(this.t) !== null) this.crown();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (e.code === 'Escape') { AUDIO.play({ key: 'ui_back' }); this.scene.start('tourney'); return; }
    if (e.code !== 'Enter' && e.code !== 'Space' && e.code !== 'KeyJ') return;
    const next = nextBout(this.t);
    if (next && !next.players) return; // bots still fighting
    AUDIO.play({ key: 'ui_select' });
    if (!next) { this.scene.start('tourney'); return; }
    const bout = boutOf(this.t, next);
    this.scene.start('versus', { picks: bout.picks, stageId: bout.stageId, bout });
  }

  /** The champions step into the middle. */
  private crown(): void {
    announceOutcome('win');
    const team = this.t.entrants[champion(this.t)!]!.fighters;
    const views = team.map((f) => menuFighter(this, ROSTER[f.tile]!.id, 1.7));
    onUpdate(this, () => views.forEach((v, i) => drawIdle(this, v, 480 + (views.length === 1 ? 0 : i === 0 ? -45 : 45), 440, i === 0 ? 1 : -1, i)));
  }

  private draw(): void {
    const t = this.t, next = nextBout(t);
    for (const o of this.drawn) o.destroy();
    this.drawn = drawBracketBoxes(this, t, next, (id) => {
      const e = t.entrants[id]!;
      return { defIds: e.fighters.map((f) => ROSTER[f.tile]!.id), label: entrantName(e).replace(' + ', '\n'), player: hasPlayer(e) };
    });
    const champ = champion(t);
    if (champ !== null) this.status.setText(`${entrantName(t.entrants[champ]!).toUpperCase()} ${t.setup.side === 2 ? 'WIN' : 'WINS'} THE TOURNAMENT!`);
    else if (next!.players) this.status.setText(`${roundName(t, next!.round)}: ${boutSides(t, next!).map((id) => entrantName(t.entrants[id]!)).join('  vs  ')}`);
    else this.status.setText(`${roundName(t, next!.round)}: the bots are fighting...`);
    this.hint.setText(champ !== null ? 'Enter: new tournament    Esc: back' : next!.players ? 'Enter: fight    Esc: leave the tournament' : 'Esc: leave the tournament');
  }
}
