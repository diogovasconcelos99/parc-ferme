/**
 * A race laid out on its race clock, for the live race view. The engine runs a race a whole lap at
 * a time; on screen each car moves on when it crosses the line, so the order changes through the
 * lap as cars finish it. This works out, from the race's state after every lap, when each car
 * crosses the line and when a car breaks down, and which cars are where at any time on the clock.
 */
import type { CarState, Entry, RaceState } from '../../../engine';

/** One car through the race. */
export interface CarTimeline {
  readonly entry: Entry;
  /**
   * The car after each lap it completed: index k is the car once it has completed k laps, 0 is the
   * car on the grid.
   */
  readonly lapStates: readonly CarState[];
  /** When the car crosses the line at the end of each lap, in seconds: index k as `lapStates`. */
  readonly lineTimesInSeconds: readonly number[];
  /** The lap the car broke down on, or null if it finishes. */
  readonly retiredOnLap: number | null;
  /** When the car breaks down, in seconds, or null if it finishes. */
  readonly retiresAtInSeconds: number | null;
  /**
   * The car's in-laps, in order: the laps at whose end it stopped, each of which carries the stop's
   * whole pit loss. A stop planned for the lap a car broke down on was never made, so is not here.
   */
  readonly inLaps: readonly number[];
}

export interface RaceTimeline {
  /** The race's laps. */
  readonly laps: number;
  /** The circuit's pit loss, in seconds: the time a stop adds to its in-lap. */
  readonly pitLossInSeconds: number;
  /** Every car, in the order the finished race keeps them: the finishers, then the retirements. */
  readonly cars: readonly CarTimeline[];
  /**
   * Every time on the clock at which what the view shows changes, in seconds, in order: a car
   * crossing the line or breaking down. Ties are kept once.
   */
  readonly momentsInSeconds: readonly number[];
  /** When the last car takes the flag or breaks down, in seconds: the end of the race on screen. */
  readonly finishInSeconds: number;
}

/** A running car where the clock has it: on the lap it has completed last. */
export interface CarOnTrack {
  readonly car: CarTimeline;
  /** The laps it has completed. */
  readonly lapsCompleted: number;
  /** Its race time at the line at the end of that lap, in seconds. */
  readonly lineTimeInSeconds: number;
}

/** Where every car is at one time on the clock. */
export interface RaceMoment {
  /**
   * The running cars in race order: most laps completed first, then the one that crossed the line
   * at the end of that lap first.
   */
  readonly running: readonly CarOnTrack[];
  /** The cars that have broken down, the latest to break down first, as the result keeps them. */
  readonly retired: readonly CarTimeline[];
}

/**
 * A race on its clock, from its state after every lap: `laps[k]` is the race after k laps, from
 * the grid (k = 0) to the flag. A car crosses the line at the end of a lap at the race time it has
 * after that lap. A car that breaks down on lap L does so a lap after it crossed the line at the
 * end of lap L - 1, a lap being as long as the leader's lap L. Throws for an empty list.
 */
export function raceTimelineOf(laps: readonly RaceState[]): RaceTimeline {
  const [grid] = laps;
  const last = laps.at(-1);
  if (!grid || !last) throw new RangeError('A race timeline needs the race on its grid');
  const statesById = laps.map(
    (state) => new Map(state.cars.map((car) => [car.entry.driverId, car])),
  );

  const cars = last.cars.map((finalCar): CarTimeline => {
    const { driverId } = finalCar.entry;
    const { retiredOnLap } = finalCar;
    const lapsRun = retiredOnLap === null ? laps.length - 1 : retiredOnLap - 1;
    const lapStates = statesById.slice(0, lapsRun + 1).map((states) => {
      const car = states.get(driverId);
      if (!car) throw new RangeError(`${driverId} is missing from a lap`);
      return car;
    });
    const lineTimesInSeconds = lapStates.map((car) => car.raceTimeInSeconds);
    return {
      entry: finalCar.entry,
      lapStates,
      lineTimesInSeconds,
      retiredOnLap,
      retiresAtInSeconds:
        retiredOnLap === null
          ? null
          : (lineTimesInSeconds.at(-1) ?? 0) + leaderLapInSeconds(laps, retiredOnLap),
      inLaps: (lapStates.at(-1)?.stopsMade ?? []).map((stop) => stop.lap),
    };
  });

  const moments = new Set<number>();
  for (const car of cars) {
    car.lineTimesInSeconds.slice(1).forEach((time) => moments.add(time));
    if (car.retiresAtInSeconds !== null) moments.add(car.retiresAtInSeconds);
  }
  const momentsInSeconds = [...moments].sort((a, b) => a - b);
  return {
    laps: grid.circuit.laps,
    pitLossInSeconds: grid.circuit.pitLossInSeconds,
    cars,
    momentsInSeconds,
    finishInSeconds: momentsInSeconds.at(-1) ?? 0,
  };
}

