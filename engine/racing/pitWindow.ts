/**
 * Pit windows: the laps in which a car's next stop makes sense, before its tyres fall off their
 * cliff. A window only says when the live race view asks the player whether to box; it never
 * forces a stop, and a car may run past its cliff, paying the drop-off on every lap.
 */
import type { RaceBalance } from './balance';
import type { CarState, Circuit } from './schema';
import { wearMultiplier } from './tyres';
import { currentCompound } from './raceState';

/** The pit window's length in laps when the balance gives none, as in older saves. */
export const DEFAULT_PIT_WINDOW_LAPS = 5;

/*
 * Leeway for dividing the cliff by the wear multiplier: a cliff that falls exactly on a lap must
 * not slip to the lap before through rounding.
 */
const ROUNDING_LEEWAY = 1e-9;

/** The laps of a pit window, both included: a stop on any of them is made before the cliff. */
export interface PitWindow {
  readonly opensOnLap: number;
  readonly closesOnLap: number;
}

/**
 * The pit window of the set a car is on, after `lapsCompleted` laps of the race: it closes on the
 * last lap the set starts before its cliff (in worn laps, the compound's `cliffLap`), and never
 * after the last lap a stop can be made, the one before the last; it opens `pitWindowLaps` laps
 * before, that lap included, but never before lap 2 or the set's own second lap, since the call
 * before lap 1 is the pre-race plan. Null for a car that has retired or has no tyres yet, or when
 * no lap of the race is left for a window.
 */
export function pitWindowOf(
  car: Pick<CarState, 'startingCompound' | 'stopsMade' | 'tyreAge' | 'retiredOnLap'>,
  lapsCompleted: number,
  circuit: Pick<Circuit, 'laps' | 'tyreStress'>,
  balance: Pick<RaceBalance, 'tyres' | 'pitRules'>,
): PitWindow | null {
  const compound = currentCompound(car);
  if (compound === null || car.retiredOnLap !== null) return null;
  const { cliffLap } = balance.tyres.compounds[compound];
  /* The highest tyre age at the start of a lap that keeps the whole lap before the cliff. */
  const lastAgeBeforeCliff = Math.floor(
    cliffLap / wearMultiplier(circuit.tyreStress, balance.tyres) + ROUNDING_LEEWAY,
  );
  /* The laps run before the set went on: its first lap is the one after. */
  const lapsBeforeTheSet = lapsCompleted - car.tyreAge;
  const windowLaps = balance.pitRules.pitWindowLaps ?? DEFAULT_PIT_WINDOW_LAPS;

  const closesOnLap = Math.min(lapsBeforeTheSet + lastAgeBeforeCliff + 1, circuit.laps - 1);
  const opensOnLap = Math.max(closesOnLap - windowLaps + 1, 2, lapsBeforeTheSet + 2);
  return opensOnLap <= closesOnLap ? { opensOnLap, closesOnLap } : null;
}
