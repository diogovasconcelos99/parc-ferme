import type { RaceBalance } from '../balance';
import { isRestartLap } from '../on-track/redFlag';
import type { CarState, PlannedStop, RaceState } from '../schema';
import type { CircuitLapValues } from '../strategy/tyres';
import { wetnessOnLap } from '../weather/weather';
import { lapNoiseInSeconds } from './lapNoise';
import { isStoppingOn } from './lapRun';
import { nextLapWithoutNoiseInSeconds } from './passOdds';
import { racedPitLossInSeconds } from './pitLoss';

/** What a lap ahead depends on. A whole car will do. */
type CarToCome = Pick<
  CarState,
  | 'entry'
  | 'gridSlot'
  | 'racePace'
  | 'startingCompound'
  | 'damage'
  | 'raceTimeInSeconds'
  | 'tyreAge'
  | 'stopsMade'
  | 'plannedStops'
>;

/** A lap a car is yet to run, as far as anyone can tell before it does. */
export interface CleanAirLap {
  /** The lap without its noise or a stop, in seconds. */
  readonly lapWithoutNoiseInSeconds: number;
  /** What the stop it plans on the lap costs, or 0. */
  readonly pitLossInSeconds: number;
  /** The car once it has run the lap. */
  readonly carAfter: CarToCome;
}

/**
 * A car's lap with nobody in its way, its lap noise and any stop planned on it included. Each one
 * starts from the car after the one before, so this looks as many laps ahead as needed. The caller
 * works out the circuit's `lapValues` once for all of them.
 */
export function lapInCleanAir(
  race: Pick<RaceState, 'circuit' | 'seed' | 'cars' | 'weather' | 'penalties' | 'redFlags'>,
  car: CarToCome,
  lap: number,
  lapValues: CircuitLapValues,
  balance: RaceBalance,
): CleanAirLap {
  const stop = isStoppingOn(car, lap) ? car.plannedStops[0] : undefined;
  const lapWithoutNoiseInSeconds = nextLapWithoutNoiseInSeconds(
    car,
    lapValues,
    { wetness: wetnessOnLap(race.weather, lap), isRestartLap: isRestartLap(race, lap) },
    balance.tyres,
  );
  const pitLossInSeconds = stop ? racedPitLossInSeconds(race, lap, car, balance) : 0;
  const finishInSeconds =
    car.raceTimeInSeconds +
    lapWithoutNoiseInSeconds +
    lapNoiseInSeconds(race, lap, car, lapValues.referenceLapInSeconds) +
    pitLossInSeconds;
  return {
    lapWithoutNoiseInSeconds,
    pitLossInSeconds,
    carAfter: carAfterLap(car, stop, finishInSeconds),
  };
}

/** A car at the end of a lap, with new tyres after the stop it makes on it, if any. */
export function carAfterLap(
  car: CarToCome,
  stop: PlannedStop | undefined,
  raceTimeInSeconds: number,
): CarToCome {
  return {
    /* Named one by one: this runs many times a race, and spreading a whole car is slower. */
    entry: car.entry,
    gridSlot: car.gridSlot,
    racePace: car.racePace,
    startingCompound: car.startingCompound,
    damage: car.damage,
    raceTimeInSeconds,
    tyreAge: stop ? 0 : car.tyreAge + 1,
    stopsMade: stop ? [...car.stopsMade, stop] : car.stopsMade,
    plannedStops: stop ? car.plannedStops.slice(1) : car.plannedStops,
  };
}
