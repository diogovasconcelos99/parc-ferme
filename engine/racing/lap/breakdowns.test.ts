import { beforeEach, describe, expect, it, vi } from 'vitest';
import { floatAtDraw } from '../../shared';
import { setupOf, workingCopyOf } from '../../testing/fakeRace';
import { createRace } from '../createRace';
import { breaksDown, failureChancePerLapOf } from './breakdowns';
import type { WorkingCar } from './lapRun';

/* The real draws, unless a test sets them. */
vi.mock('../../shared', async (importOriginal) => {
  const shared = await importOriginal<typeof import('../../shared')>();
  return { ...shared, floatAtDraw: vi.fn(shared.floatAtDraw) };
});
beforeEach(() => void vi.mocked(floatAtDraw).mockReset());

describe('failureChancePerLapOf', () => {
  const laps = 50;
  const balancing = { chanceChangePerFailure: 0.1, seasons: 5 };
  /* The chance of breaking down at some point in the race. */
  const chanceInRace = (reliability: number, failureLead: number) =>
    1 - (1 - failureChancePerLapOf(reliability, laps, failureLead, balancing)) ** laps;

  it("leaves a driver level with their teammate the car's reliability over the race", () => {
    expect(chanceInRace(0.8, 0)).toBeCloseTo(0.2);
  });

  it('is smaller for a driver with more failures than their teammate, and bigger with fewer', () => {
    expect(chanceInRace(0.8, 3)).toBeCloseTo(0.2 * 0.7);
    expect(chanceInRace(0.8, -3)).toBeCloseTo(0.2 * 1.3);
  });

  it('goes no lower than never, and no higher than twice as often', () => {
    expect(chanceInRace(0.8, 100)).toBe(0);
    expect(chanceInRace(0.8, -100)).toBeCloseTo(0.4);
  });

  it('stays a chance when twice as often would be more than certain', () => {
    expect(failureChancePerLapOf(0.3, laps, -100, balancing)).toBe(1);
  });

  it('never fails a car that is fully reliable', () => {
    expect(failureChancePerLapOf(1, laps, 0, balancing)).toBe(0);
    expect(failureChancePerLapOf(1, laps, -3, balancing)).toBe(0);
  });
});

describe('breaksDown', () => {
  const raceWith = (car: Partial<WorkingCar>) => {
    const race = workingCopyOf(createRace(setupOf()));
    const changed: WorkingCar = { ...(race.cars[1] as WorkingCar), ...car };
    race.cars[1] = changed;
    return { race, car: changed };
  };

  it('leaves a car as it was when its roll is not under its chance', () => {
    const { race, car } = raceWith({ failureChancePerLap: 0.25 });
    const before = { ...car };
    vi.mocked(floatAtDraw).mockReturnValue(0.25);

    expect(breaksDown(race, car, 3, 90)).toBe(false);
    expect(car).toEqual(before);
  });

  it('retires a car whose roll is under its chance, stopped part way round the lap', () => {
    const { race, car } = raceWith({ failureChancePerLap: 0.25, raceTimeInSeconds: 200 });
    vi.mocked(floatAtDraw).mockReturnValueOnce(0.24).mockReturnValueOnce(0.5);

    expect(breaksDown(race, car, 3, 90)).toBe(true);
    expect(car).toMatchObject({
      retiredOnLap: 3,
      retirementCause: 'mechanical',
      failedAtInSeconds: 200 + 0.5 * 90,
    });
  });

  it('clears what the lap before left, keeping the fields, as removing one slows races down', () => {
    const { race, car } = raceWith({
      failureChancePerLap: 1,
      lastLapSpotTimesInSeconds: [30, 60],
      fightBack: { againstDriverId: 'a', lapsLeft: 2 },
    });
    const fields = Object.keys(car);
    vi.mocked(floatAtDraw).mockReturnValue(0);

    breaksDown(race, car, 3, 90);

    expect(car.lastLapSpotTimesInSeconds).toBeUndefined();
    expect(car.fightBack).toBeUndefined();
    expect(Object.keys(car)).toEqual(fields);
  });

  it('gives every car a roll of its own on every lap', () => {
    const race = workingCopyOf(createRace(setupOf({ paces: [80, 80, 80] })));
    vi.mocked(floatAtDraw).mockClear();
    vi.mocked(floatAtDraw).mockReturnValue(0.5);

    for (let lap = 1; lap <= race.circuit.laps; lap++) {
      for (const car of race.cars) breaksDown(race, car, lap, 90);
    }

    const draws = vi.mocked(floatAtDraw).mock.calls.map(([, draw]) => draw);
    expect(draws).toHaveLength(3 * race.circuit.laps);
    expect(new Set(draws).size).toBe(draws.length);
  });
});
