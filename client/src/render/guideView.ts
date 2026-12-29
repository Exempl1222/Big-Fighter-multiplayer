import Phaser from 'phaser';
import type { CharacterDef } from '@bf/shared';
import type { KeyMap } from '../input/mapping';
import { basicsRows, elementColor, guidePassives, guideRows } from '../moveGuide';

const STYLE = { fontFamily: 'sans-serif' };

/**
 * Draws one fighter's moveset guide into a 960x540 scene: name, specials table, passives, basics. Returns every object so
 * the caller can destroy, hide or re-depth them. Shared by the Moves scene and the pause-menu overlay.
 */
export function buildGuide(scene: Phaser.Scene, def: CharacterDef, keys: KeyMap, subtitle: string, depth = 0): Phaser.GameObjects.GameObject[] {
  const objs: Phaser.GameObjects.GameObject[] = [];
  const text = (x: number, y: number, s: string, size: number, color: string, originX = 0, width = 0): Phaser.GameObjects.Text => {
    const t = scene.add.text(x, y, s, {
      ...STYLE, fontSize: `${size}px`, color, ...(width ? { wordWrap: { width } } : {}),
    }).setOrigin(originX, 0).setDepth(depth);
    objs.push(t);
    return t;
  };

  text(480, 14, def.name.toUpperCase(), 36, elementColor(def), 0.5).setStroke('#000000', 6);
  text(480, 56, subtitle, 14, '#9a9ab8', 0.5);

  const X = { input: 28, name: 130, mp: 318, desc: 372 };
  const head = '#7a7a98';
  text(X.input, 82, 'INPUT', 12, head); text(X.name, 82, 'SPECIAL', 12, head); text(X.mp, 82, 'MP', 12, head); text(X.desc, 82, 'WHAT IT DOES', 12, head);
  const line = scene.add.rectangle(480, 99, 904, 1, 0x4a4a6a).setDepth(depth);
  objs.push(line);

  let y = 106;
  for (const r of guideRows(def, keys)) {
    text(X.input, y, r.input, 16, '#ffe08a');
    text(X.name, y, r.name, 16, '#ffffff');
    text(X.mp, y, r.mp === 0 ? 'free' : String(r.mp), 16, '#8ac4ff');
    text(X.desc, y + 1, r.desc, 14, '#d4d4e8', 0, r.signature ? 470 : 560); // room for the SIGNATURE tag
    if (r.signature) text(932, y + 2, 'SIGNATURE', 12, '#ffb347', 1);
    y += 28;
  }

  const passives = guidePassives(def);
  if (passives.length > 0) {
    y += 4;
    for (const p of passives) {
      text(X.input, y, 'PASSIVE', 12, '#9fe8b0');
      text(X.name, y - 2, p.name, 16, '#ffffff');
      text(X.desc, y - 1, p.desc, 14, '#d4d4e8', 0, 560);
      y += 28;
    }
  }

  const baseY = Math.max(y + 12, 330);
  objs.push(scene.add.rectangle(480, baseY - 8, 904, 1, 0x4a4a6a).setDepth(depth));
  const basics = basicsRows(keys);
  basics.forEach((b, i) => {
    const col = i < 4 ? 0 : 1;
    const row = i < 4 ? i : i - 4;
    const x = col === 0 ? 28 : 494;
    const t = text(x, baseY + row * 36, `${b.input}   ${b.name}: ${b.desc}`, 13, '#b8b8d0', 0, 430);
    t.setColor('#b8b8d0');
  });
  text(494, baseY + 3 * 36 + 2, 'Projectile specials repeat when you tap their last button again.', 12, '#9a9ab8', 0, 430);
  return objs;
}
