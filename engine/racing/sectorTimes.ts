/**
 * Sector times: when each car passes the timing points of a lap already run. The race is worked out
 * a whole lap at a time, and this splits that lap afterwards, so it never changes a result: every
 * car's last timing point is its race time at the line.
 */
import { floatAtDraw } from '../shared';
import type { RaceBalance } from './balance';
import { firstSectorDraw, SECTOR_DRAWS_PER_CAR_LAP } from './raceState';
import type { CarState, RaceState } from './schema';

/** The timing points in each of a lap's three sectors, its end included. */
export const TIMING_POINTS_PER_SECTOR = 4;

/* The closest two cars are shown at a timing point between the lines, in seconds. */
const CLOSEST_GAP_IN_SECONDS = 0.1;

/** When sector 1 and sector 2 end, as shares of a clean lap's time from 0 to 1. */
export type SectorEnds = readonly [firstSectorEnd: number, secondSectorEnd: number];

/** One car's lap while its timing points are worked out. */
interface LapSplit {
  readonly driverId: string;
  readonly isInLap: boolean;
  /** Its times if it ran the lap at an even speed, which give the order at each timing point. */
  readonly evenPaceTimesInSeconds: readonly number[];
  /** Its times with each sector's variation and stop losses. */
  readonly timesInSeconds: number[];
}

/**
 * The race time of every car at each timing point of the lap between two states of a race, by
 * driver id: `TIMING_POINTS_PER_SECTOR` for each sector, the third sector's last one being the
 * line. Cars that broke down on the lap, or before it, have none.
 *
 * A stop's pit loss goes in the last stretch before the line on the in-lap, and the out-lap loss
 * in the first stretch of the out-lap. Off the pit lane, cars are in the same order at every timing
 * point as if they ran the lap at an even speed: two cars swap once if they swap at the line, and
 * never otherwise. Throws when `after` is not one lap on from `before`.
 */
export function lapTimingPointsOf(
  before: RaceState,
  after: RaceState,
  sectorEnds: SectorEnds,
  { lapNoiseInSeconds, tyres }: Pick<RaceBalance, 'lapNoiseInSeconds' | 'tyres'>,
): Readonly<Record<string, readonly number[]>> {
  const lap = after.lapsCompleted;
  if (lap !== before.lapsCompleted + 1) {
    throw new RangeError(`Lap ${lap} does not follow lap ${before.lapsCompleted}`);
  }
  const shares = timingPointShares(sectorEnds);
  const startTimes = new Map(before.cars.map((car) => [car.entry.driverId, car.raceTimeInSeconds]));

  const splits = after.cars
    .filter((car) => car.retiredOnLap === null)
    .map((car): LapSplit => {
      const { driverId } = car.entry;
      const start = startTimes.get(driverId);
      if (start === undefined) throw new RangeError(`${driverId} did not start lap ${lap}`);
      const lapInSeconds = car.raceTimeInSeconds - start;
      const isInLap = stoppedOn(car, lap);
      return {
        driverId,
        isInLap,
        evenPaceTimesInSeconds: shares.map((share) => start + lapInSeconds * share),
        timesInSeconds: splitTimes({
          start,
          lapInSeconds,
          sectorEnds,
          variationInSeconds: sectorVariation(after, car, lapNoiseInSeconds),
          outLapLossInSeconds: stoppedOn(car, lap - 1) ? (tyres.outLapLossInSeconds ?? 0) : 0,
          pitLossInSeconds: isInLap ? after.circuit.pitLossInSeconds : 0,
        }),
      };
    });

  keepEvenPaceOrder(splits.filter((split) => !split.isInLap));
  return Object.fromEntries(splits.map((split) => [split.driverId, split.timesInSeconds]));
}

function stoppedOn(car: CarState, lap: number): boolean {
  return car.stopsMade.some((stop) => stop.lap === lap);
}

/* How far into the lap's time each timing point is: evenly spaced within its sector. */
export function timingPointShares([firstSectorEnd, secondSectorEnd]: SectorEnds): number[] {
  const bounds = [0, firstSectorEnd, secondSectorEnd, 1];
  return bounds.slice(1).flatMap((sectorEnd, sector) => {
    const sectorStart = bounds[sector] ?? 0;
    return Array.from(
      { length: TIMING_POINTS_PER_SECTOR },
      (_, point) =>
        sectorStart + ((sectorEnd - sectorStart) * (point + 1)) / TIMING_POINTS_PER_SECTOR,
    );
  });
}

/* What each sector gains or loses on an even split, in seconds: the three add up to nothing. */
function sectorVariation(
  { seed, circuit, cars, lapsCompleted }: RaceState,
  { gridSlot }: CarState,
  lapNoiseInSeconds: number,
): number[] {
  const firstDraw =
    firstSectorDraw(cars.length, circuit.laps) +
    ((lapsCompleted - 1) * cars.length + gridSlot) * SECTOR_DRAWS_PER_CAR_LAP;
  const draws = [0, 1, 2].map((sector) => floatAtDraw(seed, firstDraw + sector));
  const mean = draws.reduce((total, draw) => total + draw, 0) / draws.length;
  return draws.map((draw) => (draw - mean) * 2 * lapNoiseInSeconds);
}

function splitTimes({
  start,
  lapInSeconds,
  sectorEnds,
  variationInSeconds,
  outLapLossInSeconds,
  pitLossInSeconds,
}: {
  readonly start: number;
  readonly lapInSeconds: number;
  readonly sectorEnds: SectorEnds;
  readonly variationInSeconds: readonly number[];
  readonly outLapLossInSeconds: number;
  readonly pitLossInSeconds: number;
}): number[] {
  const drivingInSeconds = lapInSeconds - outLapLossInSeconds - pitLossInSeconds;
  const bounds = [0, ...sectorEnds, 1];
  const times: number[] = [];
  /* The cold tyres cost their time before the first point, so every point comes that much later. */
  let sectorStartTime = start + outLapLossInSeconds;
  for (const [sector, variation] of variationInSeconds.entries()) {
    const sectorShare = (bounds[sector + 1] ?? 1) - (bounds[sector] ?? 0);
    const sectorInSeconds = drivingInSeconds * sectorShare + variation;
    for (let point = 1; point <= TIMING_POINTS_PER_SECTOR; point++) {
      times.push(sectorStartTime + (sectorInSeconds * point) / TIMING_POINTS_PER_SECTOR);
    }
    sectorStartTime += sectorInSeconds;
  }
  /* The line is the race's own time: the pit loss comes just before it. */
  times[times.length - 1] = start + lapInSeconds;
  return times;
}

/*
 * Delays cars, in place, so that no timing point before the line shows an order the even pace does
 * not have. The line itself is left alone.
 */
function keepEvenPaceOrder(splits: readonly LapSplit[]): void {
  const pointCount = TIMING_POINTS_PER_SECTOR * 3;
  for (let point = 0; point < pointCount - 1; point++) {
    const evenTime = (split: LapSplit) => split.evenPaceTimesInSeconds[point] ?? 0;
    const inOrder = [...splits].sort((a, b) => evenTime(a) - evenTime(b));
    for (const [index, split] of inOrder.entries()) {
      const ahead = inOrder[index - 1];
      if (!ahead) continue;
      const gap = Math.min(evenTime(split) - evenTime(ahead), CLOSEST_GAP_IN_SECONDS);
      split.timesInSeconds[point] = Math.max(
        split.timesInSeconds[point] ?? 0,
        (ahead.timesInSeconds[point] ?? 0) + gap,
      );
    }
  }
}
