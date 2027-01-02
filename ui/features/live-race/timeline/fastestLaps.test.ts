import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fastestLapsOf, lapTimesInMilliseconds } from './fastestLaps';
import type { CarTimeline, RaceTimeline } from './raceTimeline';
import { isSlowedLap } from './safetyCarPeriods';

vi.mock('./safetyCarPeriods');
beforeEach(() => void vi.mocked(isSlowedLap).mockReturnValue(false));

/* A car that crossed the line at these times, the first on the grid. */
const car = (driverId: string, lineTimesInSeconds: readonly number[]) =>
  ({
    entry: { driverId, teamId: 'alpha' },
    lineTimesInSeconds,
    suspensions: [],
    lapStates: lineTimesInSeconds.map(() => ({})),
  }) as unknown as CarTimeline;
const fastestLapsAmong = (...cars: readonly CarTimeline[]) => fastestLapsIn({ cars });
const fastestLapsIn = (timeline: Partial<RaceTimeline>) =>
  fastestLapsOf({ safetyCarPeriods: [], ...timeline } as unknown as RaceTimeline).map(
    ({ driverId, lap, lapTimeInMilliseconds, timeInSeconds }) => [
      driverId,
      lap,
      lapTimeInMilliseconds,
      timeInSeconds,
    ],
  );

describe('fastestLapsOf', () => {
  it('has each lap that beat every lap before it on the clock, in the order they were set', () => {
    expect(
      fastestLapsAmong(car('ana', [0, 90, 179, 270]), car('bea', [0.5, 91.5, 180, 267])),
    ).toEqual([
      ['ana', 1, 90_000, 90],
      ['ana', 2, 89_000, 179],
      ['bea', 2, 88_500, 180],
      ['bea', 3, 87_000, 267],
    ]);
  });

  it('leaves a time only equalled, to the thousandth, with whoever set it first', () => {
    expect(fastestLapsAmong(car('bea', [1, 91.0001]), car('ana', [0, 90.0003]))).toEqual([
      ['ana', 1, 90_000, 90.0003],
    ]);
  });

  it('leaves out the laps the safety car slowed', () => {
    vi.mocked(isSlowedLap).mockImplementation((_, lap) => lap === 1);

    expect(fastestLapsAmong(car('ana', [0, 90, 181])).map(([, lap]) => lap)).toEqual([2]);
  });

  it('is empty when no car completes a lap', () => {
    expect(fastestLapsAmong(car('ana', [0]))).toEqual([]);
  });
});

describe('lapTimesInMilliseconds', () => {
  it('times the laps completed so far, the first from the grid', () => {
    expect(lapTimesInMilliseconds(car('ana', [0.5, 90.5, 180, 270]), 2)).toEqual([90_000, 89_500]);
  });
});

it('times the lap after a race suspension from the restart', () => {
  const waited = {
    ...car('ana', [0, 90, 180]),
    suspensions: [{ afterLap: 1, startsAgainAtInSeconds: 110 }],
  } as unknown as CarTimeline;

  expect(lapTimesInMilliseconds(waited, 2)).toEqual([90_000, 70_000]);
});
