import Phaser from 'phaser';
import { AUDIO } from '../audio/audio';
import { HOME_STAGE } from '../gameData';
import { getBindings } from '../input/bindings';
import { ARCHETYPES, BOSS_GUIDE_DEFS, ROSTER } from '../roster';
import { buildGuide } from '../render/guideView';
import { menuBackdrop } from '../render/menuBackdrop';
import { onPadKeys } from '../input/padKeys';
import { onKeyDown, textButton } from '../ui';

/** The roster, then the bosses (full kit). */
const PAGES = [...ROSTER, ...BOSS_GUIDE_DEFS];

/** Moves guide from the title menu: left/right (or A/D) cycles through the fighters, Esc goes back. */
export class MovesScene extends Phaser.Scene {
  private index = 0;
  private clearArt = (): void => {};
  private objs: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('moves');
  }

  create(): void {
    AUDIO.attach(this);
    this.objs = [];
    textButton(this, 70, 36, '<', () => this.cycle(-1), 22);
    textButton(this, 890, 36, '>', () => this.cycle(1), 22);
    this.clearArt = () => {}; // the last visit's art went with the scene
    this.add.text(480, 515, 'Left / Right or A / D: next fighter    Esc: back', { fontSize: '13px', color: '#c8c8e0' }).setOrigin(0.5, 1);
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      if (e.code === 'Escape') { AUDIO.play({ key: 'ui_back' }); this.scene.start('title'); }
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.cycle(-1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') this.cycle(1);
    };
    onKeyDown(this, onKey);
    onPadKeys(this, onKey);
    this.draw();
  }

  private cycle(d: 1 | -1): void {
    this.index = (this.index + PAGES.length + d) % PAGES.length;
    AUDIO.play({ key: 'ui_move' });
    this.draw();
  }

  private draw(): void {
    for (const o of this.objs) o.destroy();
    const def = PAGES[this.index]!;
    this.clearArt();
    this.clearArt = menuBackdrop(this, HOME_STAGE[def.id] ?? 'training-yard', 0.75, [{ id: def.id, x: 790, y: 500, facing: -1, scale: 3.6, alpha: 0.35 }]);
    this.objs = buildGuide(this, def, getBindings()[0], `${def.boss ? 'Boss' : ARCHETYPES[this.index] ?? ''}   ${this.index + 1} / ${PAGES.length}`);
  }
}
