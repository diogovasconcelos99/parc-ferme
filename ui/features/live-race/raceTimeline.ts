/**
 * A race laid out on its race clock, for the live race view. The engine runs a race a whole lap at
 * a time; on screen each car moves on when it passes a timing point, so the order changes through
 * the lap. This works out, from the race's state after every lap, when each car crosses the line
 * and when a car breaks down, and which cars are where at any time on the clock. The line is the
 * only timing point until `withTimingPoints` adds more round the lap.
 */
import type { CarState, Entry, RaceState, TimedPass } from '../../../engine';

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
  /**
   * When the car passes each timing point, in seconds, from the grid at index 0: lap L ends at
   * index L times the race's points per lap. A car that breaks down also has the points it passed
   * on that lap.
   */
  readonly timingTimesInSeconds: readonly number[];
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

/** One car passing another on the race clock. */
export interface TimelinePass extends TimedPass {
  /** The lap it happened on. */
  readonly lap: number;
  /** The timing points both cars had passed since the start when they got to where it happened. */
  readonly pointsBefore: number;
  /** A little way short of it, where the two cars are still in their old order. */
  readonly approachShare: number;
  readonly attackerApproachInSeconds: number;
  readonly defenderApproachInSeconds: number;
}

export interface RaceTimeline {
  /** The race's laps. */
  readonly laps: number;
  /** The circuit's pit loss, in seconds: the time a stop adds to its in-lap. */
  readonly pitLossInSeconds: number;
  /** The timing points round a lap, the line included. */
  readonly timingPointsPerLap: number;
  /** How far into the lap's time, and so round the track, each of them is: the last is 1. */
  readonly timingPointShares: readonly number[];
  /** The race from the grid to the flag: index k is the race after k laps. */
  readonly raceStates: readonly RaceState[];
  /**
   * Every pass of the race, lap by lap in the order the race settled them. None until
   * `withTimingPoints`, or in a race without battles.
   */
  readonly passes: readonly TimelinePass[];
  /** Every car, in the order the finished race keeps them: the finishers, then the retirements. */
  readonly cars: readonly CarTimeline[];
  /**
   * Every time on the clock at which what the view shows changes, in seconds, in order: a car
   * passing a timing point or another car, or breaking down. Ties are kept once.
   */
  readonly momentsInSeconds: readonly number[];
  /** When the last car takes the flag or breaks down, in seconds: the end of the race on screen. */
  readonly finishInSeconds: number;
}

/** A running car where the clock has it: on the lap it has completed last. */
interface CarOnTrack {
  readonly car: CarTimeline;
  /** The laps it has completed. */
  readonly lapsCompleted: number;
  /** Its race time at the line at the end of that lap, in seconds. */
  readonly lineTimeInSeconds: number;
  /** The timing points it has passed since the start. */
  readonly pointsPassed: number;
}

/** Where every car is at one time on the clock. */
export interface RaceMoment {
  /**
   * The running cars in race order: most timing points passed first, then the one that passed the
   * last of them first, and a car that has passed another since goes ahead of it.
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
      /* With the line as the only timing point. */
      timingTimesInSeconds: lineTimesInSeconds,
      retiredOnLap,
      retiresAtInSeconds:
        retiredOnLap === null
          ? null
          : (lineTimesInSeconds.at(-1) ?? 0) + leaderLapInSeconds(laps, retiredOnLap),
      inLaps: (lapStates.at(-1)?.stopsMade ?? []).map((stop) => stop.lap),
    };
  });

  const momentsInSeconds = momentsOf(cars);
  return {
    laps: grid.circuit.laps,
    pitLossInSeconds: grid.circuit.pitLossInSeconds,
    timingPointsPerLap: 1,
    timingPointShares: [1],
    raceStates: laps,
    cars,
    passes: [],
    momentsInSeconds,
    finishInSeconds: momentsInSeconds.at(-1) ?? 0,
  };
}

/** Every time a car passes a timing point or another car, or breaks down, in order, ties kept once. */
export function momentsOf(
  cars: readonly CarTimeline[],
  passes: readonly TimelinePass[] = [],
): readonly number[] {
  const moments = new Set<number>(passes.map((pass) => pass.attackerTimeInSeconds));
  for (const car of cars) {
    car.timingTimesInSeconds.slice(1).forEach((time) => moments.add(time));
    if (car.retiresAtInSeconds !== null) moments.add(car.retiresAtInSeconds);
  }
  return [...moments].sort((a, b) => a - b);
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
    const pointsPassed = pointsPassedAt(car.timingTimesInSeconds, raceTimeInSeconds);
    const lapsCompleted = Math.floor(pointsPassed / timeline.timingPointsPerLap);
    running.push({
      car,
      lapsCompleted,
      lineTimeInSeconds: car.lineTimesInSeconds[lapsCompleted] ?? 0,
      pointsPassed,
    });
  }
  const lastPointAt = ({ car, pointsPassed }: CarOnTrack) =>
    car.timingTimesInSeconds[pointsPassed] ?? 0;
  running.sort(
    (a, b) =>
      b.pointsPassed - a.pointsPassed ||
      lastPointAt(a) - lastPointAt(b) ||
      gridSlotOf(a.car) - gridSlotOf(b.car),
  );
  applyPasses(running, timeline.passes, raceTimeInSeconds);
  /* `cars` keeps the retirements the latest first already, as the finished race does. */
  return { running, retired };
}

/*
 * Moves each car that has passed another ahead of it, in place, in the order the race settled the
 * passes. Once the car passed is at its next timing point, the points have the order already.
 */
function applyPasses(
  running: CarOnTrack[],
  passes: readonly TimelinePass[],
  raceTimeInSeconds: number,
): void {
  for (const pass of passes) {
    if (pass.attackerTimeInSeconds > raceTimeInSeconds) continue;
    const indexOf = (driverId: string) =>
      running.findIndex(({ car }) => car.entry.driverId === driverId);
    const defenderIndex = indexOf(pass.defenderDriverId);
    const attackerIndex = indexOf(pass.attackerDriverId);
    const defender = running[defenderIndex];
    if (!defender || defender.pointsPassed > pass.pointsBefore) continue;
    if (attackerIndex > defenderIndex) {
      running.splice(defenderIndex, 0, ...running.splice(attackerIndex, 1));
    }
  }
}

/* The timing points a car has passed at a time on the clock, 0 before any. Halves the list. */
function pointsPassedAt(
  timingTimesInSeconds: readonly number[],
  raceTimeInSeconds: number,
): number {
  let low = 0;
  let high = timingTimesInSeconds.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((timingTimesInSeconds[middle] ?? Infinity) <= raceTimeInSeconds) low = middle;
    else high = middle - 1;
  }
  return Math.max(low, 0);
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
