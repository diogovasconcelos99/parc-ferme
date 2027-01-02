/** What each team does about its car's stops during a race: for the weather, the safety car and damage. */
import { floatAtDraw } from '../../shared';
import type { RaceBalance } from '../balance';
import { wingChangeInSeconds } from '../on-track/damage';
import { pendingPenaltyInSeconds } from '../on-track/penalties';
import { isRestartLap } from '../on-track/redFlag';
import {
  gainToBoxForWeatherInSeconds,
  gainToBoxInSeconds,
  racingAgainFromLap,
  safetyCarStopCostInSeconds,
} from '../on-track/safetyCar';
import { weatherStopDrawOf } from '../raceDraws';
import type { CarDamage, CarState, PlannedStop, RaceState, SafetyCar } from '../schema';
import { stopsAfterStayingOut } from '../strategy/stayingOut';
import { replanStops, stopOnLapPlanner, withNextStopMissed } from '../strategy/strategyOptions';
import {
  compoundsUsed,
  currentCompound,
  isChangeForWeather,
  stopCostInSeconds,
} from '../strategy/tyres';
import { forecastOf, isWetAhead } from '../weather/forecast';
import {
  isStoppingOn,
  type LapOptions,
  type LapRun,
  safetyCarRollOf,
  startsNextLap,
  type WorkingCar,
  type WorkingRace,
} from './lapRun';

/**
 * Plans the stops of every car for the weather as a lap starts. A player's call for it comes first,
 * and so do the stops they chose in a race suspension.
 */
export function planForWeather(
  race: WorkingRace,
  lap: number,
  balance: RaceBalance,
  { calledDriverId, chosenStopsDriverId, safetyCarCall, finish }: LapOptions,
): void {
  if (!isWetAhead(forecastOf(race.weather), lap)) return;
  for (const car of race.cars) {
    const { driverId } = car.entry;
    if (driverId === calledDriverId || driverId === safetyCarCall?.driverId) continue;
    if (driverId === chosenStopsDriverId) continue;
    if (!startsNextLap(race, car, finish)) continue;
    car.plannedStops = stopsForWeather(race, car, balance) ?? car.plannedStops;
  }
}

/**
 * A car's stops to the flag as its team plans them on the forecast before the race's next lap. Teams
 * do so while the track is wet or rain is ahead, as their car starts a lap on new tyres: at the start
 * of the race, when the forecast comes in, and after each stop. Each misses the best lap for its next
 * one by a random lap or so (see `withNextStopMissed`). Null when the team keeps the plan it has, as on
 * the lap of a restart, which it has just planned the rest of the race for (see restartPlan.ts).
 */
export function stopsForWeather(
  race: Pick<
    RaceState,
    'circuit' | 'seed' | 'cars' | 'weather' | 'lapsCompleted' | 'safetyCar' | 'redFlags'
  >,
  car: Pick<
    CarState,
    'gridSlot' | 'startingCompound' | 'stopsMade' | 'tyreAge' | 'damage' | 'retiredOnLap'
  >,
  balance: RaceBalance,
): readonly PlannedStop[] | null {
  const { circuit, seed, safetyCar } = race;
  const lap = race.lapsCompleted + 1;
  const compound = currentCompound(car);
  if (car.retiredOnLap !== null || car.tyreAge !== 0 || compound === null) return null;
  if (isRestartLap(race, lap)) return null;
  const forecast = forecastOf(race.weather);
  if (!isWetAhead(forecast, lap)) return null;
  /* Behind the safety car every tyre laps the same, so they plan from when they expect to race. */
  const isSafetyCarOut = safetyCar !== undefined && lap <= safetyCar.lastLap;
  const fromLap = isSafetyCarOut ? racingAgainFromLap(safetyCar, lap, balance.safetyCar) : lap;
  if (fromLap > circuit.laps) return null;
  const stops = replanStops(
    { compound, tyreAge: fromLap - lap },
    fromLap,
    compoundsUsed(car),
    circuit,
    balance,
    { damage: car.damage, forecast },
  );
  const roll = floatAtDraw(seed, weatherStopDrawOf(race, car));
  return withNextStopMissed(stops, fromLap, roll, circuit, balance.aiStrategy);
}

