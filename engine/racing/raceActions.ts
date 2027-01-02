import type { RaceBalance } from './balance';
import type { CarState, Circuit, RaceAction, RaceState, Strategy, TyreCompound } from './schema';
import { meetsCompoundRule } from './strategy/tyres';

/**
 * What is wrong with a strategy for a circuit, as sentences: nothing for a strategy that may be
 * raced. Stops must come in lap order, one per lap, before the last lap, and the starting compound
 * and the stops' compounds together must meet the two-compound rule (see `meetsCompoundRule`). On a
 * wet start they need not: the team plans the stops again on lap 1, and counts the rule then.
 *
 * A plan for the laps left after a restart starts on `fromLap`, and the compounds already raced on,
 * `usedCompounds`, count too.
 */
export function strategyProblems(
  { startingCompound, stops }: Strategy,
  { laps }: Pick<Circuit, 'laps'>,
  pitRules: RaceBalance['pitRules'],
  {
    isWetStart,
    fromLap = 1,
    usedCompounds = [],
  }: {
    readonly isWetStart: boolean;
    readonly fromLap?: number;
    readonly usedCompounds?: readonly TyreCompound[];
  },
): string[] {
  const problems: string[] = [];
  const lapsToStopOn =
    fromLap < laps ? `between lap ${fromLap} and lap ${laps - 1}` : 'possible with one lap left';
  let previousLap = fromLap - 1;
  for (const { lap } of stops) {
    if (Number.isNaN(lap)) {
      problems.push(`A stop has no lap: choose one ${lapsToStopOn}`);
    } else if (!Number.isInteger(lap) || lap < fromLap || lap >= laps) {
      problems.push(`A stop on lap ${lap} is not ${lapsToStopOn}`);
    } else if (lap <= previousLap) {
      problems.push(`The stop on lap ${lap} does not come after the stop before it`);
    }
    previousLap = lap;
  }
  const compounds = [...usedCompounds, startingCompound, ...stops.map((stop) => stop.compound)];
  if (!isWetStart && !meetsCompoundRule(compounds, pitRules)) {
    problems.push(
      `It uses ${new Set(compounds).size} dry compound(s), fewer than the ${pitRules.minimumDryCompounds} the pit rules require`,
    );
  }
  /* Two stops can be wrong in the same way, and saying it once is enough. */
  return [...new Set(problems)];
}

/** A strategy as the race actions that apply it: its starting tyre, then a pit for each stop. */
export function strategyActions(driverId: string, strategy: Strategy): RaceAction[] {
  return [
    { type: 'chooseStartingTyre', driverId, compound: strategy.startingCompound },
    ...strategy.stops.map(({ lap, compound }): RaceAction => ({
      type: 'pit',
      driverId,
      lap,
      compound,
    })),
  ];
}

/**
 * The race after one action. `chooseStartingTyre` sets a car's starting compound, before the first
 * lap only. `pit` plans a stop for a running car, on a lap still to come and before the last, with
 * at most one stop a lap. Throws for an action the race does not allow. The pit rules are checked
 * on whole strategies, by `createRace`, since a single action is only part of one.
 */
export function applyRaceAction(race: RaceState, action: RaceAction): RaceState {
  const cars = [...race.cars];
  applyRaceActionTo(cars, race, action);
  return { ...race, cars };
}

/**
 * Applies an action to a race's cars, changing the list in place: the car it acts on is replaced by
 * a changed copy, and the other cars stay as they are. Throws as `applyRaceAction` does.
 */
export function applyRaceActionTo(
  cars: CarState[],
  race: Pick<RaceState, 'circuit' | 'lapsCompleted'>,
  action: RaceAction,
): void {
  const index = cars.findIndex((car) => car.entry.driverId === action.driverId);
  const car = cars[index];
  if (!car) throw new RangeError(`${action.driverId} is not in this race`);

  let changed: CarState;
  switch (action.type) {
    case 'chooseStartingTyre':
      if (race.lapsCompleted > 0)
        throw new RangeError('The starting tyre is chosen before the start');
      changed = { ...car, startingCompound: action.compound };
      break;
    case 'pit':
      if (car.retiredOnLap !== null) throw new RangeError(`${action.driverId} has retired`);
      if (action.lap <= race.lapsCompleted || action.lap >= race.circuit.laps) {
        throw new RangeError(
          `A stop on lap ${action.lap} is not on a lap still to run before the last`,
        );
      }
      if (car.plannedStops.some((stop) => stop.lap === action.lap)) {
        throw new RangeError(`${action.driverId} already has a stop on lap ${action.lap}`);
      }
      changed = {
        ...car,
        plannedStops: [...car.plannedStops, { lap: action.lap, compound: action.compound }].sort(
          (a, b) => a.lap - b.lap,
        ),
      };
      break;
  }
  cars[index] = changed;
}
