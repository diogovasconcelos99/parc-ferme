import { describe, expect, it } from 'vitest';
import { fakeCircuitOutline } from '../../testing/fakeCircuitOutline';
import { fakeCircuitRaceLaps } from '../../testing/fakeCircuitRaceLaps';
import { raceAt, raceTimelineOf } from './raceTimeline';
import { TIMING_POINTS_PER_LAP, withTimingPoints } from './timingPoints';

const timeline = raceTimelineOf(fakeCircuitRaceLaps);
const timed = withTimingPoints(timeline, fakeCircuitOutline);
const timesOf = (driverId: string) =>
  timed.cars.find(({ entry }) => entry.driverId === driverId)?.timingTimesInSeconds ?? [];
const orderAt = (raceTimeInSeconds: number) =>
  raceAt(timed, raceTimeInSeconds).running.map(({ car }) => car.entry.driverId);

describe('withTimingPoints', () => {
  it('spaces the points evenly over a lap without a stop, keeping the times at the line', () => {
    expect(timesOf('ana').slice(0, 11)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(timesOf('ana')).toHaveLength(3 * TIMING_POINTS_PER_LAP + 1);
    expect(timesOf('bea')[3 * TIMING_POINTS_PER_LAP]).toBe(322);
  });

  it('keeps the pace up to the pit entry on an in-lap, so the stop shows only from there', () => {
    /* Bea's in-lap starts at 102 s, at 32 a second: the pit entry comes 90.625 s in. */
    expect(timesOf('bea')[TIMING_POINTS_PER_LAP + 9]).toBe(192);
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
    /* Bea is in the pits while Ana, a lap's time of 100 s, goes by the point Bea has yet to reach. */
    expect(orderAt(110)).toEqual(['ana', 'bea', 'carl']);
    expect(raceAt(timed, 115).running[0]).toMatchObject({ lapsCompleted: 1, pointsPassed: 11 });
    expect(timed.momentsInSeconds).toContain(110);
  });

  it('gives the same timeline back for the same race', () => {
    expect(withTimingPoints(timeline, fakeCircuitOutline)).toBe(timed);
  });
});
