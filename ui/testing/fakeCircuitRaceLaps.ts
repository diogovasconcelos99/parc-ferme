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
 * Carl breaks down on lap 2, at 204 s: a leader's lap (Ana's 100 s) after he crossed the line.
 */
import type { CarState, RaceState } from '../../engine';

const car = (driverId: string, gridSlot: number, overrides: Partial<CarState>): CarState => ({
  entry: { driverId, teamId: `team-${driverId}` },
  gridSlot,
  racePace: 80,
  failureChancePerLap: 0,
  raceTimeInSeconds: 0,
  cleanAirLastLapInSeconds: null,
  startingCompound: 'soft',
  tyreAge: 0,
  stopsMade: [],
  plannedStops: [],
  retiredOnLap: null,
  ...overrides,
});

const state = (lapsCompleted: number, cars: CarState[]): RaceState => ({
  circuit: {
    id: 'east',
    name: 'East',
    country: 'Eastland',
    laps: 3,
    pitLossInSeconds: 20,
    tyreStress: 3,
  },
  seed: 1,
  lapsCompleted,
  cars,
});

const stop = { lap: 2, compound: 'hard' } as const;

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
    car('carl', 2, { raceTimeInSeconds: 104, tyreAge: 1, retiredOnLap: 2 }),
  ]),
  state(3, [
    car('ana', 0, { raceTimeInSeconds: 300, tyreAge: 3 }),
    car('bea', 1, { raceTimeInSeconds: 322, tyreAge: 1, stopsMade: [stop] }),
    car('carl', 2, { raceTimeInSeconds: 104, tyreAge: 1, retiredOnLap: 2 }),
  ]),
];
