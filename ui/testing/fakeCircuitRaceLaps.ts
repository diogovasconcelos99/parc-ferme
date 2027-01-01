/**
 * A short race built by hand for the circuit map tests, to go with `fakeCircuitOutline` (a lap of
 * 3200, the pit lane leaving it at 2900 and rejoining it at 300). Three cars, three laps, a pit loss
 * of 20 s, and round times: every lap without a stop takes 100 s, so a car runs at 32 a second.
 *
 * | after lap | Ana | Bea                      | Carl       |
 * | --------- | --- | ------------------------ | ---------- |
 * | 0 (grid)  | 0   | 2                        | 4          |
 * | 1         | 100 | 102                      | 104        |
 * | 2         | 200 | 222 (in-lap, 100 + 20 s) | broke down |
 * | 3         | 300 | 322 (out-lap)            |            |
 *
 * Carl breaks down at the very end of lap 2, at 204 s.
 */
import type { RaceState } from '../../engine';
import { car, raceRoundEast } from './fakeRaceState';

const state = raceRoundEast(3);

const stop = { lap: 2, compound: 'hard' } as const;
const breakdown = {
  retiredOnLap: 2,
  retirementCause: 'mechanical',
  failedAtInSeconds: 204,
} as const;

export const fakeCircuitRaceLaps: RaceState[] = [
  state(0, [
    car('ana', 0, { raceTimeInSeconds: 0 }),
    car('bea', 1, { raceTimeInSeconds: 2, plannedStops: [stop] }),
    car('carl', 2, { raceTimeInSeconds: 4 }),
  ]),
  state(1, [
    car('ana', 0, { raceTimeInSeconds: 100, tyreAge: 1 }),
    car('bea', 1, { raceTimeInSeconds: 102, tyreAge: 1, plannedStops: [stop] }),
    car('carl', 2, { raceTimeInSeconds: 104, tyreAge: 1 }),
  ]),
  state(2, [
    car('ana', 0, { raceTimeInSeconds: 200, tyreAge: 2 }),
    car('bea', 1, { raceTimeInSeconds: 222, stopsMade: [stop] }),
    car('carl', 2, { raceTimeInSeconds: 104, tyreAge: 1, ...breakdown }),
  ]),
  state(3, [
    car('ana', 0, { raceTimeInSeconds: 300, tyreAge: 3 }),
    car('bea', 1, { raceTimeInSeconds: 322, tyreAge: 1, stopsMade: [stop] }),
    car('carl', 2, { raceTimeInSeconds: 104, tyreAge: 1, ...breakdown }),
  ]),
];

/*
 * The same race with Carl crashing out instead: into Bea, half way round lap 2, at 154 s, on a lap
 * he would have ended at 204 s. He is cleared away a leader's lap (100 s) later.
 */
export const fakeCrashRaceLaps: RaceState[] = fakeCircuitRaceLaps.map((lapState) => {
  if (lapState.lapsCompleted < 2) return lapState;
  const cars = lapState.cars.map((raceCar) =>
    raceCar.entry.driverId === 'carl'
      ? car('carl', 2, {
          lapsCompleted: 1,
          raceTimeInSeconds: 104,
          tyreAge: 1,
          retiredOnLap: 2,
          retirementCause: 'crash',
          ...(lapState.lapsCompleted === 2 && { lastLapSpotTimesInSeconds: [154] }),
        })
      : raceCar,
  );
  if (lapState.lapsCompleted > 2) return { ...lapState, cars };
  const incident = {
    kind: 'contact' as const,
    at: 0.5,
    cars: [
      { driverId: 'carl', retired: true, lostTimeInSeconds: 0 },
      { driverId: 'bea', retired: false, lostTimeInSeconds: 0 },
    ],
  };
  return { ...lapState, cars, lastLapIncidents: [incident] };
});
