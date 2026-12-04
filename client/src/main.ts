import Phaser from 'phaser';
import { RigViewerScene } from './scenes/RigViewerScene';
import { SelectScene } from './scenes/SelectScene';
import { VersusScene } from './scenes/VersusScene';
import { TitleScene } from './scenes/TitleScene';
import { LobbyScene } from './scenes/LobbyScene';
import { ResultsScene } from './scenes/ResultsScene';
import { OnlineVersusScene } from './scenes/OnlineVersusScene';

new Phaser.Game({
  type: Phaser.AUTO,
  width: 960,
  height: 540,
  parent: 'game',
  backgroundColor: '#222233',
  scene: new URLSearchParams(location.search).get('scene') === 'rig' ? [new RigViewerScene()] : [new TitleScene(), new SelectScene(), new VersusScene(), new LobbyScene(), new OnlineVersusScene(), new ResultsScene()],
});