/**
 * How each team decides whether to box on a lap with the safety car out, before that lap ends: the
 * car's stops when it does, or null to keep its plan. A car already stopping on the lap keeps it. A
 * penalty to serve is one more reason to box: the field closes up afterwards, so serving it now
 * costs next to nothing, and later or at the flag all of it.
 *
 * A stop that changes tyres for the weather would be made anyway, now or once racing starts again,
 * so the team compares the two: what the cheaper stop saves against what the wrong tyre costs after
 * the restart. It wants less of a gain for it than for any other stop.
 */
export function teamStopsOnLap(
  race: WorkingRace,
  safetyCar: Pick<SafetyCar, 'calledOnLap'>,
  lap: number,
  balance: RaceBalance,
): (car: WorkingCar, damage: CarDamage | null) => readonly PlannedStop[] | null {
  const { circuit } = race;
  const forecast = forecastOf(race.weather);
  const stopOf = stopOnLapPlanner(circuit, balance, { forecast, safetyCar });
  const isOutLapRaced = racingAgainFromLap(safetyCar, lap, balance.safetyCar) === lap + 1;
  return (car, damage) => {
    const compound = currentCompound(car);
    if (compound === null || isStoppingOn(car, lap)) return null;
    const stop = stopOf({
      tyresOn: { compound, tyreAge: car.tyreAge },
      lap,
      usedCompounds: compoundsUsed(car),
      damage,
    });
    if (!stop) return null;
    const roll = safetyCarRollOf(race, lap, car, 1);
    const gainInSeconds =
      stop.gainInSeconds + pendingPenaltyInSeconds(race.penalties, car.entry.driverId);
    const [nextStop] = stop.stops;
    if (nextStop && isChangeForWeather(compound, nextStop.compound)) {
      const costInSeconds = safetyCarStopCostInSeconds(circuit, balance, { isOutLapRaced });
      return gainInSeconds - costInSeconds > gainToBoxForWeatherInSeconds(roll, balance.safetyCar)
        ? stop.stops
        : null;
    }
    return gainInSeconds > gainToBoxInSeconds(roll, balance.safetyCar) ? stop.stops : null;
  };
}

/* What a team weighs about damage from a contact, on the lap it happened. */
interface DamagePlans {
  /** The car's stops when it boxes on the lap. */
  readonly boxing: readonly PlannedStop[];
  /** Its stops when it stays out, to put the damage right later. Null to keep its plan. */
  readonly stayingOut: readonly PlannedStop[] | null;
  /** Whether boxing is the quicker of the two on a raced lap, by the tyre model. */
  readonly isBoxingQuicker: boolean;
}

/**
 * What a team can do about damage from a contact on the lap being run. Null when there is nothing to
 * weigh: no stop helps floor damage, and a car already stopping on the lap keeps its plan.
 */
export function damagePlansOf(
  { circuit, weather }: Pick<WorkingRace, 'circuit' | 'weather'>,
  lap: number,
  car: WorkingCar,
  damage: CarDamage,
  balance: RaceBalance,
): DamagePlans | null {
  const compound = currentCompound(car);
  if (compound === null || isStoppingOn(car, lap)) return null;
  if (damage.frontWingInSecondsPerLap === 0 && damage.blownTyreInSecondsPerLap === 0) return null;
  const stop = stopOnLapPlanner(circuit, balance, { forecast: forecastOf(weather) })({
    tyresOn: { compound, tyreAge: car.tyreAge },
    lap,
    usedCompounds: compoundsUsed(car),
    damage,
  });
  if (!stop) return null;
  const costInSeconds =
    stopCostInSeconds(circuit, balance.tyres) +
    wingChangeInSeconds(damage, circuit.laps - lap, balance.damage);
  return {
    boxing: stop.stops,
    stayingOut: stop.stopsForRepair,
    isBoxingQuicker: stop.gainInSeconds > costInSeconds,
  };
}

/**
 * The stops of a car whose player has it stay out on the lap of a contact, with the damage counted. A
 * team that would have boxed waits a while before its next stop (`stopsAfterStayingOut`).
 */
export function stopsOfPlayerStayingOut(
  { circuit, weather }: Pick<WorkingRace, 'circuit' | 'weather'>,
  lap: number,
  { car, damage, plannedStops }: Pick<LapRun, 'car' | 'damage' | 'plannedStops'>,
  { stayingOut, wouldBox }: Pick<DamagePlans, 'stayingOut'> & { readonly wouldBox: boolean },
  balance: RaceBalance,
): readonly PlannedStop[] {
  if (wouldBox) {
    const forecast = forecastOf(weather);
    return stopsAfterStayingOut({ circuit, lap, car, damage, forecast }, balance);
  }
  return stayingOut ?? plannedStops;
}
