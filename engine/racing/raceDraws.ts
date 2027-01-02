/**
 * How a race shares out the draws it takes from its seed, after those of the rest of the weekend
 * (see weekendDraws.ts). New rolls go on the end, so that they never move another one.
 *
 * From `firstRaceDraw` on come first each car's pace noise for the race, in grid order, then, lap
 * by lap, each car's failure roll and lap noise. After those of every lap come each car's pass
 * rolls, one a lap, so races without a pass chance never use them. The sector times' draws follow,
 * then each car's rolls at the overtaking spots, and then, one a lap, how close each car follows
 * when it is held up. Next come each car's rolls for contact at the overtaking spots, and after
 * them each car's rolls for its own errors, lap by lap, so a race without crashes or errors draws
 * everything else just the same. The safety car's rolls follow, lap by lap: the lap's own, then
 * each car's. Then come each car's rolls for the damage its moves do, to itself and to the car it
 * was passing, and after them the ones for who is to blame for contact in them. The weather's rolls
 * come next, as many whatever it does. After them is how far each car's stops for the weather miss
 * their best lap. Next is what blue flags cost each pair of cars that could meet, lap by lap. The red
 * flag's rolls are last, lap by lap: the lap's own, then each car's for its plan for the restart.
 */
import { MOST_SPOTS_PER_CIRCUIT } from './on-track/overtakingSpots';
import type { CarState, RaceState } from './schema';
import { firstRaceDraw, STRATEGY_DRAWS_PER_CAR } from './weekendDraws';

export const PACE_NOISE_DRAWS = 12;
export const DRAWS_PER_CAR_LAP = 3;
export const PASS_DRAWS_PER_CAR_LAP = 1;
export const CONTACT_DRAWS_PER_SPOT = 5;
export const ERROR_DRAWS_PER_CAR_LAP = 3;
/** Whether it comes out, then two for how long it stays. */
export const SAFETY_CAR_DRAWS_PER_LAP = 3;
/** Where a car that breaks down on the lap stops, and how much its team must gain to box. */
export const SAFETY_CAR_DRAWS_PER_CAR_LAP = 2;
/** Whether a crash stops the race. */
export const RED_FLAG_DRAWS_PER_LAP = 1;
/** The car's plan for the restart after the lap, then one to move each of its stops. */
export const RESTART_DRAWS_PER_CAR_LAP = STRATEGY_DRAWS_PER_CAR;
/** The kind of damage and how bad it is, for each of the two cars. */
export const DAMAGE_DRAWS_PER_SPOT = 4;
/** Whose fault it was. */
export const BLAME_DRAWS_PER_SPOT = 1;
/** A race has two showers at the most, and takes the rolls of both whatever the weather. */
export const MOST_SHOWERS = 2;
/** The race's rain chance, whether it rains, and whether a second shower comes. */
export const WEATHER_DRAWS_PER_RACE = 3;
/** Its length, its start, and two for its strength. */
export const WEATHER_DRAWS_PER_SHOWER = 4;
/** The rolls a race takes for its weather: always as many, so rolls after them never move. */
export const WEATHER_DRAWS = WEATHER_DRAWS_PER_RACE + MOST_SHOWERS * WEATHER_DRAWS_PER_SHOWER;
/** The draws each car's sector times take on each lap, after every other draw of the race. */
export const SECTOR_DRAWS_PER_CAR_LAP = 3;

/** Where the draws for sector times start: after every draw the race itself takes. */
export function firstSectorDraw(carCount: number, laps: number): number {
  return (
    firstRaceDraw(carCount) +
    carCount * (PACE_NOISE_DRAWS + laps * (DRAWS_PER_CAR_LAP + PASS_DRAWS_PER_CAR_LAP))
  );
}

/** Where the rolls at overtaking spots start: after the sector times' draws. */
export function firstBattleDraw(carCount: number, laps: number): number {
  return firstSectorDraw(carCount, laps) + carCount * laps * SECTOR_DRAWS_PER_CAR_LAP;
}

/** Where the rolls for how close held-up cars follow start: after the rolls at spots. */
export function firstGapDraw(carCount: number, laps: number): number {
  return firstBattleDraw(carCount, laps) + carCount * laps * MOST_SPOTS_PER_CIRCUIT;
}

/** Where the rolls for drivers' errors start: after the rolls for contact. */
export function firstErrorDraw(carCount: number, laps: number): number {
  return (
    firstGapDraw(carCount, laps) +
    carCount * laps * (1 + MOST_SPOTS_PER_CIRCUIT * CONTACT_DRAWS_PER_SPOT)
  );
}

