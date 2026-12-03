import { TICK_HZ, TICK_MS, MAX_CATCHUP_STEPS } from '../src/constants';
test('tick constants', () => {
  expect(TICK_HZ).toBe(30);
  expect(TICK_MS).toBeCloseTo(33.333, 2);
  expect(MAX_CATCHUP_STEPS).toBe(5);
});
