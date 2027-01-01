import { floatAtDraw } from '../../shared';
import { DRAWS_PER_CAR_LAP, PACE_NOISE_DRAWS } from '../raceDraws';
import { lapNoiseDeviationInSeconds } from '../raceNoise';
import type { CarState, RaceState } from '../schema';
import { firstRaceDraw } from '../weekendDraws';

/* Two uniform draws minus 1 spread with a standard deviation of 1 / sqrt(6): this makes it 1. */
const TRIANGULAR_SCALE = Math.sqrt(6);

/** A car's lap noise on a lap, in seconds: fixed by the seed, its grid slot and the lap alone. */
export function lapNoiseInSeconds(
  { seed, cars }: Pick<RaceState, 'seed' | 'cars'>,
  lap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
  referenceLapInSeconds: number,
): number {
  const carCount = cars.length;
  const draw =
    firstRaceDraw(carCount) +
    carCount * (PACE_NOISE_DRAWS + (lap - 1) * DRAWS_PER_CAR_LAP) +
    gridSlot * DRAWS_PER_CAR_LAP;
  const triangular = floatAtDraw(seed, draw + 1) + floatAtDraw(seed, draw + 2) - 1;
  return triangular * TRIANGULAR_SCALE * lapNoiseDeviationInSeconds(referenceLapInSeconds);
}
