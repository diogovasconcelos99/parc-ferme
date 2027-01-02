/**
 * A small race for the tests of the race state, with cars a, b, c... on its grid.
 */
import {
  type CarState,
  type Circuit,
  type Entry,
  type RaceBalance,
  type RaceSetup,
  type RaceState,
  type Strategy,
  stepLap,
} from '../racing';
import type { Season } from '../season';
import { fakeBalance } from './fakeWorld';

/*
 * Round values set here, so retuning balance.json cannot break these tests: no randomness, no
 * wear and no failures unless a test asks for them, so every lap time can be worked out by hand.
 */
export const balance: RaceBalance = {
  ...fakeBalance,
  weights: { car: 0.5, driver: 0.5 },
  raceNoise: 0,
  start: { gapInSecondsPerGridSlot: 0.5 },
  overtaking: { gapThresholdInSeconds: 1, paceDeltaInSeconds: 0.5, followingGapInSeconds: 0.3 },
  pitRules: { minimumDryCompounds: 2 },
  tyres: {
    referenceLapInSeconds: 90,
    pacePointInSeconds: 0.1,
    stressWearFactor: 2,
    lapTimeWearShare: 0,
    wetTrack: fakeBalance.tyres.wetTrack,
    compounds: {
      ...fakeBalance.tyres.compounds,
      soft: {
        paceOffsetInSeconds: 0,
        wearInSecondsPerLap: 0,
        cliffLap: 100,
        dropOffInSecondsPerLap: 0,
      },
      medium: {
        paceOffsetInSeconds: 0.5,
        wearInSecondsPerLap: 0,
        cliffLap: 100,
        dropOffInSecondsPerLap: 0,
      },
      hard: {
        paceOffsetInSeconds: 1,
        wearInSecondsPerLap: 0,
        cliffLap: 100,
        dropOffInSecondsPerLap: 0,
      },
    },
  },
};

export const circuit: Circuit = {
  id: 'test-ring',
  name: 'Test Ring',
  country: 'Nowhere',
  laps: 10,
  pitLossInSeconds: 20,
  tyreStress: 3,
  rainChance: 0,
};

export const dryTrack = { circuit, wetness: 0, isRestartLap: false };

/* Cars a, b, c... on the grid in that order, each in its own team with the given pace (car and driver alike). */
export const gridOf = (count: number): Entry[] =>
  Array.from({ length: count }, (_, i) => {
    const id = String.fromCharCode(97 + i);
    return { driverId: id, teamId: `team-${id}` };
  });

export const ratingsOf = (
  grid: readonly Entry[],
  paces: readonly number[],
  reliability = 1,
): Season['ratings'] => ({
  cars: Object.fromEntries(
    grid.map(({ teamId }, i) => [teamId, { carRating: paces[i] ?? 80, reliability }]),
  ),
  race: Object.fromEntries(grid.map(({ driverId }, i) => [driverId, paces[i] ?? 80])),
  qualifying: Object.fromEntries(grid.map(({ driverId }, i) => [driverId, paces[i] ?? 80])),
  freeAgents: {},
});

export const noStops: Strategy = { startingCompound: 'soft', stops: [] };

export const oneStop = (lap: number): Strategy => ({
  startingCompound: 'medium',
  stops: [{ lap, compound: 'hard' }],
});

/* With one compound needed, a car may run the whole race on one set. */
export const oneCompound: RaceBalance = { ...balance, pitRules: { minimumDryCompounds: 1 } };

export interface SetupOptions {
  readonly paces?: readonly number[];
  readonly strategies?: Readonly<Record<string, Strategy>>;
  readonly reliability?: number;
  readonly balance?: RaceBalance;
  readonly seed?: number;
  readonly circuit?: Circuit;
}

/* A race of `paces.length` cars, every one on softs without stopping unless told otherwise. */
export const setupOf = ({
  paces = [80, 80],
  strategies = {},
  reliability = 1,
  balance: raceBalance = oneCompound,
  seed = 7,
  circuit: raced = circuit,
}: SetupOptions = {}): RaceSetup => {
  const grid = gridOf(paces.length);
  return {
    seed,
    circuit: raced,
    grid,
    strategies: Object.fromEntries(
      grid.map(({ driverId }) => [driverId, strategies[driverId] ?? noStops]),
    ),
    balance: raceBalance,
    form: { drivers: {} },
    ratings: ratingsOf(grid, paces, reliability),
  };
};

export const stepLaps = (race: RaceState, laps: number, raceBalance: RaceBalance = oneCompound) => {
  for (let lap = 0; lap < laps; lap++) race = stepLap(race, raceBalance);
  return race;
};

export const stepLapsToFlag = (race: RaceState, raceBalance: RaceBalance = oneCompound) =>
  stepLaps(race, race.circuit.laps - race.lapsCompleted, raceBalance);

export const order = (race: RaceState) => race.cars.map((car) => car.entry.driverId);

export const carOf = (race: RaceState, driverId: string): CarState => {
  const car = race.cars.find((other) => other.entry.driverId === driverId);
  if (!car) throw new Error(`No car ${driverId}`);
  return car;
};

/* A copy of a race that a lap may change, as `stepLap` makes one. */
export const workingCopyOf = (race: RaceState) => ({
  ...race,
  cars: race.cars.map((car) => ({ ...car })),
});

/* A fresh-soft lap with no noise, for a car of this pace (car and driver alike). */
export const softLap = (pace: number) => 90 + 0.1 * (99 - pace);
