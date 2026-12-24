import { describe, expect, it } from 'vitest';
import { ITEM_KINDS, ITEM_SPECS } from '@bf/shared';
import { ITEM_IMAGES, itemImage } from '../src/render/itemArt';

describe('item art', () => {
  it.each(ITEM_KINDS)('%s has every image the match asks for', (kind) => {
    const levels = ITEM_SPECS[kind].durability ? ([0, 1, 2] as const) : ([0] as const);
    for (const l of levels) expect(ITEM_IMAGES).toContain(itemImage(kind, l));
  });
});
