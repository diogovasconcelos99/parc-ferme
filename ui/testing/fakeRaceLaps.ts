/**
 * A short race built by hand for the live race tests: three cars, two laps, round times. Bea
 * passes Ana on lap 1 and stops for hards at its end; Carl breaks down on lap 2.
 *
 * | after lap | Bea          | Ana   | Carl           |
 * | --------- | ------------ | ----- | -------------- |
 * | 0 (grid)  | 0.5          | 0     | 1              |
 * | 1         | 99 (pitted)  | 100   | 101            |
 * | 2         | 198          | 200   | broke down     |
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
    laps: 2,
    pitLossInSeconds: 20,
    tyreStress: 3,
  },
  seed: 1,
  lapsCompleted,
  cars,
});

const stop = { lap: 1, compound: 'hard' } as const;

export const fakeRaceLaps: RaceState[] = [
  state(0, [
    car('ana', 0, { raceTimeInSeconds: 0 }),
    car('bea', 1, { raceTimeInSeconds: 0.5, plannedStops: [stop] }),
    car('carl', 2, { raceTimeInSeconds: 1 }),
  ]),
  state(1, [
    car('bea', 1, { raceTimeInSeconds: 99, stopsMade: [stop] }),
    car('ana', 0, { raceTimeInSeconds: 100, tyreAge: 1, cleanAirLastLapInSeconds: 99.2 }),
    car('carl', 2, { raceTimeInSeconds: 101, tyreAge: 1 }),
  ]),
  state(2, [
    car('bea', 1, { raceTimeInSeconds: 198, tyreAge: 1, stopsMade: [stop] }),
    car('ana', 0, { raceTimeInSeconds: 200, tyreAge: 2 }),
    car('carl', 2, { raceTimeInSeconds: 101, tyreAge: 1, retiredOnLap: 2 }),
  ]),
];
