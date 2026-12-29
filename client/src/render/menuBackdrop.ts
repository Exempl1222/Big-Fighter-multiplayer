// The scene behind the menus: a stage's own backdrop art, dimmed so text stays readable, with fighters idling in front of it.
import type Phaser from 'phaser';
import { TICK_HZ } from '@bf/shared';
import { LOCAL_REGISTRY, loadStage } from '../gameData';
import { RIG } from '../roster';
import { onUpdate } from '../ui';
import { auraFor } from './aura';
import { backdropFill, createBackdrop } from './backdrop';
import { SCREEN_H, SCREEN_W } from './camera';
import { FighterView } from './FighterView';
import { artFor } from './frames';
import { RES } from './resolution';

/** All below 0, the depth menu text is drawn at. */
const DEPTH = { fill: -120, dim: -60, fighters: -50 } as const;

export interface MenuFighter { id: string; /** feet, game px */ x: number; y: number; facing: 1 | -1; scale: number }

/** Draw stage `stageId` behind a menu. `dim`: 0 = full colour, 1 = black. Call first in create(). */
export function menuBackdrop(scene: Phaser.Scene, stageId: string, dim: number, fighters: readonly MenuFighter[] = []): void {
  const stage = loadStage(stageId), left = (stage.width - SCREEN_W) / 2;
  const g = scene.add.graphics().setDepth(DEPTH.fill);
  g.fillStyle(stage.colors.sky, 1).fillRect(0, 0, SCREEN_W, stage.horizonY);
  g.fillStyle(backdropFill(stageId, stage.colors.ground), 1).fillRect(0, stage.horizonY, SCREEN_W, SCREEN_H - stage.horizonY);
  for (const o of createBackdrop(scene, stageId, stage.width)) {
    // the menu camera never scrolls and zooms from its corner: place each layer where a match camera on the middle of the stage shows it
    const l = o as Phaser.GameObjects.Image;
    l.x -= left * l.scrollFactorX + (SCREEN_W / 2) * (1 - l.scrollFactorX) * (RES - 1);
  }
  scene.add.rectangle(0, 0, SCREEN_W, SCREEN_H, 0x0a0a18, dim).setOrigin(0).setDepth(DEPTH.dim);
  if (fighters.length === 0) return;
  const views = fighters.map((f) => ({ f, view: menuFighter(scene, f.id, f.scale) }));
  onUpdate(scene, () => { for (const { f, view } of views) drawIdle(scene, view, f.x, f.y, f.facing); });
}

/** A fighter to stand in a menu; draw it every frame with drawIdle. */
export function menuFighter(scene: Phaser.Scene, id: string, scale: number): FighterView {
  return new FighterView(scene, RIG, artFor(id), scale, { aura: auraFor(LOCAL_REGISTRY[id]!.theme.element) });
}

export function drawIdle(scene: Phaser.Scene, view: FighterView, x: number, y: number, facing: 1 | -1): void {
  view.draw(RIG.poses.idle!, facing, x, y, DEPTH.fighters, 'idle', Math.floor((scene.time.now / 1000) * TICK_HZ));
}
