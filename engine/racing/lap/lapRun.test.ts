import { describe, expect, it, vi } from 'vitest';
import { floatAtDraw } from '../../shared';
import { setupOf, workingCopyOf } from '../../testing/fakeRace';
import { createRace } from '../createRace';
import { firstSafetyCarDrawOfLap, SAFETY_CAR_DRAWS_PER_LAP } from '../raceDraws';
import {
  clearLastStop,
  isStoppingOn,
  safetyCarRollOf,
  startsNextLap,
  type WorkingCar,
} from './lapRun';

/* The real draws, recorded, so a test can see which ones are taken. */
vi.mock('../../shared', async (importOriginal) => {
  const shared = await importOriginal<typeof import('../../shared')>();
  return { ...shared, floatAtDraw: vi.fn(shared.floatAtDraw) };
});

describe('isStoppingOn', () => {
  const car = {
    plannedStops: [
      { lap: 4, compound: 'medium' },
      { lap: 8, compound: 'hard' },
    ],
  } as const;

  it("is true on the lap of the car's next stop only", () => {
    expect(isStoppingOn(car, 3)).toBe(false);
    expect(isStoppingOn(car, 4)).toBe(true);
    expect(isStoppingOn(car, 8)).toBe(false);
  });

  it('is false for a car with no stops planned', () => {
    expect(isStoppingOn({ plannedStops: [] }, 4)).toBe(false);
  });
});

describe('clearLastStop', () => {
  const carWith = (stop: Partial<WorkingCar>): WorkingCar => ({
    ...(workingCopyOf(createRace(setupOf())).cars[0] as WorkingCar),
    ...stop,
  });

  it('clears the times of the last stop and nothing else, keeping the fields', () => {
    const car = carWith({ lastLapPitEntryInSeconds: 80, lastLapExtraStopInSeconds: 5 });
    const fields = Object.keys(car);

    clearLastStop(car);

    expect(car).toEqual(carWith({}));
    expect(Object.keys(car)).toEqual(fields);
  });

  it('clears a time of 0 too', () => {
    const car = carWith({ lastLapPitEntryInSeconds: 0, lastLapExtraStopInSeconds: 0 });

    clearLastStop(car);

    expect(car.lastLapPitEntryInSeconds).toBeUndefined();
    expect(car.lastLapExtraStopInSeconds).toBeUndefined();
  });
});

describe('safetyCarRollOf', () => {
  const race = createRace(setupOf({ paces: [80, 80, 80] }));
  const { laps } = race.circuit;

  it('is the same each time it is asked for, and depends on the seed', () => {
    const [car] = race.cars;
    if (!car) throw new Error('No cars');

    expect(safetyCarRollOf(race, 2, car, 1)).toBe(safetyCarRollOf(race, 2, car, 1));
    expect(safetyCarRollOf({ ...race, seed: 8 }, 2, car, 1)).not.toBe(
      safetyCarRollOf(race, 2, car, 1),
    );
  });

  it("takes a draw of its own for each car, lap and roll, clear of the laps' own", () => {
    vi.mocked(floatAtDraw).mockClear();
    for (let lap = 1; lap <= laps; lap++) {
      for (const car of race.cars) for (const draw of [0, 1]) safetyCarRollOf(race, lap, car, draw);
    }
    const carDraws = vi.mocked(floatAtDraw).mock.calls.map(([, draw]) => draw);
    const lapDraws = Array.from({ length: laps }, (_, index) => {
      const first = firstSafetyCarDrawOfLap(race.cars.length, laps, index + 1);
      return Array.from({ length: SAFETY_CAR_DRAWS_PER_LAP }, (_draw, draw) => first + draw);
    }).flat();

    expect(carDraws).toHaveLength(laps * 3 * 2);
    expect(new Set([...carDraws, ...lapDraws]).size).toBe(carDraws.length + lapDraws.length);
  });
});

describe('startsNextLap', () => {
  const race = { lapsCompleted: 8 };
  const car = { retiredOnLap: null, lapsCompleted: 8, raceTimeInSeconds: 900 };

  it('is true of a running car, until the winner has taken the flag', () => {
    expect(startsNextLap(race, car)).toBe(true);
    expect(startsNextLap(race, car, { flagAtInSeconds: 900.1 })).toBe(true);
    expect(startsNextLap(race, car, { flagAtInSeconds: 900 })).toBe(false);
  });

  it('is never true again once a car has missed a lap or retired', () => {
    expect(startsNextLap(race, { ...car, lapsCompleted: 7 })).toBe(false);
    expect(startsNextLap(race, { ...car, retiredOnLap: 8 })).toBe(false);
  });
});
