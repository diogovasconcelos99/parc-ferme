import { describe, expect, it } from 'vitest';
import { fakeCircuitRaceLaps, fakeCrashRaceLaps } from '../../testing/fakeCircuitRaceLaps';
import { fakeRaceLaps } from '../../testing/fakeRaceLaps';
import { raceAt, raceTimelineOf } from './raceTimeline';

const timeline = raceTimelineOf(fakeRaceLaps);
const order = (raceTimeInSeconds: number) => {
  const { running, retired } = raceAt(timeline, raceTimeInSeconds);
  return {
    running: running.map(({ car, lapsCompleted }) => `${car.entry.driverId} ${lapsCompleted}`),
    retired: retired.map((car) => car.entry.driverId),
  };
};

describe('raceTimelineOf', () => {
  it("keeps each car's line times over the laps it completed, in the finished race's order", () => {
    expect(
      timeline.cars.map(({ entry, lineTimesInSeconds, retiredOnLap }) => ({
        driverId: entry.driverId,
        lineTimesInSeconds,
        retiredOnLap,
      })),
    ).toEqual([
      { driverId: 'bea', lineTimesInSeconds: [0.5, 99, 198], retiredOnLap: null },
      { driverId: 'ana', lineTimesInSeconds: [0, 100, 200], retiredOnLap: null },
      { driverId: 'carl', lineTimesInSeconds: [1, 101], retiredOnLap: 2 },
    ]);
    expect(timeline.laps).toBe(2);
  });

  it("breaks a car down a leader's lap after it last crossed the line", () => {
    /* Bea, leading, took 198 - 99 = 99 s over lap 2; Carl last crossed the line at 101 s. */
    expect(timeline.cars[2]?.retiresAtInSeconds).toBe(200);
    expect(timeline.cars[0]?.retiresAtInSeconds).toBeNull();
  });

  it('lists every crossing and breakdown once, in order, and ends the race on the last', () => {
    expect(timeline.momentsInSeconds).toEqual([99, 100, 101, 198, 200]);
    expect(timeline.finishInSeconds).toBe(200);
  });

  it("keeps each car's in-laps, the laps it stopped at the end of, and the circuit's pit loss", () => {
    expect(timeline.cars.map(({ entry, inLaps }) => [entry.driverId, inLaps])).toEqual([
      ['bea', [1]],
      ['ana', []],
      ['carl', []],
    ]);
    expect(timeline.pitLossInSeconds).toBe(20);
  });

  it('refuses a race with no states', () => {
    expect(() => raceTimelineOf([])).toThrow(RangeError);
  });
});

describe('raceAt', () => {
  it('has every car on the grid until it crosses the line at the end of lap 1', () => {
    expect(order(0)).toEqual({ running: ['ana 0', 'bea 0', 'carl 0'], retired: [] });
    expect(order(98.9)).toEqual({ running: ['ana 0', 'bea 0', 'carl 0'], retired: [] });
  });

  it('moves each car on as it crosses the line, ahead of the cars still on the lap before', () => {
    expect(order(99).running).toEqual(['bea 1', 'ana 0', 'carl 0']);
    expect(order(150).running).toEqual(['bea 1', 'ana 1', 'carl 1']);
    expect(order(199).running).toEqual(['bea 2', 'ana 1', 'carl 1']);
  });

  it('takes a car that broke down off the running order once it does', () => {
    expect(order(199.9).retired).toEqual([]);
    expect(order(200)).toEqual({ running: ['bea 2', 'ana 2'], retired: ['carl'] });
  });

  it("gives each running car's time at the line at the end of its last lap", () => {
    expect(raceAt(timeline, 199).running.map((car) => car.lineTimeInSeconds)).toEqual([
      198, 100, 101,
    ]);
  });
});

describe('a car that retires', () => {
  const carlIn = (laps: typeof fakeCircuitRaceLaps) =>
    raceTimelineOf(laps).cars.find(({ entry }) => entry.driverId === 'carl');

  it("breaks down a leader's lap after it last crossed the line", () => {
    expect(carlIn(fakeCircuitRaceLaps)).toMatchObject({
      retirementCause: 'mechanical',
      retiresAtInSeconds: 204,
      lastLapEndsAtInSeconds: 204,
      crash: null,
    });
  });

  it('crashes out where and when the race has it, and is cleared away a lap later', () => {
    expect(carlIn(fakeCrashRaceLaps)).toMatchObject({
      retirementCause: 'crash',
      retiresAtInSeconds: 154,
      lastLapEndsAtInSeconds: 204,
      crash: { share: 0.5, clearedAtInSeconds: 254 },
    });
  });
});
