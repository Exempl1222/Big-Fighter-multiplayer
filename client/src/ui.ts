import Phaser from 'phaser';

/** A text label that runs `onClick` when clicked; returns the text object so callers can restyle it. */
export function textButton(scene: Phaser.Scene, x: number, y: number, label: string, onClick: () => void, size = 20): Phaser.GameObjects.Text {
  const t = scene.add
    .text(x, y, label, { fontSize: `${size}px`, color: '#ffffff', backgroundColor: '#34344a', padding: { x: 10, y: 5 } })
    .setOrigin(0.5)
    .setInteractive({ useHandCursor: true });
  t.on('pointerdown', onClick);
  t.on('pointerover', () => t.setBackgroundColor('#4a4a6a'));
  t.on('pointerout', () => t.setBackgroundColor('#34344a'));
  return t;
}

/** Raw window keydown for a scene's lifetime. Unlike Phaser's keyboard plugin it never coalesces two quick presses of one key. */
export function onKeyDown(scene: Phaser.Scene, handler: (e: KeyboardEvent) => void): void {
  const fn = (e: KeyboardEvent): void => {
    if (e.code.startsWith('Arrow') || e.code === 'Space' || e.key === 'Backspace') e.preventDefault();
    handler(e);
  };
  window.addEventListener('keydown', fn);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener('keydown', fn));
}

/** Run `fn` every frame until the scene shuts down, or until the returned function is called. */
export function onUpdate(scene: Phaser.Scene, fn: () => void): () => void {
  let on = true;
  const tick = () => { if (on) fn(); }; // a listener taken off during an update event still gets that one
  const stop = () => { on = false; scene.events.off('update', tick); };
  scene.events.on('update', tick);
  scene.events.once('shutdown', stop);
  return stop;
}
