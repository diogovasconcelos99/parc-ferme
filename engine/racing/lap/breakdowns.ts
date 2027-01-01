/** Mechanical failures: how likely a car is to have one on a lap, and the lap it does. */
import { floatAtDraw, wholeRoot } from '../../shared';
import type { RaceBalance } from '../balance';
import { DRAWS_PER_CAR_LAP, PACE_NOISE_DRAWS } from '../raceDraws';
import { firstRaceDraw } from '../weekendDraws';
import { safetyCarRollOf, type WorkingCar, type WorkingRace } from './lapRun';

/**
 * A car's chance of breaking down on each lap, from its chance over the whole race: one minus its
 * reliability, scaled down for a driver who has had more failures than their teammate and up for
 * one who has had fewer, so the two together fail about as often as before.
 */
export function failureChancePerLapOf(
  reliability: number,
  laps: number,
  failureLead: number,
  { chanceChangePerFailure }: RaceBalance['failureBalancing'],
): number {
  const scale = Math.min(2, Math.max(0, 1 - chanceChangePerFailure * failureLead));
  /* A level driver keeps the reliability as it is, free of rounding. */
  const reliabilityInRace = scale === 1 ? reliability : Math.max(0, 1 - (1 - reliability) * scale);
  return 1 - wholeRoot(reliabilityInRace, laps);
}

/** Whether a car breaks down on a lap, which retires it. */
export function breaksDown(
  race: WorkingRace,
  car: WorkingCar,
  lap: number,
  referenceLapInSeconds: number,
): boolean {
  const carCount = race.cars.length;
  const draw =
    firstRaceDraw(carCount) +
    carCount * (PACE_NOISE_DRAWS + (lap - 1) * DRAWS_PER_CAR_LAP) +
    car.gridSlot * DRAWS_PER_CAR_LAP;
  if (floatAtDraw(race.seed, draw) >= car.failureChancePerLap) return false;
  car.retiredOnLap = lap;
  car.retirementCause = 'mechanical';
  car.failedAtInSeconds =
    car.raceTimeInSeconds + safetyCarRollOf(race, lap, car, 0) * referenceLapInSeconds;
  /* Cleared rather than deleted: deleting a property slows the object down for good. */
  car.lastLapSpotTimesInSeconds = undefined;
  car.fightBack = undefined;
  return true;
}
