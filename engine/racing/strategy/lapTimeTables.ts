/**
 * Each compound's lap times at a circuit, worked out once for all the planning there (see
 * strategyOptions.ts and forecastPlanner.ts).
 */
import { MAX_RATING } from '../../shared';
import type { TyreBalance } from '../balance';
import type { Circuit, TyreCompound } from '../schema';
import { circuitLapValues, lapTime } from './tyres';

/** The set a car is on, for planning the laps it has left. */
export interface TyresOn {
  readonly compound: TyreCompound;
  /** The set's age at the start of the first lap to plan. */
  readonly tyreAge: number;
}

/**
 * Works something out the first time a circuit and a balance are asked for, and gives that same
 * value back every time after. Circuits and balances are replaced, never changed in place, so it
 * cannot go stale, and an object that is no longer used takes its entries with it.
 */
export function oncePerCircuit<Balance extends object, Value extends object>(
  workOut: (circuit: Circuit, balance: Balance) => Value,
): (circuit: Circuit, balance: Balance) => Value {
  const byCircuit = new WeakMap<Circuit, WeakMap<Balance, Value>>();
  return (circuit, balance) => {
    let byBalance = byCircuit.get(circuit);
    if (!byBalance) {
      byBalance = new WeakMap();
      byCircuit.set(circuit, byBalance);
    }
    let value = byBalance.get(balance);
    if (!value) {
      value = workOut(circuit, balance);
      byBalance.set(balance, value);
    }
    return value;
  };
}

/** Each compound's lap times on a dry track, in seconds, by tyre age: 0 to the race's laps - 1. */
export type LapTimesByTyreAge = Readonly<Record<TyreCompound, readonly number[]>>;

/**
 * Each compound's lap times for every tyre age a race can reach, for a car with the top pace and no
 * noise. Every car's pace adds the same time to all of its laps, so these rank plans for any car.
 * Teams ask for them after every contact that damages a car, so they are worked out only once.
 */
export const lapTimesByTyreAge = oncePerCircuit(workOutLapTimesByTyreAge);

function workOutLapTimesByTyreAge(circuit: Circuit, tyres: TyreBalance): LapTimesByTyreAge {
  const lapValues = circuitLapValues(circuit, tyres);
  const stint = (compound: TyreCompound) =>
    Array.from({ length: circuit.laps }, (_, tyreAge) =>
      lapTime({ pace: MAX_RATING, compound, tyreAge, wetness: 0, ...lapValues, noise: 0 }, tyres),
    );
  return {
    soft: stint('soft'),
    medium: stint('medium'),
    hard: stint('hard'),
    intermediate: stint('intermediate'),
    wet: stint('wet'),
  };
}
