import type { RaceBalance } from './balance';
import { pendingPenaltyInSeconds } from './on-track/penalties';
import { isRaceFinished } from './raceState';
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
 * running ones in the order of their race times, with any penalty they have not served added, less
 * those that break the pit rules (`breaksPitRules`), which are disqualified, in the order they
 * crossed the line, so the cars behind them move up. The retired ones come in the order the race
 * state keeps them: the latest to retire first, and cars that retired on the same lap in their
 * running order at the start of that lap. A car that
 * broke down is retired whatever compounds it used. `disqualified` is left out when no car is.
 * `qualifyingFailures` is recorded as given. The details hold each car's starting compound and
 * the stops it made, as a strategy code, each retired car's lap of retirement, each classified car's
 * gap to the winner (the difference of those times, rounded to the thousandth), the race's fastest
 * lap, its penalties and whether it was a wet race. Throws before the flag, or when the qualifying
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
  const timeWithPenaltiesOf = ({ raceTimeInSeconds, entry }: CarState) =>
    raceTimeInSeconds + pendingPenaltyInSeconds(race.penalties, entry.driverId);
  /* The sort is stable, so on a tie the car that crossed the line first stays ahead. */
  const classified = running
    .filter((car) => !breaksPitRules(car, pitRules))
    .sort((a, b) => timeWithPenaltiesOf(a) - timeWithPenaltiesOf(b));
  const disqualified = running.filter((car) => breaksPitRules(car, pitRules));
  const retired = race.cars.filter((car) => car.retiredOnLap !== null);
  const { fastestLap } = race;
  const [winner] = classified;
  const winnerTimeInSeconds = winner ? timeWithPenaltiesOf(winner) : 0;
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
      gapsToLeaderInSeconds: classified.map(
        (car) => Math.round((timeWithPenaltiesOf(car) - winnerTimeInSeconds) * 1000) / 1000,
      ),
      fastestLap: fastestLap && {
        driverId: fastestLap.driverId,
        lap: fastestLap.lap,
        lapTimeInSeconds: fastestLap.lapTimeInSeconds,
      },
      safetyCars: race.safetyCars.map(({ calledOnLap, lastLap }) => ({ calledOnLap, lastLap })),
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
