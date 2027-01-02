/** The race's fastest lap as it is beaten through the race, on the race clock. */
import { lapStartInSeconds, type CarTimeline, type RaceTimeline } from './raceTimeline';
import { isSlowedLap } from './safetyCarPeriods';

export interface FastestLap {
  readonly id: string;
  readonly driverId: string;
  /** The lap it was set on. */
  readonly lap: number;
  /** The lap's time, to the thousandth shown on screen. */
  readonly lapTimeInMilliseconds: number;
  /** When the car crossed the line at the end of it. */
  readonly timeInSeconds: number;
}

/**
 * Every lap that was the race's fastest when it was set, in the order they were set: the last one
 * is the fastest of the race. The laps of cars that retired later count, and those the safety car
 * or a red flag slowed do not. A time only equalled stays with whoever set it first.
 */
export function fastestLapsOf(timeline: RaceTimeline): readonly FastestLap[] {
  const lapsInOrder = timeline.cars
    .flatMap((car) =>
      lapTimesInMilliseconds(car, car.lapStates.length - 1).map((lapTimeInMilliseconds, index) => ({
        id: `fastest-lap-${car.entry.driverId}-${index + 1}`,
        driverId: car.entry.driverId,
        lap: index + 1,
        lapTimeInMilliseconds,
        timeInSeconds: car.lineTimesInSeconds[index + 1] ?? 0,
      })),
    )
    .filter(({ lap, timeInSeconds }) => !isSlowedLap(timeline, lap, timeInSeconds))
    .sort((a, b) => a.timeInSeconds - b.timeInSeconds);

  let fastestInMilliseconds = Infinity;
  return lapsInOrder.filter(({ lapTimeInMilliseconds }) => {
    if (lapTimeInMilliseconds >= fastestInMilliseconds) return false;
    fastestInMilliseconds = lapTimeInMilliseconds;
    return true;
  });
}

/**
 * A car's time over each of its first `lapsCompleted` laps, a stop's whole pit loss included and the
 * wait for a restart left out.
 */
export function lapTimesInMilliseconds(
  car: Pick<CarTimeline, 'lineTimesInSeconds' | 'suspensions'>,
  lapsCompleted: number,
): readonly number[] {
  return car.lineTimesInSeconds
    .slice(1, lapsCompleted + 1)
    .map((end, index) => Math.round((end - (lapStartInSeconds(car, index + 1) ?? 0)) * 1000));
}
