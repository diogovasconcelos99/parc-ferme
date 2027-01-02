import type { RaceBalance } from './balance';
import { pendingPenaltyInSeconds } from './on-track/penalties';
import { isRaceFinished } from './finish';
import {
  type CarState,
  type Entry,
  failuresAreBackOfGrid,
  type RaceResult,
  type RaceState,
} from './schema';
import { strategyCode } from './strategy/strategyCode';
import { compoundsUsed, meetsCompoundRule } from './strategy/tyres';
import { isWetRace } from './weather/weather';

/**
 * A finished race as its result. The grid is the cars by grid slot, the classified cars are the
 * running ones, those that completed most laps first and then in the order of their race times, with
 * any penalty they have not served added, less those that break the pit rules (`breaksPitRules`),
 * which are disqualified, in the order they
 * crossed the line, so the cars behind them move up. The retired ones come in the order the race
 * state keeps them: the latest to retire first, and cars that retired on the same lap in their
 * running order at the start of that lap. A car that
 * broke down is retired whatever compounds it used. `disqualified` is left out when no car is.
 * `qualifyingFailures` is recorded as given. The details hold each car's starting compound and
 * the stops it made, as a strategy code, each retired car's lap of retirement, the laps each car at
 * the flag is down, each classified car's gap to the first on as many laps, the race's fastest lap,
 * its safety cars, red flags and penalties, and whether it was a wet race. Gaps are
 * taken to the thousandth, as they are shown, before penalties are added: a car level with another
 * after them stays ahead if it crossed the line first. Throws before the flag, or when the qualifying
 * failures are not the back of the grid, in its order.
 */
export function raceResultOf(
  race: RaceState,
  qualifyingFailures: readonly Entry[],
  { pitRules, tyres }: Pick<RaceBalance, 'pitRules' | 'tyres'>,
): RaceResult {
  if (!isRaceFinished(race)) throw new RangeError('The race is not over yet');
  const grid = [...race.cars].sort((a, b) => a.gridSlot - b.gridSlot).map((car) => car.entry);
  if (!failuresAreBackOfGrid({ grid, qualifyingFailures })) {
    throw new RangeError('The qualifying failures must be the back of the grid, in grid order');
  }
  const running = race.cars.filter((car) => car.retiredOnLap === null);
  const inLineOrder = running.filter((car) => !breaksPitRules(car, pitRules));
  const firstOverTheLineInSeconds = inLineOrder[0]?.raceTimeInSeconds ?? 0;
  /* Whole thousandths behind the first car over the line, with any penalty still to be served. */
  const millisecondsBehind = ({ raceTimeInSeconds, entry }: CarState) =>
    Math.round((raceTimeInSeconds - firstOverTheLineInSeconds) * 1000) +
    Math.round(pendingPenaltyInSeconds(race.penalties, entry.driverId) * 1000);
  /* The sort is stable, so on a tie the car that crossed the line first stays ahead. */
  const classified = [...inLineOrder].sort(
    (a, b) => b.lapsCompleted - a.lapsCompleted || millisecondsBehind(a) - millisecondsBehind(b),
  );
  const disqualified = running.filter((car) => breaksPitRules(car, pitRules));
  const retired = race.cars.filter((car) => car.retiredOnLap !== null);
  const { fastestLap } = race;
  const gapOf = (car: CarState) => {
    const first = classified.find(({ lapsCompleted }) => lapsCompleted === car.lapsCompleted);
    return (millisecondsBehind(car) - millisecondsBehind(first ?? car)) / 1000;
  };
  return {
    circuitId: race.circuit.id,
    grid,
    classified: classified.map((car) => car.entry),
    retired: retired.map((car) => car.entry),
    ...(disqualified.length > 0 ? { disqualified: disqualified.map((car) => car.entry) } : {}),
    qualifyingFailures: [...qualifyingFailures],
    details: {
      strategyCodes: [...classified, ...retired, ...disqualified].map(racedStrategyCode),
      retiredOnLaps: retired.map((car) => car.retiredOnLap ?? 0),
      retirementCauses: retired.map((car) => car.retirementCause ?? 'mechanical'),
      lapsDown: [...classified, ...disqualified].map(
        ({ lapsCompleted }) => race.circuit.laps - lapsCompleted,
      ),
      gapsToLeaderInSeconds: classified.map(gapOf),
      fastestLap: fastestLap && {
        driverId: fastestLap.driverId,
        lap: fastestLap.lap,
        lapTimeInSeconds: fastestLap.lapTimeInSeconds,
      },
      safetyCars: race.safetyCars.map(({ calledOnLap, lastLap }) => ({ calledOnLap, lastLap })),
      redFlags: race.redFlags.map(({ calledOnLap, stoppedAfterLap }) => ({
        calledOnLap,
        stoppedAfterLap,
      })),
      penalties: race.penalties,
      wetRace: isWetRace(race.weather, tyres),
    },
  };
}

/**
 * Whether a car took the chequered flag against the pit rules: running at the flag on compounds that
 * do not meet the two-compound rule (see `meetsCompoundRule`), the one it is on included. A car that
 * broke down breaks no rule, since it is not classified anyway.
 */
export function breaksPitRules(
  car: Pick<CarState, 'retiredOnLap' | 'startingCompound' | 'stopsMade'>,
  pitRules: RaceBalance['pitRules'],
): boolean {
  return car.retiredOnLap === null && !meetsCompoundRule(compoundsUsed(car), pitRules);
}

/* A car's starting compound and the stops it made, as a strategy code. */
function racedStrategyCode({ entry, startingCompound, stopsMade }: CarState): string {
  if (startingCompound === null) throw new RangeError(`${entry.driverId} has no starting tyre`);
  return strategyCode({ startingCompound, stops: stopsMade });
}
