import { describe, expect, it } from 'vitest';
import type { PenaltyBalance } from '../balance';
import { penaltiesAfterStop, penaltyForContact, pendingPenaltyInSeconds } from './penalties';
import type { Penalty } from '../schema';

const balance: PenaltyBalance = {
  attackerAtFaultShare: 0.5,
  defenderAtFaultShare: 0.2,
  contactPenaltyInSeconds: 4,
  retiringContactPenaltyInSeconds: 9,
  earlierStopWindowInSeconds: 2,
};
const penaltyOf = (penalty: Partial<Penalty> = {}): Penalty => ({
  driverId: 'ana',
  givenOnLap: 3,
  sizeInSeconds: 4,
  servedOnLap: null,
  ...penalty,
});

describe('penaltyForContact', () => {
  /* Ana tries to pass Bea. */
  const judged = (
    roll: number,
    { anaRetired = false, beaRetired = false } = {},
    judgedWith = balance,
  ) =>
    penaltyForContact(
      {
        lap: 3,
        cars: [
          { driverId: 'ana', retired: anaRetired, lostTimeInSeconds: 0 },
          { driverId: 'bea', retired: beaRetired, lostTimeInSeconds: 0 },
        ],
      },
      roll,
      judgedWith,
    );

  it('blames each driver for their own share of contacts, and nobody for the rest', () => {
    expect(judged(0)).toEqual(penaltyOf());
    expect(judged(0.49)?.driverId).toBe('ana');
    expect(judged(0.51)?.driverId).toBe('bea');
    expect(judged(0.71)).toBeNull();
  });

  it('is bigger when the other car is out', () => {
    expect(judged(0, { beaRetired: true })).toEqual(penaltyOf({ sizeInSeconds: 9 }));
    expect(judged(0.6, { anaRetired: true })).toEqual(
      penaltyOf({ driverId: 'bea', sizeInSeconds: 9 }),
    );
  });

  it('gives none when the car at fault is out, whatever became of the other', () => {
    expect(judged(0, { anaRetired: true })).toBeNull();
    expect(judged(0, { anaRetired: true, beaRetired: true })).toBeNull();
  });

  it('gives none with both shares at 0', () => {
    const blameless = { ...balance, attackerAtFaultShare: 0, defenderAtFaultShare: 0 };

    expect(judged(0, {}, blameless)).toBeNull();
  });
});

describe('pendingPenaltyInSeconds', () => {
  it("adds up a driver's penalties still to be served", () => {
    const penalties = [
      penaltyOf(),
      penaltyOf({ sizeInSeconds: 9 }),
      penaltyOf({ sizeInSeconds: 100, servedOnLap: 5 }),
      penaltyOf({ sizeInSeconds: 100, driverId: 'bea' }),
    ];

    expect(pendingPenaltyInSeconds(penalties, 'ana')).toBe(13);
    expect(pendingPenaltyInSeconds(penalties, 'carl')).toBe(0);
  });
});

describe('penaltiesAfterStop', () => {
  it('serves all a driver had pending, and leaves the others as they were', () => {
    const served = penaltyOf({ servedOnLap: 5 });
    const beasPenalty = penaltyOf({ driverId: 'bea' });

    expect(penaltiesAfterStop([served, penaltyOf(), beasPenalty, penaltyOf()], 'ana', 8)).toEqual([
      served,
      penaltyOf({ servedOnLap: 8 }),
      beasPenalty,
      penaltyOf({ servedOnLap: 8 }),
    ]);
  });
});
