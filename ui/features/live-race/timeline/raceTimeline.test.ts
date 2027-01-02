import { describe, expect, it, vi } from 'vitest';
import { fakeRedFlagRaceLaps } from '../../../testing/fakeRedFlagRaceLaps';
import { overtakingSpotsOf, pitEntryAtOf } from '../../../../engine';
import { fakeCircuitRaceLaps, fakeCrashRaceLaps } from '../../../testing/fakeCircuitRaceLaps';
import { fakeRaceLaps } from '../../../testing/fakeRaceLaps';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import {
  hasTakenFlag,
  raceAt,
  raceTimelineOf,
  carStateAt,
  lapStartInSeconds,
  pointTimeAt,
} from './raceTimeline';

vi.mock('../../../../engine');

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

  it('breaks a car down when it failed', () => {
    expect(timeline.cars[2]?.retiresAtInSeconds).toBe(200);
    expect(timeline.cars[0]?.retiresAtInSeconds).toBeNull();
  });

  it('lists every crossing and breakdown once, in order, and ends the race on the last', () => {
    expect(timeline.momentsInSeconds).toEqual([99, 100, 101, 198, 200]);
    expect(timeline.finishInSeconds).toBe(200);
  });

  it("keeps each car's in-laps, the laps it stopped at the end of, at the circuit's pit loss", () => {
    expect(
      timeline.cars.map(({ entry, inLaps, pitLossesInSeconds }) => [
        entry.driverId,
        inLaps,
        pitLossesInSeconds,
      ]),
    ).toEqual([
      ['bea', [1], [20]],
      ['ana', [], []],
      ['carl', [], []],
    ]);
  });

  it('counts no in-lap for a change of tyres in a race suspension', () => {
    const laps = fakeRaceLaps.map((race) => ({
      ...race,
      cars: race.cars.map((car) => ({
        ...car,
        stopsMade: car.stopsMade.map((stop) => ({ ...stop, duringSuspension: true as const })),
      })),
    }));

    expect(raceTimelineOf(laps).cars.map(({ inLaps }) => inLaps)).toEqual([[], [], []]);
  });

  it('has the safety car coming out among its moments', () => {
    const { safetyCarPeriods, momentsInSeconds } = raceTimelineOf(fakeSafetyCarRaceLaps);

    expect(safetyCarPeriods).toHaveLength(1);
    expect(momentsInSeconds.slice(0, 5)).toEqual([100, 102, 150, 215, 230]);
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

describe('hasTakenFlag', () => {
  const thoseHomeAt = (raceTimeInSeconds: number, raced = timeline) =>
    raceAt(raced, raceTimeInSeconds)
      .running.filter(hasTakenFlag)
      .map(({ car }) => car.entry.driverId);

  it('is true of a car from the end of its last lap', () => {
    expect(thoseHomeAt(197.9)).toEqual([]);
    expect(thoseHomeAt(198)).toEqual(['bea']);
    expect(thoseHomeAt(200)).toEqual(['bea', 'ana']);
  });

  it('is never true of a car that retires', () => {
    /* Carl has run the last lap he completes, and is on the one he retires on. */
    expect(raceAt(timeline, 150).running.map(({ car }) => car.entry.driverId)).toContain('carl');
    expect(thoseHomeAt(150)).toEqual([]);
  });

  it("goes by the car's own laps, not the race's", () => {
    const lapDown = fakeRaceLaps.map((state) => ({
      ...state,
      cars: state.cars.map((car) =>
        car.entry.driverId === 'ana'
          ? { ...car, lapsCompleted: Math.min(car.lapsCompleted, 1) }
          : car,
      ),
    }));

    expect(thoseHomeAt(100, raceTimelineOf(lapDown))).toEqual(['ana']);
  });
});

describe('a car that retires', () => {
  const carlIn = (laps: typeof fakeCircuitRaceLaps) =>
    raceTimelineOf(laps).cars.find(({ entry }) => entry.driverId === 'carl');

  /* Carl failing `seconds` after he starts lap 2, at 104 s. */
  const failingAfter = (seconds: number, laps = fakeCircuitRaceLaps) =>
    laps.map((state) => ({
      ...state,
      cars: state.cars.map((car) =>
        car.failedAtInSeconds === undefined ? car : { ...car, failedAtInSeconds: 104 + seconds },
      ),
    }));

  it('breaks down as far round as the nearest car that ran the lap was after as long', () => {
    /* Ana ran it in 100 s; Bea, next to him, stopped on it. */
    expect(carlIn(failingAfter(25))).toMatchObject({
      retirementCause: 'mechanical',
      retiresAtInSeconds: 129,
      lastLapEndsAtInSeconds: 204,
      stopped: { share: 0.25, clearedAtInSeconds: 229 },
    });
  });

  it('breaks down at the pace cars had up to there, on a lap that slowed further round', () => {
    vi.mocked(overtakingSpotsOf).mockReturnValue([{ at: 0.4, strength: 1 }]);
    /* Ana reached the spot 0.4 round lap 2 in 20 s, and took 80 s over the rest. */
    const slowed = failingAfter(10).map((state) => ({
      ...state,
      cars: state.cars.map((car) =>
        car.entry.driverId === 'ana' ? { ...car, lastLapSpotTimesInSeconds: [120] } : car,
      ),
    }));

    expect(carlIn(slowed)).toMatchObject({
      lastLapEndsAtInSeconds: 154,
      stopped: { share: 0.2 },
    });
  });

  it('breaks down where a car that then stopped was after as long, up to the pit entry', () => {
    vi.mocked(overtakingSpotsOf).mockReturnValue([{ at: 0.4, strength: 1 }]);
    vi.mocked(pitEntryAtOf).mockReturnValue(0.9);
    /* Bea, next to him, got to the spot 40 s into lap 2 and to the pit entry 115 s into it. */
    const besideBea = (seconds: number) =>
      carlIn(
        failingAfter(seconds).map((state) => ({
          ...state,
          cars: state.cars.map((car) =>
            car.entry.driverId === 'bea' && state.lapsCompleted === 2
              ? { ...car, lastLapSpotTimesInSeconds: [142], lastLapPitEntryInSeconds: 217 }
              : car,
          ),
        })),
      )?.stopped?.share;

    expect(besideBea(20)).toBeCloseTo(0.2);
    expect(besideBea(70)).toBeCloseTo(0.4 + 0.5 * (30 / 75));
  });

  it('crashes out where and when the race has it, and is cleared away a lap later', () => {
    expect(carlIn(fakeCrashRaceLaps)).toMatchObject({
      retirementCause: 'crash',
      retiresAtInSeconds: 154,
      lastLapEndsAtInSeconds: 204,
      stopped: { share: 0.5, clearedAtInSeconds: 254 },
    });
  });
});

describe('a race with a red flag', () => {
  const stopped = raceTimelineOf(fakeRedFlagRaceLaps);
  const bea = stopped.cars.find(({ entry }) => entry.driverId === 'bea');
  if (!bea) throw new Error('Bea is in the fake race');

  it('ends the lap as each car comes in, and starts the next one from the restart', () => {
    expect(bea.lineTimesInSeconds).toEqual([2, 102, 230, 331, 432]);
    expect([1, 2, 3, 4].map((lap) => lapStartInSeconds(bea, lap))).toEqual([2, 102, 230.5, 331]);
    expect(raceAt(stopped, 220).running.map(({ lapsCompleted }) => lapsCompleted)).toEqual([2, 1]);
  });

  it('keeps the old tyres until the restart, when every car has its new ones', () => {
    const stopsAt = (seconds: number) => carStateAt(bea, 2, seconds)?.stopsMade;

    expect(stopsAt(229.9)).toEqual([]);
    expect(stopsAt(230)).toEqual([{ lap: 2, compound: 'medium', duringSuspension: true }]);
    expect(bea.inLaps).toEqual([]);
  });

  it('measures the gaps at that line from the restart once the race is on again', () => {
    expect(pointTimeAt(stopped, bea, 2, 229.9)).toBe(230);
    expect(pointTimeAt(stopped, bea, 2, 230)).toBe(230.5);
    expect(pointTimeAt(stopped, bea, 3, 400)).toBe(331);
  });

  it('draws the screen again at the call, the restart and when that is no longer news', () => {
    expect(stopped.momentsInSeconds).toEqual(expect.arrayContaining([150, 230, 236]));
  });

  it('has a crashed car cleared away by the restart', () => {
    const [carl] = stopped.cars.filter(({ stopped: place }) => place !== null);
    expect(carl?.stopped).toEqual({ share: 0.5, clearedAtInSeconds: 230 });
  });
});
