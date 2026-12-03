import Phaser from 'phaser';
import { RigViewerScene } from './scenes/RigViewerScene';
import { VersusScene } from './scenes/VersusScene';

new Phaser.Game({
  type: Phaser.AUTO,
  width: 960,
  height: 540,
  parent: 'game',
  backgroundColor: '#222233',
  scene: [new URLSearchParams(location.search).get('scene') === 'rig' ? RigViewerScene : VersusScene],
});
