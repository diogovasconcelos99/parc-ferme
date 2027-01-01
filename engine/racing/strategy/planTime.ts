/**
 * How long a plan takes over the laps a car has left, by the tyre model: for weighing the player's
 * own choices, which need not be the quickest plan for anything.
 */
import { MAX_RATING } from '../../shared';
import type { RaceBalance } from '../balance';
import {
  damageAfterStop,
  damageLossInSecondsPerLap,
  wingChangeInSeconds,
} from '../on-track/damage';
import type { TyresOn } from './lapTimeTables';
import { racingAgainFromLap, safetyCarStopCostInSeconds } from '../on-track/safetyCar';
import type { CarDamage, Circuit, PlannedStop } from '../schema';
import type { StopOutlook } from './strategyOptions';
import { circuitLapValues, lapTime, stopCostInSeconds } from './tyres';
import { wetnessOnLap } from '../weather/weather';

export interface PlanTimeInput {
  /** The set the car is on, at its age at the start of `fromLap`. */
  readonly tyresOn: TyresOn;
  readonly fromLap: number;
  /** Its stops from that lap on, in lap order. */
  readonly stops: readonly PlannedStop[];
  readonly damage: CarDamage | null;
}

/**
 * The time a plan's laps and stops take from `fromLap` to the flag in the weather of the `outlook`,
 * in seconds, for a car with the top pace and no noise. Damage slows it until a stop puts it right.
 * With the safety car out, laps before teams expect to race again take no time, as every car laps at
 * the same pace behind it, and stops on them cost less. Two plans from the same lap can be compared.
 */
export function planTimeInSeconds(
  { tyresOn, fromLap, stops, damage }: PlanTimeInput,
  { forecast, safetyCar }: StopOutlook,
  circuit: Circuit,
  balance: RaceBalance,
): number {
  const lapValues = circuitLapValues(circuit, balance.tyres);
  const racesFromLap = safetyCar
    ? racingAgainFromLap(safetyCar, fromLap, balance.safetyCar)
    : fromLap;
  let { compound, tyreAge } = tyresOn;
  let damageNow = damage;
  let timeInSeconds = 0;
  for (let lap = fromLap; lap <= circuit.laps; lap++) {
    if (lap >= racesFromLap) {
      const wetness = wetnessOnLap(forecast, lap);
      timeInSeconds +=
        lapTime(
          { pace: MAX_RATING, compound, tyreAge, wetness, ...lapValues, noise: 0 },
          balance.tyres,
        ) + damageLossInSecondsPerLap(damageNow);
    }
    tyreAge++;
    const stop = stops.find((planned) => planned.lap === lap);
    if (!stop) continue;
    timeInSeconds +=
      (lap < racesFromLap
        ? safetyCarStopCostInSeconds(circuit, balance, { isOutLapRaced: lap + 1 === racesFromLap })
        : stopCostInSeconds(circuit, balance.tyres)) +
      wingChangeInSeconds(damageNow, circuit.laps - lap, balance.damage);
    damageNow = damageAfterStop(damageNow, circuit.laps - lap, balance.damage);
    ({ compound } = stop);
    tyreAge = 0;
  }
  return timeInSeconds;
}
