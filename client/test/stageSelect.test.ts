import { describe, expect, it } from 'vitest';
import { RANDOM_STAGE } from '@bf/shared';
import { moveStageCursor } from '../src/stageSelect';
import { HOME_STAGE, STAGE_IDS, homeFighters, loadStage, nextStageChoice, stageName } from '../src/gameData';
import { ROSTER } from '../src/roster';

describe('stage select cursor (7 tiles: 3, 3, 1)', () => {
  it('wraps inside rows, including the short last row', () => {
    expect(moveStageCursor(2, 'right', 7)).toBe(0);
    expect(moveStageCursor(0, 'left', 7)).toBe(2);
    expect(moveStageCursor(6, 'right', 7)).toBe(6);
  });
  it('moves between rows, clamping into the short row, and wraps vertically', () => {
    expect(moveStageCursor(5, 'down', 7)).toBe(6);
    expect(moveStageCursor(6, 'down', 7)).toBe(0);
    expect(moveStageCursor(1, 'up', 7)).toBe(6);
    expect(moveStageCursor(6, 'up', 7)).toBe(3);
  });
});

describe('stages in the client', () => {
  it('lists every stage in menu order, Training Yard first', () => {
    expect(STAGE_IDS).toEqual(['training-yard', 'old-market', 'harbour-docks', 'watchtower-road', 'ember-shrine', 'hollow-keep', 'hollow-throne']);
    expect(loadStage('nope').id).toBe('training-yard');
    expect(stageName(RANDOM_STAGE)).toBe('Random');
    expect(stageName('harbour-docks')).toBe('Harbour Docks');
  });
  it('cycles choices with Random after the last stage', () => {
    expect(nextStageChoice('hollow-throne')).toBe(RANDOM_STAGE);
    expect(nextStageChoice(RANDOM_STAGE)).toBe('training-yard');
    expect(nextStageChoice('training-yard', -1)).toBe(RANDOM_STAGE);
  });
  it('every fighter has a home stage that exists, and every stage is home to someone', () => {
    for (const c of ROSTER) expect(STAGE_IDS, c.id).toContain(HOME_STAGE[c.id]);
    for (const id of STAGE_IDS) expect(homeFighters(id).length, id).toBeGreaterThan(0);
  });
});