/** Where the safety car's rolls for a lap start: after the rolls for drivers' errors. */
export function firstSafetyCarDrawOfLap(carCount: number, laps: number, lap: number): number {
  return (
    firstErrorDraw(carCount, laps) +
    carCount * laps * ERROR_DRAWS_PER_CAR_LAP +
    (lap - 1) * (SAFETY_CAR_DRAWS_PER_LAP + carCount * SAFETY_CAR_DRAWS_PER_CAR_LAP)
  );
}

/** Where a car's rolls for damage at a spot start: after the safety car's rolls for every lap. */
export function firstDamageDrawOf(
  { circuit, cars }: Pick<RaceState, 'circuit' | 'cars'>,
  lap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
  spotIndex: number,
): number {
  const spotsBefore = ((lap - 1) * cars.length + gridSlot) * MOST_SPOTS_PER_CIRCUIT + spotIndex;
  return (
    firstSafetyCarDrawOfLap(cars.length, circuit.laps, circuit.laps + 1) +
    spotsBefore * DAMAGE_DRAWS_PER_SPOT
  );
}

/** Where a car's roll for the blame at a spot is: after the rolls for damage on every lap. */
export function blameDrawOf(
  race: Pick<RaceState, 'circuit' | 'cars'>,
  lap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
  spotIndex: number,
): number {
  const { circuit, cars } = race;
  const spotsBefore = ((lap - 1) * cars.length + gridSlot) * MOST_SPOTS_PER_CIRCUIT + spotIndex;
  return (
    firstDamageDrawOf(race, circuit.laps + 1, { gridSlot: 0 }, 0) +
    spotsBefore * BLAME_DRAWS_PER_SPOT
  );
}

/** Where the rolls for the weather start: after every roll for the blame. */
export function firstWeatherDraw(carCount: number, laps: number): number {
  return (
    firstSafetyCarDrawOfLap(carCount, laps, laps + 1) +
    laps * carCount * MOST_SPOTS_PER_CIRCUIT * (DAMAGE_DRAWS_PER_SPOT + BLAME_DRAWS_PER_SPOT)
  );
}

/**
 * Where a car's roll for how far its next stop misses its best lap for the weather is: one for each
 * stop it can make, after the rolls for the weather.
 */
export function weatherStopDrawOf(
  { circuit, cars }: Pick<RaceState, 'circuit' | 'cars'>,
  { gridSlot, stopsMade }: Pick<CarState, 'gridSlot' | 'stopsMade'>,
): number {
  return (
    firstWeatherDraw(cars.length, circuit.laps) +
    WEATHER_DRAWS +
    gridSlot * circuit.laps +
    stopsMade.length
  );
}

/**
 * Where the roll for what a blue flag costs one of its two cars is: two for each pair of cars on each
 * of the lapped car's laps, after the rolls for stops for the weather.
 */
export function blueFlagDrawOf(
  { circuit, cars }: Pick<RaceState, 'circuit' | 'cars'>,
  lap: number,
  { lapped, lapping }: Readonly<Record<'lapped' | 'lapping', Pick<CarState, 'gridSlot'>>>,
  role: 'lapped' | 'lapping',
): number {
  const carCount = cars.length;
  const pairsBefore = ((lap - 1) * carCount + lapped.gridSlot) * carCount + lapping.gridSlot;
  return (
    firstWeatherDraw(carCount, circuit.laps) +
    WEATHER_DRAWS +
    carCount * circuit.laps +
    2 * pairsBefore +
    (role === 'lapped' ? 0 : 1)
  );
}

/** Where the red flag's rolls for a lap start: after the rolls for blue flags on every lap. */
export function firstRedFlagDrawOfLap(carCount: number, laps: number, lap: number): number {
  return (
    firstWeatherDraw(carCount, laps) +
    WEATHER_DRAWS +
    carCount * laps +
    2 * laps * carCount * carCount +
    (lap - 1) * (RED_FLAG_DRAWS_PER_LAP + carCount * RESTART_DRAWS_PER_CAR_LAP)
  );
}

/** Where a car's rolls for its plan for the restart after a lap start: after the lap's own. */
export function firstRestartDrawOf(
  { circuit, cars }: Pick<RaceState, 'circuit' | 'cars'>,
  stoppedAfterLap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
): number {
  return (
    firstRedFlagDrawOfLap(cars.length, circuit.laps, stoppedAfterLap) +
    RED_FLAG_DRAWS_PER_LAP +
    gridSlot * RESTART_DRAWS_PER_CAR_LAP
  );
}
