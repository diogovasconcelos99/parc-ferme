/** What the hand-built races share: a car with nothing happened to it, and the race round East. */
import type { CarState, RaceState } from '../../engine';

export const car = (
  driverId: string,
  gridSlot: number,
  overrides: Partial<CarState>,
): CarState => ({
  entry: { driverId, teamId: `team-${driverId}` },
  gridSlot,
  racePace: 80,
  failureChancePerLap: 0,
  wideMomentChancePerLap: 0,
  spinChancePerLap: 0,
  retiringErrorChancePerLap: 0,
  lapsCompleted: 0,
  raceTimeInSeconds: 0,
  cleanAirLastLapInSeconds: null,
  startingCompound: 'soft',
  tyreAge: 0,
  stopsMade: [],
  plannedStops: [],
  retiredOnLap: null,
  retirementCause: null,
  damage: null,
  ...overrides,
});

/**
 * Builds the states of one race of `laps` laps: the cars after so many of them, each with the laps it
 * has completed by then.
 */
export const raceRoundEast =
  (laps: number) =>
  (lapsCompleted: number, cars: CarState[]): RaceState => ({
    circuit: {
      id: 'east',
      name: 'East',
      country: 'Eastland',
      laps,
      pitLossInSeconds: 20,
      tyreStress: 3,
      rainChance: 0,
    },
    seed: 1,
    lapsCompleted,
    cars: cars.map((raceCar) => ({
      ...raceCar,
      lapsCompleted: raceCar.retiredOnLap === null ? lapsCompleted : raceCar.retiredOnLap - 1,
    })),
    safetyCars: [],
    redFlags: [],
    blueFlags: [],
    penalties: [],
    fastestLap: null,
    crashesEnabled: true,
    weather: { showers: [], wetnessByLap: [] },
  });
