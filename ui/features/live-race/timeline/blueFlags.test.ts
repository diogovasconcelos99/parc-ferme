import { describe, expect, it } from 'vitest';
import type { BlueFlag, RaceState } from '../../../../engine';
import { fakeLappedRaceLaps } from '../../../testing/fakeLappedRaceLaps';
import {
  BLUE_FLAG_SHOWN_FOR_IN_SECONDS,
  blueFlaggedDriverIdsAt,
  lappedByLeaderEventsOf,
  lappingsOf,
} from './blueFlags';
import { raceTimelineOf } from './raceTimeline';
import type { SafetyCarPeriod } from './safetyCarPeriods';

const flagOf = (flag: Partial<BlueFlag> = {}): BlueFlag => ({
  lappedDriverId: 'carl',
  lappingDriverId: 'ana',
  lap: 2,
  lapsAhead: 1,
  at: 0.2,
  timeInSeconds: 228,
  lappedCarLostTimeInSeconds: 0.5,
  lappingCarLostTimeInSeconds: 0.1,
  ...flag,
});

/* Each flag is in the race from the end of its lap on, as the race keeps them. */
const raceWith = (...blueFlags: readonly BlueFlag[]) =>
  raceTimelineOf(
    fakeLappedRaceLaps.map((state): RaceState => ({
      ...state,
      blueFlags: blueFlags.filter(({ lap }) => lap <= state.lapsCompleted),
    })),
  );

/*
 * Ana laps in 100 s and Carl in 190 s. Carl starts lap 2 at 190 s, 10 s before Ana starts lap 3, and
 * is 80 s behind her at the end of them, so she goes past a ninth of the way round, at 211.1 s.
 */
const PASSED_AT_IN_SECONDS = 190 + 190 / 9;

describe('lappingsOf', () => {
  it('has each flag once, when the other car goes past on the road', () => {
    expect(lappingsOf(raceWith(flagOf()))).toEqual([
      {
        lappedDriverId: 'carl',
        lappingDriverId: 'ana',
        lappingCarLap: 3,
        timeInSeconds: expect.closeTo(PASSED_AT_IN_SECONDS),
      },
    ]);
  });

  it('has a car that goes past a lap later than predicted', () => {
    expect(lappingsOf(raceWith(flagOf({ lap: 1 })))).toMatchObject([
      { lappingCarLap: 3, timeInSeconds: expect.closeTo(PASSED_AT_IN_SECONDS) },
    ]);
  });

  it('leaves out a car the other never gets past', () => {
    /* Bea is 30 s a lap slower than Ana, who is a lap behind lapping her to the flag. */
    expect(lappingsOf(raceWith(flagOf({ lappedDriverId: 'bea' })))).toEqual([]);
  });

  it('leaves out a car passed with the safety car out', () => {
    const safetyCar = { calledAtInSeconds: 205, endsAtInSeconds: 300 } as SafetyCarPeriod;

    expect(lappingsOf({ ...raceWith(flagOf()), safetyCarPeriods: [safetyCar] })).toEqual([]);
  });

  it('has none in a race without flags', () => {
    expect(lappingsOf(raceWith())).toEqual([]);
  });
});

describe('blueFlaggedDriverIdsAt', () => {
  it('has a car from a little before the other goes past until it does', () => {
    const lappings = [
      { lappedDriverId: 'carl', lappingDriverId: 'ana', lappingCarLap: 3, timeInSeconds: 211 },
    ];
    const shownAt = (timeInSeconds: number) => [...blueFlaggedDriverIdsAt(lappings, timeInSeconds)];

    expect(shownAt(211 - BLUE_FLAG_SHOWN_FOR_IN_SECONDS - 0.1)).toEqual([]);
    expect(shownAt(211 - BLUE_FLAG_SHOWN_FOR_IN_SECONDS)).toEqual(['carl']);
    expect(shownAt(210.9)).toEqual(['carl']);
    expect(shownAt(211)).toEqual([]);
  });
});

describe('lappedByLeaderEventsOf', () => {
  it('tells of a car the leader laps, on the lap the leader is on', () => {
    expect(lappedByLeaderEventsOf(raceWith(flagOf()))).toMatchObject([
      { lappedDriverId: 'carl', lappingDriverId: 'ana', lap: 3 },
    ]);
  });

  it('does not tell of a car lapped by another', () => {
    /* Bea starts lap 4 at 390 s, 10 s after Carl starts lap 3, and is past him on it. */
    const raced = raceWith(flagOf({ lappingDriverId: 'bea', lap: 3 }));

    expect(lappingsOf(raced)).toHaveLength(1);
    expect(lappedByLeaderEventsOf(raced)).toEqual([]);
  });
});
