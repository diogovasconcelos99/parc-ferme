import { describe, expect, it } from 'vitest';
import type { ErrorBalance } from './balance';
import { errorChancesPerLapOf, errorOutcomeOf, highestErrorChanceOf } from './errors';

const errors: ErrorBalance = {
  wideMomentChancePerRace: 0.3,
  spinChancePerRace: 0.2,
  retirementChancePerRace: 0.1,
  pastCliffTimeLossMultiplier: 3,
  pastCliffRetirementMultiplier: 1.2,
  wideMomentLostTime: { minimumLostTimeInSeconds: 1, maximumLostTimeInSeconds: 5 },
  spinLostTime: { minimumLostTimeInSeconds: 4, maximumLostTimeInSeconds: 20 },
};

describe('errorChancesPerLapOf', () => {
  it("spreads the balance's chances over the race's laps", () => {
    const perLap = errorChancesPerLapOf(10, errors);

    expect(1 - (1 - perLap.wideMoment) ** 10).toBeCloseTo(0.3);
    expect(1 - (1 - perLap.spin) ** 10).toBeCloseTo(0.2);
    expect(1 - (1 - perLap.retirement) ** 10).toBeCloseTo(0.1);
  });
});

describe('highestErrorChanceOf', () => {
  it('is never under a chance that ends in an error, on fresh tyres or past the cliff', () => {
    const chances = { wideMoment: 0.03, spin: 0.02, retirement: 0.01 };
    const multipliers = [
      { pastCliffTimeLossMultiplier: 3, pastCliffRetirementMultiplier: 1.2 },
      { pastCliffTimeLossMultiplier: 1.2, pastCliffRetirementMultiplier: 3 },
      { pastCliffTimeLossMultiplier: 0.5, pastCliffRetirementMultiplier: 0.5 },
    ];

    for (const multiplier of multipliers) {
      const balance = { ...errors, ...multiplier };
      const roll = { outcome: highestErrorChanceOf(chances, balance), lostTime: 0.5 };

      expect(errorOutcomeOf(roll, chances, false, balance)).toBeNull();
      expect(errorOutcomeOf(roll, chances, true, balance)).toBeNull();
    }
  });
});

describe('errorOutcomeOf', () => {
  const chances = { wideMoment: 0.05, spin: 0.2, retirement: 0.1 };
  const outcomeOf = (roll: number, isPastCliff = false) =>
    errorOutcomeOf({ outcome: roll, lostTime: 0.75 }, chances, isPastCliff, errors);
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
    expect([0.11, 0.71, 0.73, 0.86, 0.88].map((outcome) => outcomeOf(outcome, true))).toEqual([
      retirement,
      spin,
      wideMoment,
      wideMoment,
      null,
    ]);
  });
});
