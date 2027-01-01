import { describe, expect, it } from 'vitest';
import { rainyRaceLaps, wetTrack } from '../../../testing/fakeWeather';
import { raceTimelineOf } from '../timeline/raceTimeline';
import { weatherStripView } from './weatherStripView';

const stripOf = (
  [showers, wetnessByLap]: Parameters<typeof rainyRaceLaps>,
  lap: number,
  finished = false,
) =>
  weatherStripView(
    raceTimelineOf(rainyRaceLaps(showers, wetnessByLap)),
    { lap, finished },
    wetTrack,
  );

/* Ten laps, with rain from early in lap 3 to late in lap 6. */
const rainy: Parameters<typeof rainyRaceLaps> = [
  [[2.25, 5.75, 0.854]],
  [0, 0, 0, 0.4, 0.7, 0.8, 0.5, 0.3, 0.2, 0.1],
];

describe('weatherStripView', () => {
  it('keeps the forecast back on the grid, and only says how wet the track is', () => {
    expect(stripOf([[[-2, 4]], [0.5, 0.5, 0.5, 0.5]], 0)).toEqual({
      trackNow: 'wet',
      nowShare: null,
      stretches: [],
      rain: [],
      note: 'The forecast comes on lap 1',
      description: 'The forecast comes on lap 1.',
    });
  });

  it('has the whole race from lap 1: the track lap by lap, when it rains and where the leader is', () => {
    expect(stripOf(rainy, 5)).toEqual({
      trackNow: 'very-wet',
      nowShare: 0.45,
      stretches: [
        { condition: 'dry', laps: 3 },
        { condition: 'wet', laps: 1 },
        { condition: 'very-wet', laps: 2 },
        { condition: 'wet', laps: 2 },
        { condition: 'damp', laps: 2 },
      ],
      rain: [
        {
          fromShare: 0.225,
          toShare: 0.575,
          label: 'Rain, laps 3 to 6, 85% strength',
          labelGoes: 'inside',
        },
      ],
      note: null,
      description:
        'Forecast: rain, laps 3 to 6, 85% strength. Track: dry to lap 3, wet to lap 4, very wet to lap 6, wet to lap 8, damp to lap 10.',
    });
  });

  it('follows the leader to the end of the race', () => {
    expect(stripOf(rainy, 1)).toMatchObject({ trackNow: 'dry', nowShare: 0.05 });
    expect(stripOf(rainy, 10, true)).toMatchObject({ trackNow: 'damp', nowShare: 1 });
  });

  it('says so when there is no rain, or none left from before the race', () => {
    expect(stripOf([[], [0, 0]], 1).note).toBe('No rain forecast');
    expect(stripOf([[[-3, -1]], [0.3, 0.1]], 1).note).toBe('No more rain forecast');
  });

  it('words rain that is there from the start, to the flag, all race or for one lap', () => {
    const labelsOf = (...showers: (readonly [number, number])[]) =>
      stripOf([showers, Array<number>(10).fill(0)], 1).rain.map(({ label }) => label);

    expect(labelsOf([-1, 3.5], [6, 12])).toEqual([
      'Rain until lap 4, 100% strength',
      'Rain from lap 7, 100% strength',
    ]);
    expect(labelsOf([-1, 12])).toEqual(['Rain all race, 100% strength']);
    expect(labelsOf([4.2, 4.8])).toEqual(['Rain, lap 5, 100% strength']);
  });

  it('puts a label beside rain too short for it, where no other rain or label is', () => {
    const placesOf = (...showers: (readonly [number, number])[]) =>
      stripOf([showers, Array<number>(10).fill(0)], 1).rain.map(({ labelGoes }) => labelGoes);

    expect(placesOf([2, 5])).toEqual(['inside']);
    expect(placesOf([2, 3])).toEqual(['after']);
    expect(placesOf([9, 12])).toEqual(['before']);
    expect(placesOf([2, 3], [3.5, 4], [4.5, 9])).toEqual(['before', 'nowhere', 'inside']);
    /* Two laps and a half between them: room for one label. */
    expect(placesOf([5, 6], [8.5, 12])).toEqual(['after', 'nowhere']);
  });
});
