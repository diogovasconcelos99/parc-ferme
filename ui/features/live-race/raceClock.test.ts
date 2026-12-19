import { describe, expect, it } from 'vitest';
import { advanceRaceTime, LONGEST_FRAME_IN_MILLISECONDS, latestMoment } from './raceClock';

describe('advanceRaceTime', () => {
  const frame = { raceTimeInSeconds: 10, speed: 1, finishInSeconds: 100 } as const;

  it('moves the race on by the screen time, times the speed', () => {
    expect(advanceRaceTime({ ...frame, elapsedInMilliseconds: 100 })).toBeCloseTo(10.1);
    expect(advanceRaceTime({ ...frame, speed: 16, elapsedInMilliseconds: 100 })).toBeCloseTo(11.6);
  });

  it('counts at most a longest frame, so a tab coming back does not jump the race', () => {
    expect(advanceRaceTime({ ...frame, speed: 8, elapsedInMilliseconds: 60_000 })).toBeCloseTo(
      10 + (LONGEST_FRAME_IN_MILLISECONDS / 1000) * 8,
    );
    expect(advanceRaceTime({ ...frame, elapsedInMilliseconds: -5 })).toBe(10);
  });

  it('stops at the finish', () => {
    expect(
      advanceRaceTime({ ...frame, raceTimeInSeconds: 99.99, elapsedInMilliseconds: 200 }),
    ).toBe(100);
  });
});

describe('latestMoment', () => {
  const moments = [99, 100, 101, 198];

  it('gives the latest moment at or before the time, or 0 before the first', () => {
    expect([0, 98.9, 99, 100.5, 101, 500].map((time) => latestMoment(moments, time))).toEqual([
      0, 0, 99, 100, 101, 198,
    ]);
    expect(latestMoment([], 50)).toBe(0);
  });
});
