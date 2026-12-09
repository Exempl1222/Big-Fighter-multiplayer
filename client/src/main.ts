import Phaser from 'phaser';
import { RigViewerScene } from './scenes/RigViewerScene';
import { SelectScene } from './scenes/SelectScene';
import { StageSelectScene } from './scenes/StageSelectScene';
import { VersusScene } from './scenes/VersusScene';
import { TitleScene } from './scenes/TitleScene';
import { LobbyScene } from './scenes/LobbyScene';
import { ResultsScene } from './scenes/ResultsScene';
import { OnlineVersusScene } from './scenes/OnlineVersusScene';
import { ControlsScene } from './scenes/ControlsScene';
import { MovesScene } from './scenes/MovesScene';
import { PoseSheetScene, sheetSize } from './scenes/PoseSheetScene';
import { CampaignSelectScene } from './scenes/CampaignSelectScene';
import { CampaignScene } from './scenes/CampaignScene';

const sceneParam = new URLSearchParams(location.search).get('scene');
const size = sceneParam === 'sheet' ? sheetSize() : { width: 960, height: 540 };

new Phaser.Game({
  type: Phaser.AUTO,
  width: size.width,
  height: size.height,
  parent: 'game',
  backgroundColor: '#222233',
  // sprite frames are drawn at about a quarter of their size: without mipmaps the outlines sparkle and crawl as a fighter moves
  render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
  scene: sceneParam === 'sheet' ? [new PoseSheetScene()] : sceneParam === 'rig' ? [new RigViewerScene()] : [new TitleScene(), new SelectScene(), new StageSelectScene(), new VersusScene(), new LobbyScene(), new OnlineVersusScene(), new ResultsScene(), new ControlsScene(), new MovesScene(), new CampaignSelectScene(), new CampaignScene()],
});
