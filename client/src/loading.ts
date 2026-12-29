import type Phaser from 'phaser';

/** Take away the loading screen (client/index.html), which covers the page from the first paint. */
export const hideLoading = (): void => document.getElementById('loading')?.remove();

/** Fill its bar as `scene`'s files arrive, then take it away. Call from preload. */
export function trackLoading(scene: Phaser.Scene): void {
  const bar = document.querySelector<HTMLElement>('#loading i');
  scene.load.on('progress', (p: number) => { if (bar) bar.style.width = `${Math.round(p * 100)}%`; });
  scene.events.once('create', hideLoading);
}
