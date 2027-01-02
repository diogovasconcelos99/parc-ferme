import { describe, expect, it } from 'vitest';
import type { RaceState } from '../../../../engine';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import { isSlowedLap, safetyCarAt, safetyCarPeriodsOf } from './safetyCarPeriods';

const FINISH = 725.5;
const periods = safetyCarPeriodsOf(fakeSafetyCarRaceLaps, FINISH);
const slowDowns = { safetyCarPeriods: periods, redFlagPeriods: [] };

/* The fake race with its safety car called at another time or staying for other laps. */
const periodWith = (safetyCar: Partial<RaceState['safetyCars'][number]>) =>
  safetyCarPeriodsOf(
    fakeSafetyCarRaceLaps.map((race) => ({
      ...race,
      safetyCars: race.safetyCars.map((called) => ({ ...called, ...safetyCar })),
    })),
    FINISH,
  )[0];

describe('safetyCarPeriodsOf', () => {
  it('starts the queue, the last lap and the racing after it as the leader crosses the line', () => {
    expect(periods).toEqual([
      {
        calledOnLap: 2,
        calledAtInSeconds: 150,
        lastLap: 4,
        firstPitEntryLaps: { ana: 3, bea: 2 },
        joinsOnLap: 4,
        queueStartsAtInSeconds: 345,
        lastLapStartsAtInSeconds: 345,
        endsAtInSeconds: 525,
        staysToFlag: false,
        endsInRedFlag: false,
      },
    ]);
  });

  it('joins on the lap the race has it join on, however soon', () => {
    expect(periodWith({ joinsOnLap: 3 })?.queueStartsAtInSeconds).toBe(215);
  });

  it('ends with the race when it stays out to the flag', () => {
    expect(periodWith({ lastLap: 6 })).toMatchObject({
      lastLapStartsAtInSeconds: 625,
      endsAtInSeconds: FINISH,
      staysToFlag: true,
    });
  });

  it('starts nothing before it is called, when the leader is already a lap on', () => {
    /* A backmarker's incident on lap 1, once Ana has started lap 3. */
    expect(
      periodWith({ calledOnLap: 1, calledAtInSeconds: 220, joinsOnLap: 3 })?.queueStartsAtInSeconds,
    ).toBe(220);
  });

  it('has none for a race without one', () => {
    expect(safetyCarPeriodsOf([], 0)).toEqual([]);
  });
});

describe('safetyCarAt', () => {
  it('is out from the call until racing starts again', () => {
    const isOutAt = (seconds: number) => safetyCarAt(periods, seconds) !== undefined;

    expect([149.9, 150, 524.9, 525].map(isOutAt)).toEqual([false, true, true, false]);
  });
});

describe('isSlowedLap', () => {
  it('counts a lap only partly slowed, but not one ended before the call or raced after it', () => {
    expect(isSlowedLap(slowDowns, 2, 149)).toBe(false);
    expect(isSlowedLap(slowDowns, 2, 215)).toBe(true);
    expect(isSlowedLap(slowDowns, 4, 525.5)).toBe(true);
    expect(isSlowedLap(slowDowns, 5, 625)).toBe(false);
  });
});

describe('a red flag', () => {
  const calledAtInSeconds = 180;
  const redFlag = {
    calledOnLap: 2,
    calledAtInSeconds,
    stoppedAfterLap: 2,
    arrivalTimesInSeconds: { ana: 215, bea: 230 },
    restartsAtInSeconds: 230,
  };

  it('ends the safety car it takes over from as it is called', () => {
    const raced = fakeSafetyCarRaceLaps.map((race) => ({ ...race, redFlags: [redFlag] }));
    const takenOver = safetyCarPeriodsOf(raced, FINISH);

    expect(takenOver).toMatchObject([{ endsAtInSeconds: 180, endsInRedFlag: true }]);
    expect(
      [150, 179.9, 180].map((seconds) => safetyCarAt(takenOver, seconds)?.calledOnLap),
    ).toEqual([2, 2, undefined]);
  });

  it('slows the laps from its call to the restart', () => {
    const slowedBy = {
      safetyCarPeriods: [],
      redFlagPeriods: [{ ...redFlag, suspendedAtInSeconds: 215 }],
    };

    expect(isSlowedLap(slowedBy, 2, 179)).toBe(false);
    expect(isSlowedLap(slowedBy, 2, 215)).toBe(true);
    expect(isSlowedLap(slowedBy, 3, 330)).toBe(false);
  });
});
