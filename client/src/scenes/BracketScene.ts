import Phaser from 'phaser';
import { announceOutcome, AUDIO } from '../audio/audio';
import { onPadKeys } from '../input/padKeys';
import { drawIdle, menuBackdrop, menuFighter } from '../render/menuBackdrop';
import { addPortrait } from '../render/portrait';
import { ROSTER } from '../roster';
import { TOURNEY, boutOf, boutSides, champion, entrantName, fightBout, hasPlayer, isBeaten, nextBout, recordBout, roundName, type BoutId, type Tourney } from '../tourney';
import { onKeyDown, onUpdate } from '../ui';

const BOX_W = 172, BOX_H = 58, PIC = 50;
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

  /** Top left of the box for slot `i` of round `r`: half the bracket on each side, the finalists in the middle, the champion above them. */
  private box(r: number, i: number): { x: number; y: number } {
    const n = this.t.rounds[r]!.length, first = this.t.rounds[0]!.length;
    if (n === 1) return { x: 480 - BOX_W / 2, y: 76 };
    if (n === 2) return { x: 480 - BOX_W / 2, y: i === 0 ? 170 : 238 };
    const half = n / 2, right = i >= half, k = i % half, step = (first === 8 ? 80 : 160) * 2 ** r;
    const x = (first === 8 ? 14 : 60) + r * (BOX_W + 14);
    return { x: right ? 960 - BOX_W - x : x, y: 105 + step / 2 + k * step - BOX_H / 2 + (first === 8 ? 0 : 20) };
  }

  private draw(): void {
    const t = this.t, next = nextBout(t);
    for (const o of this.drawn) o.destroy();
    const before = new Set(this.children.list);
    const g = this.add.graphics();
    const up: number[] = next ? boutSides(t, next) : [];
    t.rounds.forEach((slots, r) => slots.forEach((id, i) => {
      const { x, y } = this.box(r, i), e = id === null ? null : t.entrants[id]!;
      const live = e !== null && next?.round === r && up.includes(id!), out = e !== null && isBeaten(t, id!);
      g.fillStyle(e && hasPlayer(e) ? 0x4a4a7a : 0x24243a, out ? 0.55 : 0.92).fillRect(x, y, BOX_W, BOX_H);
      g.lineStyle(live || slots.length === 1 ? 3 : 1, live || slots.length === 1 ? 0xffe08a : 0x6a6a8a, 1).strokeRect(x, y, BOX_W, BOX_H);
      if (!e) { this.add.text(x + BOX_W / 2, y + BOX_H / 2, slots.length === 1 ? 'CHAMPION' : '?', { fontSize: '16px', color: '#8a8aa8' }).setOrigin(0.5); return; }
      e.fighters.forEach((f, k) => addPortrait(this, ROSTER[f.tile]!.id, x + 4 + k * PIC, y + 4, PIC, PIC).setAlpha(out ? 0.35 : 1));
      this.add.text(x + 10 + e.fighters.length * PIC, y + BOX_H / 2, entrantName(e).replace(' + ', '\n'), { fontSize: e.fighters.length > 1 ? '11px' : '14px', color: out ? '#8a8aa8' : '#ffffff' }).setOrigin(0, 0.5);
    }));
    this.drawn = this.children.list.filter((o) => !before.has(o));
    const champ = champion(t);
    if (champ !== null) this.status.setText(`${entrantName(t.entrants[champ]!).toUpperCase()} ${t.setup.side === 2 ? 'WIN' : 'WINS'} THE TOURNAMENT!`);
    else if (next!.players) this.status.setText(`${roundName(t, next!.round)}: ${up.map((id) => entrantName(t.entrants[id]!)).join('  vs  ')}`);
    else this.status.setText(`${roundName(t, next!.round)}: the bots are fighting...`);
    this.hint.setText(champ !== null ? 'Enter: new tournament    Esc: back' : next!.players ? 'Enter: fight    Esc: leave the tournament' : 'Esc: leave the tournament');
  }
}
