import Phaser from 'phaser';
import { RigViewerScene } from './scenes/RigViewerScene';

class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  create(): void {
    this.add
      .text(480, 270, 'Big Fighter', { fontSize: '48px', color: '#ffffff' })
      .setOrigin(0.5);
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  width: 960,
  height: 540,
  parent: 'game',
  backgroundColor: '#222233',
  scene: [new URLSearchParams(location.search).get('scene') === 'rig' ? RigViewerScene : TitleScene],
});
