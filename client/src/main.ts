import Phaser from 'phaser';
import { RigViewerScene } from './scenes/RigViewerScene';
import { SelectScene } from './scenes/SelectScene';
import { LocalSetupScene } from './scenes/LocalSetupScene';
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
import { OnlineBracketScene } from './scenes/OnlineBracketScene';
import { BracketScene } from './scenes/BracketScene';
import { TourneyScene } from './scenes/TourneyScene';
import { CampaignScene } from './scenes/CampaignScene';
import { hideLoading } from './loading';
import { RES, fitAllScenes, installResolution } from './render/resolution';

const sceneParam = new URLSearchParams(location.search).get('scene');
if (sceneParam === 'sheet' || sceneParam === 'rig') hideLoading(); // tool pages load on their own
const size = sceneParam === 'sheet' ? sheetSize() : { width: 960, height: 540 };

installResolution(Phaser);
const game = new Phaser.Game({
  type: Phaser.AUTO,
  // the canvas holds RES canvas px per game px (sharp on retina); the page still shows it at the layout size
  width: size.width * RES,
  height: size.height * RES,
  scale: { zoom: 1 / RES },
  parent: 'game',
  backgroundColor: '#222233',
  // sprite frames are drawn at about a quarter of their size: without mipmaps the outlines sparkle and crawl as a fighter moves
  render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
  scene: sceneParam === 'sheet' ? [new PoseSheetScene()] : sceneParam === 'rig' ? [new RigViewerScene()] : [new TitleScene(), new LocalSetupScene(), new SelectScene(), new StageSelectScene(), new VersusScene(), new LobbyScene(), new OnlineVersusScene(), new ResultsScene(), new ControlsScene(), new MovesScene(), new CampaignSelectScene(), new CampaignScene(), new TourneyScene(), new BracketScene(), new OnlineBracketScene()],
});
fitAllScenes(Phaser, game);
