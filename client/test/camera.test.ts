import { describe, expect, it } from 'vitest';
import { CAMERA_MARGIN, MIN_ZOOM, SCREEN_W, SOLO_ZOOM, cameraTarget } from '../src/render/camera';

const halfView = SCREEN_W / 2 / MIN_ZOOM;

describe('cameraTarget', () => {
  it('frames everyone around their midpoint while they fit', () => {
    expect(cameraTarget([100, 500], [100])).toEqual({ zoom: 1, mid: 300 });
    const t = cameraTarget([0, 900], [0]);
    expect(t.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(t.mid).toBe(450);
  });

  it('never zooms out past MIN_ZOOM and centres on P1 alone', () => {
    expect(cameraTarget([200, 1900], [200])).toEqual({ zoom: MIN_ZOOM, mid: 200 });
  });

  it('one player among bots: the camera stays on the player at one zoom, wherever the bots are', () => {
    for (const bots of [[450], [900], [100, 1900]]) expect(cameraTarget([400, ...bots], [400], true)).toEqual({ zoom: SOLO_ZOOM, mid: 400 });
    expect(cameraTarget([200, 600], [], true).mid).toBe(400); // the player is out: watch everyone left
  });

  it('with two players that fit, keeps both on screen and leans to P1', () => {
    const p1 = 400, p2 = 1100;
    const { zoom, mid } = cameraTarget([p1, p2, 1900], [p1, p2]);
    expect(zoom).toBe(MIN_ZOOM);
    expect(mid).toBeLessThan((p1 + p2) / 2); // closer to P1
    expect(Math.abs(p2 - mid)).toBeLessThanOrEqual(halfView - CAMERA_MARGIN / 2 / MIN_ZOOM);
    expect(Math.abs(p1 - mid)).toBeLessThanOrEqual(halfView / 2);
  });

  it('when two players are too far apart, P1 stays in the middle half', () => {
    const { mid } = cameraTarget([0, 1900], [0, 1900]);
    expect(Math.abs(mid - 0)).toBeLessThanOrEqual(halfView / 2);
  });
});