/**
 * The car directly ahead of another at the line at the end of a lap both have completed (0 for the
 * grid), and so the one it chases on the next lap: undefined for the leader there.
 */
export function carAheadAtLine(
  { cars }: Pick<RaceTimeline, 'cars'>,
  car: CarTimeline,
  lapsCompleted: number,
): CarTimeline | undefined {
  const ownTimeInSeconds = car.lineTimesInSeconds[lapsCompleted] ?? 0;
  let closest: CarTimeline | undefined;
  let closestTimeInSeconds = -Infinity;
  for (const other of cars) {
    const timeInSeconds = other.lineTimesInSeconds[lapsCompleted];
    if (timeInSeconds === undefined || timeInSeconds >= ownTimeInSeconds) continue;
    if (timeInSeconds > closestTimeInSeconds) {
      closest = other;
      closestTimeInSeconds = timeInSeconds;
    }
  }
  return closest;
}

/**
 * Where every car is at `raceTimeInSeconds` on the clock. Every car is on the grid until it
 * crosses the line at the end of lap 1, whatever its race time there.
 */
export function raceAt(timeline: RaceTimeline, raceTimeInSeconds: number): RaceMoment {
  const running: CarOnTrack[] = [];
  const retired: CarTimeline[] = [];
  for (const car of timeline.cars) {
    if (car.retiresAtInSeconds !== null && car.retiresAtInSeconds <= raceTimeInSeconds) {
      retired.push(car);
      continue;
    }
    const lapsCompleted = lapsCompletedAt(car.lineTimesInSeconds, raceTimeInSeconds);
    running.push({
      car,
      lapsCompleted,
      lineTimeInSeconds: car.lineTimesInSeconds[lapsCompleted] ?? 0,
    });
  }
  running.sort(
    (a, b) =>
      b.lapsCompleted - a.lapsCompleted ||
      a.lineTimeInSeconds - b.lineTimeInSeconds ||
      gridSlotOf(a.car) - gridSlotOf(b.car),
  );
  /* `cars` keeps the retirements the latest first already, as the finished race does. */
  return { running, retired };
}

/* The laps a car has completed at a time on the clock: the last line it has crossed, 0 before any. */
function lapsCompletedAt(lineTimesInSeconds: readonly number[], raceTimeInSeconds: number): number {
  let lapsCompleted = 0;
  for (let lap = 1; lap < lineTimesInSeconds.length; lap++) {
    if ((lineTimesInSeconds[lap] ?? Infinity) > raceTimeInSeconds) break;
    lapsCompleted = lap;
  }
  return lapsCompleted;
}

/*
 * How long the leader took over a lap, in seconds: the first running car after it, against its
 * time a lap before. Nothing when every car broke down on that lap.
 */
function leaderLapInSeconds(laps: readonly RaceState[], lap: number): number {
  const leader = laps[lap]?.cars.find((car) => car.retiredOnLap === null);
  const before =
    leader && laps[lap - 1]?.cars.find((car) => car.entry.driverId === leader.entry.driverId);
  return leader && before ? leader.raceTimeInSeconds - before.raceTimeInSeconds : 0;
}

function gridSlotOf(car: CarTimeline): number {
  return car.lapStates[0]?.gridSlot ?? 0;
}
