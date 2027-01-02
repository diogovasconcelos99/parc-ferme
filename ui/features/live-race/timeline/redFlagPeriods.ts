/**
 * When a red flag has stopped the race, on the race clock. The engine keeps the race as it starts
 * again after the lap it was stopped on, with every car on the grid. On screen the cars first come in
 * one by one, on the tyres they raced on, so this also has the lap as it ended.
 */
import { withDamage, type CarState, type RaceState, type RedFlag } from '../../../../engine';

export interface RedFlagPeriod extends RedFlag {
  /** When the first car is in and the race is suspended, in seconds. */
  readonly suspendedAtInSeconds: number;
}

/** A car's stay in the pit lane while the race is suspended. */
export interface CarSuspension {
  /** The lap it ended as it came in. */
  readonly afterLap: number;
  /** The car as it came in: on the tyres it raced on, with its damage and its old plan. */
  readonly arrivedAs: CarState;
  /** When the race starts again, in seconds: the cars are on the grid from then. */
  readonly restartsAtInSeconds: number;
  /** The car's own race time as it starts again, by its place on the grid, in seconds. */
  readonly startsAgainAtInSeconds: number;
}

/**
 * How long before the restart the live race shows every car in the pit lane, in race seconds. The race
 * starts again at the moment the last car is in, so without it there would be no time to pause at then.
 */
const EVERY_CAR_IN_BEFORE_RESTART_IN_SECONDS = 0.001;

/** How long after a restart the screen still tells of it, in race seconds. */
export const RESTART_SHOWN_FOR_IN_SECONDS = 6;

/** Every red flag of a race, in order, from the race after every lap. */
export function redFlagPeriodsOf(raceStates: readonly RaceState[]): readonly RedFlagPeriod[] {
  return (raceStates.at(-1)?.redFlags ?? []).map((redFlag) => ({
    ...redFlag,
    suspendedAtInSeconds: Math.min(
      redFlag.restartsAtInSeconds,
      ...Object.values(redFlag.arrivalTimesInSeconds),
    ),
  }));
}

/** The red flag out at a time on the race clock, if any: from its call to the restart. */
export function redFlagAt(
  periods: readonly RedFlagPeriod[],
  raceTimeInSeconds: number,
): RedFlagPeriod | undefined {
  return periods.find(
    ({ calledAtInSeconds, restartsAtInSeconds }) =>
      raceTimeInSeconds >= calledAtInSeconds && raceTimeInSeconds < restartsAtInSeconds,
  );
}

/** When the live race shows every car in the pit lane, just before the restart, in seconds. */
export function everyCarInAtInSeconds({ restartsAtInSeconds }: RedFlagPeriod): number {
  return restartsAtInSeconds - EVERY_CAR_IN_BEFORE_RESTART_IN_SECONDS;
}

/** Whether the race has only just started again after a red flag. */
export function isJustRestarted(
  periods: readonly RedFlagPeriod[],
  raceTimeInSeconds: number,
): boolean {
  return periods.some(
    ({ restartsAtInSeconds }) =>
      raceTimeInSeconds >= restartsAtInSeconds &&
      raceTimeInSeconds < restartsAtInSeconds + RESTART_SHOWN_FOR_IN_SECONDS,
  );
}

/**
 * The race after every lap as the lap ended: each car at the time it crossed the line. It is the race
 * as it is but after a lap it was suspended on, where the race has the cars at their restart times.
 */
export function lapEndStatesOf(raceStates: readonly RaceState[]): readonly RaceState[] {
  const redFlags = raceStates.at(-1)?.redFlags ?? [];
  if (redFlags.length === 0) return raceStates;
  return raceStates.map((state) => {
    const redFlag = redFlags.find(({ stoppedAfterLap }) => stoppedAfterLap === state.lapsCompleted);
    if (!redFlag) return state;
    const cars = state.cars.map((car) => ({
      ...car,
      raceTimeInSeconds: redFlag.arrivalTimesInSeconds[car.entry.driverId] ?? car.raceTimeInSeconds,
    }));
    return { ...state, cars };
  });
}

/** Every time a car waited in the pit lane for a restart, from the car after each lap it completed. */
export function carSuspensionsOf(
  raceStates: readonly RaceState[],
  lapStates: readonly CarState[],
): readonly CarSuspension[] {
  return (raceStates.at(-1)?.redFlags ?? []).flatMap(
    ({ stoppedAfterLap: afterLap, arrivalTimesInSeconds, restartsAtInSeconds }) => {
      const before = lapStates[afterLap - 1];
      const after = lapStates[afterLap];
      const arrivedAtInSeconds = after && arrivalTimesInSeconds[after.entry.driverId];
      if (!before || !after || arrivedAtInSeconds === undefined) return [];
      const harm = (raceStates[afterLap]?.lastLapIncidents ?? [])
        .flatMap(({ cars }) => cars)
        .filter(({ driverId }) => driverId === after.entry.driverId);
      const arrivedAs: CarState = {
        ...after,
        raceTimeInSeconds: arrivedAtInSeconds,
        stopsMade: before.stopsMade,
        tyreAge: before.tyreAge + 1,
        plannedStops: before.plannedStops.filter(({ lap }) => lap > afterLap),
        stopForPenalty: before.stopForPenalty,
        damage: harm.reduce(
          (total, { damage }) => (damage ? withDamage(total, damage) : total),
          before.damage,
        ),
      };
      return [
        {
          afterLap,
          arrivedAs,
          restartsAtInSeconds,
          startsAgainAtInSeconds: after.raceTimeInSeconds,
        },
      ];
    },
  );
}
