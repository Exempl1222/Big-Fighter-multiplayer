import Phaser from 'phaser';
import { boutSides, champion, isBeaten, roundName, type BracketMsg } from '@bf/shared';
import { announceOutcome, AUDIO } from '../audio/audio';
import { onPadKeys } from '../input/padKeys';
import { entrantLabel, seatsOf } from '../net/bracket';
import { watchDrop } from '../net/dropWatch';
import type { NetClient } from '../net/NetClient';
import { drawBracketBoxes } from '../render/bracketView';
import { drawIdle, menuBackdrop, menuFighter } from '../render/menuBackdrop';
import { onKeyDown, onUpdate } from '../ui';

/** The bracket of an online tournament, between bouts. The server decides everything; this shows it and follows the next bout into its match. */
export class OnlineBracketScene extends Phaser.Scene {
  private net!: NetClient;
  private drawn: Phaser.GameObjects.GameObject[] = [];
  private status!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private crowned = false;
  /** when the next player's bout starts, by this machine's clock (0 = not known) */
  private startsAt = 0;

  constructor() {
    super('online-bracket');
  }

  init(data: { net: NetClient }): void {
    this.net = data.net;
  }

  create(): void {
    const net = this.net;
    if (!net.bracket) { this.scene.start(net.started ? 'online' : 'lobby', { net }); return; }
    AUDIO.attach(this);
    AUDIO.music('menu');
    this.drawn = [];
    this.crowned = false;
    menuBackdrop(this, 'harbour-docks', 0.7);
    this.add.text(480, 36, 'TOURNAMENT', { fontSize: '36px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 }).setOrigin(0.5);
    this.status = this.add.text(480, 474, '', { fontSize: '22px', color: '#ffe08a', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5);
    this.hint = this.add.text(480, 520, '', { fontSize: '14px', color: '#c8c8e0' }).setOrigin(0.5, 1);
    const notice = this.add.text(480, 270, '', { fontSize: '48px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 }).setOrigin(0.5).setDepth(20);
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      if (e.code === 'Escape') { net.leave(); this.scene.start('title'); }
      else if (e.code === 'Enter' && this.crowned) net.send('rematch');
    };
    onKeyDown(this, onKey);
    onPadKeys(this, onKey);
    const off = [
      net.on('bracket', (m) => this.show(m)),
      net.on('start', () => { if (this.scene.isActive()) this.scene.start('online', { net }); }),
      net.on('lobby', (l) => { if (!this.scene.isActive()) return; if (l.phase === 'lobby') this.scene.start('lobby', { net }); else if (net.bracket) this.show(net.bracket); }),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { for (const f of off) f(); });
    watchDrop(this, net, (text) => notice.setText(text));
    this.show(net.bracket);
  }

  private show(t: BracketMsg): void {
    const seats = this.net.lobby?.seats ?? [], mine = this.net.seats;
    this.startsAt = t.startsIn === null ? 0 : this.net.bracketAt + t.startsIn * 1000;
    for (const o of this.drawn) o.destroy();
    this.drawn = drawBracketBoxes(this, t, t.next, (e) => ({
      defIds: seatsOf(seats, e).map((s) => s.defId), label: entrantLabel(seats, e, mine, '\n'), player: seatsOf(seats, e).some((s) => mine.includes(s.seat)),
    }));
    this.countdown();
    const champ = champion(t);
    if (champ === null || this.crowned) return;
    this.crowned = true;
    announceOutcome('win');
    const views = seatsOf(seats, champ).map((s) => menuFighter(this, s.defId, 1.7));
    onUpdate(this, () => views.forEach((v, i) => drawIdle(this, v, 480 + (views.length === 1 ? 0 : i === 0 ? -45 : 45), 440, i === 0 ? 1 : -1, i)));
  }

  override update(): void { this.countdown(); }

  private countdown(): void {
    const t = this.net.bracket;
    if (!t) return;
    const seats = this.net.lobby?.seats ?? [], mine = this.net.seats, champ = champion(t);
    if (champ !== null) {
      const me = seatsOf(seats, champ).some((s) => mine.includes(s.seat));
      this.status.setText(`${entrantLabel(seats, champ, mine).toUpperCase()} ${me || t.side === 2 ? 'WIN' : 'WINS'} THE TOURNAMENT!`);
      this.hint.setText('Enter: back to the lobby (for everyone)    Esc: leave');
      return;
    }
    const pair = boutSides(t, t.next!), up = pair.map((e) => entrantLabel(seats, e, mine)).join('  vs  ');
    const secs = Math.max(0, Math.ceil((this.startsAt - performance.now()) / 1000));
    this.status.setText(!t.next!.players ? `${roundName(t, t.next!.round)}: the bots are fighting...` : `${roundName(t, t.next!.round)}: ${up}${this.startsAt ? `    in ${secs}` : ''}`);
    const playing = pair.some((e) => seatsOf(seats, e).some((s) => mine.includes(s.seat)));
    const beaten = seats.filter((s) => mine.includes(s.seat)).every((s) => isBeaten(t, s.team));
    this.hint.setText(`${playing ? 'Get ready, you are up next!' : beaten ? 'You are out. Stay and watch the rest.' : 'You watch this one.'}    Esc: leave the tournament`);
  }
}
