import type Phaser from 'phaser';
import { RECONNECT_GIVE_UP_MS, type NetClient } from './NetClient';

/** Lobby, bracket and results: say so while the connection is down, and go back to the title once it is lost for good. */
export function watchDrop(scene: Phaser.Scene, net: NetClient, say: (text: string) => void): void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = (): void => { if (timer) clearTimeout(timer); timer = null; };
  const lost = (): void => { if (scene.scene.isActive()) scene.scene.start('title', { message: 'Connection lost' }); };
  const off = net.onConnection(() => {
    if (!scene.scene.isActive()) return;
    if (net.closed) { lost(); return; }
    say(net.connected ? '' : 'Reconnecting...');
    if (net.connected) stop();
    else timer ??= setTimeout(() => { net.leave(); lost(); }, RECONNECT_GIVE_UP_MS);
  });
  scene.events.once('shutdown', () => { off(); stop(); });
}
