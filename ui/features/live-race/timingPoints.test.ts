import { describe, expect, it } from 'vitest';
import { fakeCircuitRaceLaps } from '../../testing/fakeCircuitRaceLaps';
import { raceAt, raceTimelineOf } from './raceTimeline';
import { TIMING_POINTS_PER_LAP, withTimingPoints } from './timingPoints';

/* No noise and no out-lap loss, so the fake race's round times stay round. */
const balance = { lapNoiseInSeconds: 0, tyres: {} } as Parameters<typeof withTimingPoints>[2];
const timeline = raceTimelineOf(fakeCircuitRaceLaps);
const timed = withTimingPoints(timeline, [0.3, 0.65], balance);
const timesOf = (driverId: string) =>
  timed.cars.find(({ entry }) => entry.driverId === driverId)?.timingTimesInSeconds ?? [];
const orderAt = (raceTimeInSeconds: number) =>
  raceAt(timed, raceTimeInSeconds).running.map(({ car }) => car.entry.driverId);

describe('withTimingPoints', () => {
  it('takes the points round each lap from the sectors, keeping the times at the line', () => {
    /* Sectors of 30, 35 and 35 s, four points to each. */
    expect(timesOf('ana').slice(0, 13)).toEqual([
      0, 7.5, 15, 22.5, 30, 38.75, 47.5, 56.25, 65, 73.75, 82.5, 91.25, 100,
    ]);
    expect(timesOf('ana')).toHaveLength(3 * TIMING_POINTS_PER_LAP + 1);
    expect(timesOf('bea')[3 * TIMING_POINTS_PER_LAP]).toBe(322);
  });

  it('keeps the pace up to the last point on an in-lap, so the stop shows only from there', () => {
    expect(timesOf('bea')[2 * TIMING_POINTS_PER_LAP - 1]).toBe(193.25);
    expect(timesOf('bea')[2 * TIMING_POINTS_PER_LAP]).toBe(222);
  });

  it('has the points a car passes on the lap it breaks down, but not the line', () => {
    expect(timesOf('carl')).toHaveLength(2 * TIMING_POINTS_PER_LAP);
    expect(timesOf('carl').at(-1)).toBeLessThan(204);
  });

  it('only ever moves each car forward in time', () => {
    for (const { timingTimesInSeconds } of timed.cars) {
      expect(timingTimesInSeconds).toEqual([...timingTimesInSeconds].sort((a, b) => a - b));
    }
  });

  it('changes the order in the middle of a lap', () => {
    /* Bea is in the pits while Ana goes by the point Bea has yet to reach. */
    expect(orderAt(110)).toEqual(['ana', 'bea', 'carl']);
    expect(timed.momentsInSeconds).toContain(107.5);
  });

  it('gives the same timeline back for the same race', () => {
    expect(withTimingPoints(timeline, [0.3, 0.65], balance)).toBe(timed);
  });
});
