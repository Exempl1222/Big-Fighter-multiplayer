import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { backdropErrors, type BackdropDef } from '../src/render/backdrop';

const stages = readdirSync(new URL('../../data/stages/', import.meta.url)).map((f) => f.replace(/\.json$/, ''));
const load = (id: string): BackdropDef => JSON.parse(readFileSync(new URL(`../../data/backdrops/${id}.json`, import.meta.url), 'utf8'));

describe('stage backdrops', () => {
  it('every stage has one', () => {
    for (const id of stages) expect(existsSync(new URL(`../../data/backdrops/${id}.json`, import.meta.url)), id).toBe(true);
  });

  for (const id of stages) {
    describe(id, () => {
      const b = load(id);
      it('is valid', () => expect(backdropErrors(b)).toEqual([]));
      it('has its images', () => {
        for (const l of b.layers) expect(existsSync(new URL(`../../assets/stages/${id}/${l.image}.png`, import.meta.url)), l.image).toBe(true);
      });
      it('layers go far to near (parallax never decreases)', () => {
        const s = b.layers.map((l) => l.scroll);
        expect(s).toEqual([...s].sort((x, y) => x - y));
      });
    });
  }

  it('rejects broken files', () => {
    expect(backdropErrors(null)).not.toEqual([]);
    expect(backdropErrors({ id: 'x', fill: 0, layers: [] })).not.toEqual([]);
    expect(backdropErrors({ id: 'x', fill: 0, layers: [{ image: 'a', scroll: 5, y: 0 }] })).not.toEqual([]);
    expect(backdropErrors({ id: 'x', fill: 0, layers: [{ image: 'a', scroll: 0, y: 0, stretch: true }] })).not.toEqual([]);
    expect(backdropErrors({ id: 'x', fill: 0, layers: [{ image: 'a', scroll: 1, y: 0, scale: 0 }] })).not.toEqual([]);
    expect(backdropErrors({ id: 'x', fill: 0, layers: [{ image: 'a', scroll: 1, y: 0, flash: 0.2 }] })).not.toEqual([]);
  });
});
