/**
 * What a team plans after its driver stays out on a lap it would have boxed on: when it next stops,
 * so that it does not simply box a lap later.
 */
import type { RaceBalance } from './balance';
import { wingChangeInSeconds } from './damage';
import { isWetAhead, type Forecast } from './forecast';
import type { CarDamage, CarState, Circuit, PlannedStop } from './schema';
import { replanStops } from './strategyOptions';
import { compoundsUsed, currentCompound, lastLapBeforeCliff } from './tyres';

/**
 * How many laps the team waits, after the player stays out on tyres already past their cliff or with
 * a damaged front wing, before it plans the next stop: one lap after another would ask the player
 * again on every lap.
 */
export const LAPS_TO_WAIT_AFTER_STAYING_OUT = 5;

export interface StayingOutInput {
  readonly circuit: Circuit;
  /** The lap the car stays out on. */
  readonly lap: number;
  /** The car as it started that lap. */
  readonly car: CarState;
  /** Its damage, any done on the lap included. */
  readonly damage: CarDamage | null;
  /** What the team knows of the weather. */
  readonly forecast: Forecast;
}

/**
 * The stops the team plans for the laps after one the car stays out on. It plans none before the
 * tyres' cliff (`lastLapBeforeCliff`), or, on tyres already past it, before
 * `LAPS_TO_WAIT_AFTER_STAYING_OUT` laps have gone by. Damage a stop puts right brings that forward:
 * to the same few laps for a front wing worth changing, and to the next lap for a blown tyre. With
 * a wet track or rain ahead it waits only those few laps too, as the cliff says nothing about when
 * the weather needs other tyres. The pit rules still come first.
 */
export function stopsAfterStayingOut(
  { circuit, lap, car, damage, forecast }: StayingOutInput,
  balance: RaceBalance,
): readonly PlannedStop[] {
  const compound = currentCompound(car);
  const nextLap = lap + 1;
  if (compound === null || nextLap > circuit.laps) return [];
  return replanStops(
    { compound, tyreAge: car.tyreAge + 1 },
    nextLap,
    compoundsUsed(car),
    circuit,
    balance,
    { earliestStopLap: earliestStopLapOf(), damage, forecast },
  );

  function earliestStopLapOf(): number {
    if (damage && damage.blownTyreInSecondsPerLap > 0) return nextLap;
    const afterTheWait = lap + LAPS_TO_WAIT_AFTER_STAYING_OUT;
    const isWingWorthChanging =
      wingChangeInSeconds(damage, circuit.laps - afterTheWait, balance.damage) > 0;
    if (isWetAhead(forecast, nextLap)) return afterTheWait;
    const cliffLap = lastLapBeforeCliff(car, lap - 1, circuit, balance.tyres);
    const onTheseTyres = cliffLap !== null && cliffLap >= nextLap ? cliffLap : afterTheWait;
    return isWingWorthChanging ? Math.min(onTheseTyres, afterTheWait) : onTheseTyres;
  }
}
