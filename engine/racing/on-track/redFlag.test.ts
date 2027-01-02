import { describe, expect, it } from 'vitest';
import { isRestartLap, redFlagBroughtOut, type RetiringCrash } from './redFlag';

const balance = { chanceWhenOneCarRetires: 0.1, chanceWhenBothCarsRetire: 0.4 };
/* The leader ends lap 5 of 10 at 500 s, and laps in 100 s. */
const leader = { lap: 5, leaderFinishInSeconds: 500, referenceLapInSeconds: 100, raceLaps: 10 };
const crashAt = (happenedAtInSeconds: number, carsRetired = 1): RetiringCrash => ({
  happenedAtInSeconds,
  carsRetired,
  incident: { kind: 'error', at: 0.5, cars: [] },
});

describe('redFlagBroughtOut', () => {
  it('takes effect at the chance for the number of cars the crash retired', () => {
    const called = { calledOnLap: 5, calledAtInSeconds: 450 };

    expect(redFlagBroughtOut([crashAt(450)], 0.09, leader, balance)).toEqual(called);
    expect(redFlagBroughtOut([crashAt(450)], 0.11, leader, balance)).toBeUndefined();
    expect(redFlagBroughtOut([crashAt(450, 2)], 0.39, leader, balance)).toEqual(called);
    expect(redFlagBroughtOut([crashAt(450, 2)], 0.41, leader, balance)).toBeUndefined();
  });

  it('comes from the earliest crash to take effect, each keeping its own chance', () => {
    const crashes = [crashAt(480), crashAt(450)];

    expect(redFlagBroughtOut(crashes, 0.05, leader, balance)?.calledAtInSeconds).toBe(450);
    expect(redFlagBroughtOut(crashes, 0.15, leader, balance)?.calledAtInSeconds).toBe(480);
    expect(redFlagBroughtOut(crashes, 0.2, leader, balance)).toBeUndefined();
  });

  it('never comes with no crash, or at no chance', () => {
    const never = { chanceWhenOneCarRetires: 0, chanceWhenBothCarsRetire: 0 };

    expect(redFlagBroughtOut([], 0, leader, balance)).toBeUndefined();
    expect(redFlagBroughtOut([crashAt(450, 2)], 0, leader, never)).toBeUndefined();
  });

  it('never comes once the leader is on the last lap', () => {
    const calledWith = (lap: number, atInSeconds: number) =>
      redFlagBroughtOut([crashAt(atInSeconds)], 0, { ...leader, lap }, balance) !== undefined;

    expect(calledWith(9, 499)).toBe(true);
    /* A car well behind, still on lap 9. */
    expect(calledWith(9, 500)).toBe(false);
    expect(calledWith(8, 599)).toBe(true);
    expect(calledWith(8, 600)).toBe(false);
    expect(calledWith(10, 499)).toBe(false);
  });
});

describe('isRestartLap', () => {
  it('is the lap after a stoppage', () => {
    const redFlags = [
      {
        calledOnLap: 4,
        calledAtInSeconds: 350,
        stoppedAfterLap: 5,
        arrivalTimesInSeconds: {},
        restartsAtInSeconds: 520,
      },
    ];

    expect([5, 6, 7].map((lap) => isRestartLap({ redFlags }, lap))).toEqual([false, true, false]);
    expect(isRestartLap({ redFlags: [] }, 6)).toBe(false);
  });
});
