import { beforeEach, describe, expect, it, vi } from 'vitest';
import { carOf, circuit, oneCompound, order, setupOf, softLap } from '../testing/fakeRace';
import { createRace } from './createRace';
import {
  isFinishNear,
  isRaceFinished,
  lapsToSettledFinish,
  predictedFlagInSeconds,
} from './finish';
import type { FinishOptions } from './lap/lapRun';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from './raceNoise';
import { lapsToFlag, runToFlag, stepLap } from './raceState';
import type { RaceState } from './schema';

vi.mock('./raceNoise');

/* No noise: every lap is exactly its value. */
beforeEach(() => {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
});

/* A race of ten laps of 91.9 s, where each car after the first loses so many seconds on every lap. */
const raceLosing = (...lostInSecondsPerLap: number[]): RaceState => {
  const race = createRace(setupOf({ paces: [80, ...lostInSecondsPerLap.map(() => 80)] }));
  return {
    ...race,
    cars: race.cars.map((car, index) => ({
      ...car,
      damage: {
        permanentInSecondsPerLap: [0, ...lostInSecondsPerLap][index] ?? 0,
        frontWingInSecondsPerLap: 0,
        blownTyreInSecondsPerLap: 0,
      },
    })),
  };
};
const flagAtInSeconds = 10 * softLap(80);
const lapsCompletedIn = (race: RaceState | undefined) =>
  race?.cars.map((car) => [car.entry.driverId, car.lapsCompleted]);

describe('the finish', () => {
  it('has each car finish on the lap it is on when the winner takes the flag', () => {
    /* b ends lap 9 at 935.6 s and c lap 8 at 976.2 s, after the flag at 919 s. */
    const states = lapsToFlag(raceLosing(12, 30), oneCompound);

    expect(states).toHaveLength(circuit.laps + 1);
    expect(lapsCompletedIn(states.at(-1))).toEqual([
      ['a', 10],
      ['b', 9],
      ['c', 8],
    ]);
  });

  it('leaves a car that has finished as it crossed the line', () => {
    const states = lapsToFlag(raceLosing(30), oneCompound);

    expect(carOf(states[10] as RaceState, 'b')).toEqual(carOf(states[8] as RaceState, 'b'));
  });

  it('puts cars by laps completed, then by time', () => {
    /* c ends its eighth and last lap before b ends its ninth, and is still behind. */
    const atFlag = runToFlag(raceLosing(18, 24), oneCompound);

    expect(order(atFlag)).toEqual(['a', 'b', 'c']);
    expect(carOf(atFlag, 'c').raceTimeInSeconds).toBeLessThan(carOf(atFlag, 'b').raceTimeInSeconds);
  });

  it('has every car run every lap when none is lapped', () => {
    expect(lapsCompletedIn(runToFlag(raceLosing(1), oneCompound))).toEqual([
      ['a', 10],
      ['b', 10],
    ]);
  });

  it('ends the same run at once as lap by lap', () => {
    const race = raceLosing(12, 30);

    expect(runToFlag(race, oneCompound)).toEqual(lapsToFlag(race, oneCompound).at(-1));
  });
});

describe('lapsToSettledFinish', () => {
  const raceOf = (race: RaceState) => race;

  it('runs the last laps again when the winner takes the flag later than predicted', () => {
    /* The winner loses 30 s nobody could see coming on the last lap, so b starts it after all. */
    const runLap = vi.fn((race: RaceState, finish?: FinishOptions) => {
      const after = stepLap(race, oneCompound, { finish });
      if (after.lapsCompleted < 10) return after;
      const cars = after.cars.map((car) =>
        car.entry.driverId === 'a'
          ? { ...car, raceTimeInSeconds: car.raceTimeInSeconds + 30 }
          : car,
      );
      return { ...after, cars };
    });
    const race = raceLosing(12);

    const atFlag = lapsToSettledFinish(race, { raceOf, runLap }, oneCompound).at(-1);

    expect(lapsCompletedIn(atFlag)).toEqual([
      ['a', 10],
      ['b', 10],
    ]);
    expect(runLap.mock.calls.length).toBeGreaterThan(circuit.laps);
  });

  it('runs each lap once when the prediction is right', () => {
    const runLap = vi.fn((race: RaceState) => stepLap(race, oneCompound));

    lapsToSettledFinish(raceLosing(1), { raceOf, runLap }, oneCompound);

    expect(runLap).toHaveBeenCalledTimes(circuit.laps);
  });

  it('takes back a safety car called once the winner has taken the flag', () => {
    const safetyCar = {
      calledOnLap: 9,
      calledAtInSeconds: flagAtInSeconds + 5,
      lastLap: 10,
      firstPitEntryLaps: {},
      joinsOnLap: 10,
    };
    const noSafetyCarFrom: number[] = [];

    const atFlag = lapsToSettledFinish(
      /* b is still on lap 9, its last, as the winner finishes. */
      raceLosing(12),
      {
        raceOf,
        runLap: (race, finish) => {
          const after = stepLap(race, oneCompound, { finish });
          if (after.lapsCompleted !== 9) return after;
          const fromInSeconds = finish?.noSafetyCarFromInSeconds ?? Infinity;
          noSafetyCarFrom.push(fromInSeconds);
          return safetyCar.calledAtInSeconds < fromInSeconds
            ? { ...after, safetyCars: [safetyCar] }
            : after;
        },
      },
      oneCompound,
    ).at(-1);

    expect(noSafetyCarFrom).toEqual([Infinity, expect.closeTo(flagAtInSeconds)]);
    expect(atFlag?.safetyCars).toEqual([]);
  });
});

describe('isFinishNear', () => {
  const near = (race: RaceState) => isFinishNear(race, oneCompound);

  it('is true once the last running car could still be on a lap as the winner finishes', () => {
    const states = lapsToFlag(raceLosing(30), oneCompound);

    /* b is 240 s behind after 8 laps, and 180 s after 6 with four laps to go. */
    expect(states.map(near).indexOf(true)).toBe(7);
  });

  it('is always true before the last lap, and ignores cars that are out', () => {
    const race = raceLosing(0);
    const isOut = { retiredOnLap: 2, raceTimeInSeconds: 0 };

    expect(near({ ...race, lapsCompleted: 9 })).toBe(true);
    expect(
      near({
        ...race,
        cars: race.cars.map((car, index) => (index === 1 ? { ...car, ...isOut } : car)),
      }),
    ).toBe(false);
  });
});

describe('predictedFlagInSeconds', () => {
  it('is when the first car gets there in clean air, with its stops', () => {
    expect(predictedFlagInSeconds(raceLosing(12), oneCompound)).toBeCloseTo(flagAtInSeconds);

    /* With a boxing for 20 s, b gets there first: half a second back on the grid, and a second a lap. */
    const race = raceLosing(1);
    const boxing = race.cars.map((car) =>
      car.entry.driverId === 'a'
        ? { ...car, plannedStops: [{ lap: 4, compound: 'soft' as const }] }
        : car,
    );
    expect(predictedFlagInSeconds({ ...race, cars: boxing }, oneCompound)).toBeCloseTo(
      flagAtInSeconds + 10.5,
    );
  });
});

describe('isRaceFinished', () => {
  it('is true once the leaders have run every lap', () => {
    expect(isRaceFinished({ circuit, lapsCompleted: 9 })).toBe(false);
    expect(isRaceFinished({ circuit, lapsCompleted: 10 })).toBe(true);
  });
});
