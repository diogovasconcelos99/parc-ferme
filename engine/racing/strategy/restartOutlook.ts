/**
 * What a player has to go on while the race is suspended, as they choose tyres and stops for the
 * restart.
 */
import type { RaceBalance } from '../balance';
import { strategyProblems } from '../raceActions';
import type { RaceState, Strategy, TyreCompound } from '../schema';
import { forecastOf } from '../weather/forecast';
import { wetnessOnLap } from '../weather/weather';
import {
  restartCompounds,
  restartOptions,
  restartPlanTimeInSeconds,
  type RestartSetup,
} from './restartPlan';
import type { StrategyOption } from './strategyOptions';
import { compoundsUsed, type TyreEstimate, tyreEstimates } from './tyres';

/** A race suspended after its last lap, as a car of it sees the laps left. */
export interface RestartOutlook extends RestartSetup {
  /** The compounds the car has raced on so far: not a set fitted as the last lap ended. */
  readonly usedCompounds: readonly TyreCompound[];
  /** The compounds it can restart on, each as it does on the restart lap. */
  readonly tyres: readonly TyreEstimate[];
  /** The quickest plan on each of them, the quickest of all first. */
  readonly options: readonly StrategyOption[];
}

/**
 * The outlook for a car from the race after the lap it was suspended on, whatever the car has been
 * given for the restart. Throws for a car not in the race.
 */
export function restartOutlookOf(
  { circuit, cars, weather, lapsCompleted }: RaceState,
  driverId: string,
  balance: RaceBalance,
): RestartOutlook {
  const car = cars.find(({ entry }) => entry.driverId === driverId);
  if (!car) throw new RangeError(`${driverId} is not in this race`);
  const fromLap = lapsCompleted + 1;
  const setup = { circuit, forecast: forecastOf(weather), fromLap };
  const usedCompounds = compoundsRacedOn(car, lapsCompleted);
  const compounds = restartCompounds(setup);
  return {
    ...setup,
    usedCompounds,
    tyres: tyreEstimates(
      car.racePace,
      circuit,
      balance.tyres,
      wetnessOnLap(weather, fromLap),
      compounds,
    ),
    options: restartOptions(setup, usedCompounds, balance),
  };
}

/**
 * The compounds a car has raced on by the end of a lap: a set fitted as it ended has run no lap.
 */
export function compoundsRacedOn(
  { startingCompound, stopsMade }: Parameters<typeof compoundsUsed>[0],
  lap: number,
): readonly TyreCompound[] {
  return compoundsUsed({ startingCompound, stopsMade: stopsMade.filter((stop) => stop.lap < lap) });
}

/**
 * What is wrong with a plan for the restart, as `strategyProblems` has it: nothing for one to race.
 */
export function restartProblems(
  plan: Strategy,
  { circuit, fromLap, usedCompounds }: RestartOutlook,
  { pitRules }: Pick<RaceBalance, 'pitRules'>,
): string[] {
  return strategyProblems(plan, circuit, pitRules, { isWetStart: false, fromLap, usedCompounds });
}

/**
 * How much longer a plan takes over the laps left than the quickest of the options, in seconds.
 * Less than 0 for one that is quicker, as one with more stops than they have can be.
 */
export function restartTimeBehindFastestInSeconds(
  plan: Strategy,
  outlook: RestartOutlook,
  balance: RaceBalance,
): number {
  const [fastest] = outlook.options;
  if (!fastest) throw new RangeError(`No restart plan fits ${outlook.circuit.id}`);
  return (
    restartPlanTimeInSeconds(plan, outlook, balance) -
    restartPlanTimeInSeconds(fastest.strategy, outlook, balance)
  );
}
