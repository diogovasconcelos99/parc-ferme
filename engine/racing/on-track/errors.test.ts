import { describe, expect, it } from 'vitest';
import type { ErrorBalance } from '../balance';
import {
  errorChancesPerLapOf,
  errorOutcomeOf,
  highestErrorChanceOf,
  type ErrorConditions,
} from './errors';

const errors: ErrorBalance = {
  wideMomentChancePerRace: 0.3,
  spinChancePerRace: 0.2,
  retirementChancePerRace: 0.1,
  pastCliffTimeLossMultiplier: 3,
  pastCliffRetirementMultiplier: 1.2,
  wetTimeLossMultiplier: 2,
  wetRetirementMultiplier: 1.5,
  wrongTyreMultiplier: 2,
  wideMomentLostTime: { minimumLostTimeInSeconds: 1, maximumLostTimeInSeconds: 5 },
  spinLostTime: { minimumLostTimeInSeconds: 4, maximumLostTimeInSeconds: 20 },
};

/* On a dry track and tyres short of their cliff, unless told otherwise. */
const conditions = (changes: Partial<ErrorConditions> = {}): ErrorConditions => ({
  isPastCliff: false,
  isWet: false,
  isOnWrongTyre: false,
  ...changes,
});

describe('errorChancesPerLapOf', () => {
  it("spreads the balance's chances over the race's laps", () => {
    const perLap = errorChancesPerLapOf(10, errors);

    expect(1 - (1 - perLap.wideMoment) ** 10).toBeCloseTo(0.3);
    expect(1 - (1 - perLap.spin) ** 10).toBeCloseTo(0.2);
    expect(1 - (1 - perLap.retirement) ** 10).toBeCloseTo(0.1);
  });
});

describe('highestErrorChanceOf', () => {
  it('is never under a chance that ends in an error, whatever the tyres and the track', () => {
    const chances = { wideMoment: 0.03, spin: 0.02, retirement: 0.01 };
    const multipliers = [
      { pastCliffTimeLossMultiplier: 3, pastCliffRetirementMultiplier: 1.2 },
      { pastCliffTimeLossMultiplier: 1.2, pastCliffRetirementMultiplier: 3 },
      { pastCliffTimeLossMultiplier: 0.5, pastCliffRetirementMultiplier: 0.5 },
    ];

    for (const multiplier of multipliers) {
      const balance = { ...errors, ...multiplier };
      for (const isWet of [false, true]) {
        const roll = { outcome: highestErrorChanceOf(chances, isWet, balance), lostTime: 0.5 };
        for (const isPastCliff of [false, true]) {
          for (const isOnWrongTyre of [false, isWet]) {
            const lap = { isPastCliff, isWet, isOnWrongTyre };
            expect(errorOutcomeOf(roll, chances, lap, balance)).toBeNull();
          }
        }
      }
    }
  });

  it('is as low on a dry track as if it never rained', () => {
    const chances = { wideMoment: 0.03, spin: 0.02, retirement: 0.01 };

    expect(highestErrorChanceOf(chances, false, errors)).toBeCloseTo(0.18);
  });
});

describe('errorOutcomeOf', () => {
  const chances = { wideMoment: 0.05, spin: 0.2, retirement: 0.1 };
  const outcomeOf = (roll: number, changes?: Partial<ErrorConditions>) =>
    errorOutcomeOf({ outcome: roll, lostTime: 0.75 }, chances, conditions(changes), errors);
  const retirement = { kind: 'error', retired: true, lostTimeInSeconds: 0 };
  const spin = { kind: 'error', retired: false, lostTimeInSeconds: 12 };
  const wideMoment = { kind: 'wide-moment', retired: false, lostTimeInSeconds: 3 };

  it('has a car retire, spin, run wide or make no error by its roll', () => {
    expect([outcomeOf(0.05), outcomeOf(0.2), outcomeOf(0.31), outcomeOf(0.36)]).toEqual([
      retirement,
      spin,
      wideMoment,
      null,
    ]);
  });

  it('raises losing time a lot and retiring a little past the cliff', () => {
    expect(
      [0.11, 0.71, 0.73, 0.86, 0.88].map((roll) => outcomeOf(roll, { isPastCliff: true })),
    ).toEqual([retirement, spin, wideMoment, wideMoment, null]);
  });

  it('raises them on a wet track, by less for retiring', () => {
    /* Retiring up to 0.15, a spin up to 0.55 and a wide moment up to 0.65. */
    expect(
      [0.14, 0.16, 0.54, 0.56, 0.64, 0.66].map((roll) => outcomeOf(roll, { isWet: true })),
    ).toEqual([retirement, spin, spin, wideMoment, wideMoment, null]);
  });

  it('doubles all of them again on the wrong tyre', () => {
    const rare = { wideMoment: 0.01, spin: 0.02, retirement: 0.01 };
    const kindOf = (outcome: number) =>
      errorOutcomeOf(
        { outcome, lostTime: 0 },
        rare,
        conditions({ isWet: true, isOnWrongTyre: true }),
        errors,
      );

    /* Retiring up to 0.03, a spin up to 0.11 and a wide moment up to 0.15. */
    expect([0.029, 0.031, 0.109, 0.111, 0.149].map((roll) => kindOf(roll)?.kind)).toEqual([
      'error',
      'error',
      'error',
      'wide-moment',
      'wide-moment',
    ]);
    expect([0.029, 0.031].map((roll) => kindOf(roll)?.retired)).toEqual([true, false]);
    expect(kindOf(0.151)).toBeNull();
  });
});
