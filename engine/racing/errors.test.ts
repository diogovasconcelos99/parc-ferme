import { describe, expect, it } from 'vitest';
import type { ErrorBalance } from './balance';
import { errorChancesPerLapOf, errorOutcomeOf } from './errors';

const errors: ErrorBalance = {
  timeLossChancePerRace: 0.2,
  retirementChancePerRace: 0.1,
  pastCliffTimeLossMultiplier: 3,
  pastCliffRetirementMultiplier: 1.2,
  minimumLostTimeInSeconds: 4,
  maximumLostTimeInSeconds: 20,
};

describe('errorChancesPerLapOf', () => {
  it("spreads the balance's chances over the race's laps", () => {
    const perLap = errorChancesPerLapOf(10, errors);

    expect(1 - (1 - perLap.timeLoss) ** 10).toBeCloseTo(0.2);
    expect(1 - (1 - perLap.retirement) ** 10).toBeCloseTo(0.1);
  });
});

describe('errorOutcomeOf', () => {
  const chances = { timeLoss: 0.2, retirement: 0.1 };
  const outcomeOf = (roll: number, isPastCliff = false) =>
    errorOutcomeOf({ outcome: roll, lostTime: 0.5 }, chances, isPastCliff, errors);
  const retired = { retired: true, lostTimeInSeconds: 0 };
  const delayed = { retired: false, lostTimeInSeconds: 12 };

  it('retires, delays or leaves a car alone by its roll', () => {
    expect([outcomeOf(0.05), outcomeOf(0.2), outcomeOf(0.31)]).toEqual([retired, delayed, null]);
  });

  it('raises losing time a lot and retiring a little past the cliff', () => {
    expect([outcomeOf(0.11, true), outcomeOf(0.71, true), outcomeOf(0.73, true)]).toEqual([
      retired,
      delayed,
      null,
    ]);
  });
});
