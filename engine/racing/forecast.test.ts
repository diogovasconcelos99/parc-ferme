import { describe, expect, it } from 'vitest';
import { forecastOf, isWetAhead } from './forecast';

const weather = { showers: [], wetnessByLap: [0, 0, 0.1, 0.3, 0, 0] };

describe('forecastOf', () => {
  it('is exact, and the same one each time, so that plans can be kept by it', () => {
    expect(forecastOf(weather)).toEqual(weather);
    expect(forecastOf(weather)).toBe(forecastOf(weather));
  });
});

describe('isWetAhead', () => {
  it('holds up to the last lap the track is wet at all', () => {
    expect([1, 3, 4, 5, 6, 7].map((lap) => isWetAhead(weather, lap))).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
