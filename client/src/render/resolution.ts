// Render resolution: the game is laid out in 960x540 game px, but on a high-density (retina) screen the canvas holds
// RES times as many pixels, so sprites and text keep their detail instead of being stretched by the browser.
// Every camera zooms by RES (see fitCamera); text renders at RES. ?res=1|2 overrides (screenshots, testing).
// No Phaser import at runtime (backdrop.ts and others are unit-tested in node): main.ts passes the namespace in.
import type Phaser from 'phaser';

const forced = typeof location === 'undefined' ? null : Number(new URLSearchParams(location.search).get('res'));
const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
/** canvas px per game px: 2 on retina screens, 1 elsewhere (no extra cost on ordinary screens) */
export const RES: number = forced === 1 || forced === 2 ? forced : dpr >= 1.5 ? 2 : 1;

/**
 * A scene's main camera at RES: zoomed from the top-left corner, so game px (x, y) land on canvas px (x * RES, y * RES)
 * for scrolling objects and fixed ones (scroll factor 0) alike. Scenes that move their camera (MatchView) set it themselves.
 */
export function fitCamera(cam: Phaser.Cameras.Scene2D.Camera): void {
  cam.setOrigin(0, 0).setZoom(RES);
}

/** Apply fitCamera to every scene each time it starts, and render all text at RES. Call once, before the game boots. */
export function installResolution(P: typeof Phaser): void {
  if (RES === 1) return;
  type TextFn = (this: unknown, x: number, y: number, t: string | string[], style?: Phaser.Types.GameObjects.Text.TextStyle) => Phaser.GameObjects.Text;
  const proto = P.GameObjects.GameObjectFactory.prototype as unknown as { text: TextFn };
  const text = proto.text;
  proto.text = function (this: unknown, x, y, t, style) {
    return text.call(this, x, y, t, { resolution: RES, ...style });
  };
}

/** Hook every scene's CREATE so its main camera is fitted (scene restarts recreate the camera). */
export function fitAllScenes(P: typeof Phaser, game: Phaser.Game): void {
  if (RES === 1) return;
  const hook = (s: Phaser.Scene) => s.sys.events.on(P.Scenes.Events.CREATE, () => fitCamera(s.cameras.main));
  game.events.once(P.Core.Events.READY, () => { for (const s of game.scene.scenes) hook(s); });
}

