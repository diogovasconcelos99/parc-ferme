/**
 * Sector times: when each car passes the timing points of a lap already run, and when each pass of
 * it happened. The race is worked out a whole lap at a time, and this splits that lap afterwards,
 * so it never changes a result: every car's last timing point is its race time at the line.
 */
import { floatAtDraw } from '../shared';
import type { RaceBalance } from './balance';
import { overtakingSpotsOf } from './on-track/overtakingSpots';
import { lapNoiseDeviationInSeconds } from './raceNoise';
import { firstSectorDraw, SECTOR_DRAWS_PER_CAR_LAP } from './raceDraws';
import { isRestartLap } from './on-track/redFlag';
import { lastLapPitLossInSeconds } from './on-track/safetyCar';
import type { CarDamage, CarState, Incident, OvertakingMove, RaceState } from './schema';
import { pitStopsOf } from './strategy/stints';
import { circuitLapValues } from './strategy/tyres';

/** The timing points in each of a lap's three sectors, its end included. */
export const TIMING_POINTS_PER_SECTOR = 2;

/* The closest two cars are shown at a timing point between the lines, in seconds. */
const CLOSEST_GAP_IN_SECONDS = 0.1;

/** When sector 1 and sector 2 end, as shares of a clean lap's time from 0 to 1. */
export type SectorEnds = readonly [firstSectorEnd: number, secondSectorEnd: number];

/** A pass of a lap already run, with the time each of the two cars was where it happened. */
export interface TimedPass {
  /** How far into the lap it happened, from 0 to 1: a spot, or 1 for the line. */
  readonly share: number;
  readonly attackerDriverId: string;
  readonly defenderDriverId: string;
  readonly attackerTimeInSeconds: number;
  readonly defenderTimeInSeconds: number;
}

/** A contact or driver error of a lap already run, with when it happened. */
export interface TimedIncident {
  readonly kind: Incident['kind'];
  readonly timeInSeconds: number;
  /** Where it happened, as a share of the lap. */
  readonly share: number;
  /** The cars it retired, delayed or damaged: an unharmed car carries on as it was. */
  readonly harmedCars: readonly {
    readonly driverId: string;
    readonly retired: boolean;
    /** The time a car that carries on lost to it, in seconds: 0 for one that retired. */
    readonly lostTimeInSeconds: number;
    /** The damage it did to a car that carries on, if any. */
    readonly damage?: CarDamage | undefined;
  }[];
}

/** Time a car lost at one place on a lap already run, and carried on: it stands there meanwhile. */
export interface TimeLoss {
  readonly driverId: string;
  /** How far into the lap it happened, from 0 to 1. */
  readonly share: number;
  readonly fromInSeconds: number;
  readonly toInSeconds: number;
}

/* A time the race itself has for a car, part way round a lap: the start, a spot or the line. */
interface Knot {
  readonly share: number;
  /** When the car moves on from there. */
  readonly seconds: number;
  /** When the car gets there: earlier than it moves on where it loses time. */
  readonly reachedInSeconds: number;
}

/** One car's lap while its timing points are worked out. */
interface LapSplit {
  readonly driverId: string;
  readonly isInLap: boolean;
  /** Its times if it ran the lap at an even speed, which give the order at each timing point. */
  readonly evenPaceTimesInSeconds: readonly number[];
  /** Its times with each sector's variation and stop losses. */
  readonly timesInSeconds: number[];
}

/** One car's lap with battles, which the race has a time for at every overtaking spot. */
interface SpotSplit extends LapSplit {
  /** Its start, spot and line times as the race has them. */
  readonly raceKnots: readonly Knot[];
}

/**
 * The race time of every car at each timing point of the lap between two states of a race, by
 * driver id: `TIMING_POINTS_PER_SECTOR` for each sector, the third sector's last one being the
 * line. Cars that broke down on the lap, or before it, have none.
 *
 * A stop's pit loss goes in the last stretch before the line on the in-lap, and the out-lap loss
 * in the first stretch of the out-lap, unless the whole out-lap is behind the safety car or it is a
 * restart. A lap the race is suspended after ends, for every car, as it starts again. Off the pit
 * lane, cars are in the same order at every timing point as if they ran the lap at an even speed: two
 * cars swap once if they swap at the line, and never otherwise.
 *
 * A lap raced as battles has a time for each car at every overtaking spot, and cars are at an even
 * speed between those instead. Each timing point then has the order of the last spot before it, with
 * the passes made since by cars quick enough to pass anywhere, so
 * cars swap only where the race says they passed. Time lost to contact or an error is lost at its
 * spot, so it shows only from there. Throws when `after` is not one lap on from `before`.
 */
export function lapTimingPointsOf(
  before: RaceState,
  after: RaceState,
  sectorEnds: SectorEnds,
  { tyres, safetyCar }: Pick<RaceBalance, 'tyres' | 'safetyCar'>,
): Readonly<Record<string, readonly number[]>> {
  const lap = after.lapsCompleted;
  if (lap !== before.lapsCompleted + 1) {
    throw new RangeError(`Lap ${lap} does not follow lap ${before.lapsCompleted}`);
  }
  const shares = timingPointShares(sectorEnds);
  const { referenceLapInSeconds } = circuitLapValues(after.circuit, tyres);
  const lapNoiseInSeconds = lapNoiseDeviationInSeconds(referenceLapInSeconds);
  const startTimes = new Map(before.cars.map((car) => [car.entry.driverId, car.raceTimeInSeconds]));

  const hasSpotTimes = after.cars.some((car) => car.lastLapSpotTimesInSeconds);
  const spots = hasSpotTimes ? overtakingSpotsOf(after.circuit.id) : [];

  const timeLosses = lapTimeLossesOf(after);
  /* A whole lap at the safety car's pace: new tyres lose nothing on it. */
  const isBehindSafetyCar = after.safetyCar !== undefined && lap > after.safetyCar.calledOnLap;

  /* The passes made where a car caught another, away from the spots. */
  const passesBetweenSpots = (after.lastLapMoves ?? []).filter(
    (move) => move.passed && move.timeInSeconds !== undefined,
  );

  const splits = after.cars
    .filter((car) => car.lapsCompleted === lap)
    .map((car): SpotSplit => {
      const { driverId } = car.entry;
      const start = startTimes.get(driverId);
      if (start === undefined) throw new RangeError(`${driverId} did not start lap ${lap}`);
      const lapInSeconds = car.raceTimeInSeconds - start;
      const isInLap = boxedOn(car, lap);
      const lapParts = {
        start,
        lapInSeconds,
        sectorEnds,
        variationInSeconds: sectorVariation(after, car, lapNoiseInSeconds),
        outLapLossInSeconds:
          boxedOn(car, lap - 1) && !isBehindSafetyCar && !isRestartLap(after, lap)
            ? (tyres.outLapLossInSeconds ?? 0)
            : 0,
        pitLossInSeconds: isInLap ? lastLapPitLossInSeconds(after, car, safetyCar) : 0,
      };
      const raceKnots = [
        { share: 0, seconds: start, reachedInSeconds: start },
        ...spots.map((spot, index): Knot => {
          const seconds = car.lastLapSpotTimesInSeconds?.[index] ?? start + lapInSeconds * spot.at;
          const timeLoss = timeLosses.find(
            (loss) => loss.driverId === driverId && loss.share === spot.at,
          );
          return {
            share: spot.at,
            seconds,
            reachedInSeconds: timeLoss?.fromInSeconds ?? seconds,
          };
        }),
        { share: 1, seconds: car.raceTimeInSeconds, reachedInSeconds: car.raceTimeInSeconds },
      ];
      return {
        driverId,
        isInLap,
        raceKnots,
        evenPaceTimesInSeconds: shares.map((share) => start + lapInSeconds * share),
        timesInSeconds: hasSpotTimes
          ? splitBetweenSpots(shares, raceKnots, lapParts)
          : splitTimes(lapParts),
      };
    });

  if (hasSpotTimes) keepSpotOrder(splits, shares, passesBetweenSpots);
  else keepEvenPaceOrder(splits.filter((split) => !split.isInLap));
  return Object.fromEntries(splits.map((split) => [split.driverId, split.timesInSeconds]));
}

/**
 * Every pass of the last lap run, in the order the race settled them: none for a lap without
 * battles. A car that also loses time there is timed as it gets there, before it does.
 */
export function lapPassesOf(state: RaceState): readonly TimedPass[] {
  const { circuit, cars, lastLapMoves = [] } = state;
  const carsById = new Map(cars.map((car) => [car.entry.driverId, car]));
  const timeLosses = lapTimeLossesOf(state);
  const timeAt = (driverId: string, share: number): number => {
    const timeLoss = timeLosses.find((loss) => loss.driverId === driverId && loss.share === share);
    if (timeLoss) return timeLoss.fromInSeconds;
    const car = carsById.get(driverId);
    const time = car && timeAtSpotInSeconds(car, circuit.id, share);
    if (time === undefined) throw new RangeError(`${driverId} has no time where it passed`);
    return time;
  };
  return lastLapMoves
    .filter((move) => move.passed)
    .map(({ at, timeInSeconds, attackerDriverId, defenderDriverId }) => ({
      share: at,
      attackerDriverId,
      defenderDriverId,
      attackerTimeInSeconds: timeInSeconds ?? timeAt(attackerDriverId, at),
      defenderTimeInSeconds: timeInSeconds ?? timeAt(defenderDriverId, at),
    }));
}

/** Every contact and driver error of the last lap run, in the order the race settled them. */
export function lapIncidentsOf({
  circuit,
  cars,
  lastLapIncidents = [],
}: RaceState): readonly TimedIncident[] {
  const carsById = new Map(cars.map((car) => [car.entry.driverId, car]));
  return lastLapIncidents.map(({ kind, at, cars: involved }) => {
    const [firstCar] = involved;
    const car = firstCar && carsById.get(firstCar.driverId);
    const spotTime = car && timeAtSpotInSeconds(car, circuit.id, at);
    if (!firstCar || spotTime === undefined) {
      throw new RangeError('An incident has no time where it happened');
    }
    return {
      kind,
      /* A delayed car's time there already holds what the incident cost it. */
      timeInSeconds: spotTime - firstCar.lostTimeInSeconds,
      share: at,
      harmedCars: involved.filter(
        ({ retired, lostTimeInSeconds, damage }) => retired || lostTimeInSeconds > 0 || damage,
      ),
    };
  });
}

/** Everywhere a car lost time on the last lap run, to contact or an error, and carried on. */
export function lapTimeLossesOf({
  circuit,
  cars,
  lastLapIncidents = [],
}: RaceState): readonly TimeLoss[] {
  return lastLapIncidents.flatMap(({ at, cars: involved }) =>
    involved
      .filter(({ lostTimeInSeconds }) => lostTimeInSeconds > 0)
      .map(({ driverId, lostTimeInSeconds }) => {
        const car = cars.find(({ entry }) => entry.driverId === driverId);
        const toInSeconds = car && timeAtSpotInSeconds(car, circuit.id, at);
        if (toInSeconds === undefined) {
          throw new RangeError(`${driverId} has no time where it lost time`);
        }
        return { driverId, share: at, fromInSeconds: toInSeconds - lostTimeInSeconds, toInSeconds };
      }),
  );
}

/*
 * A car's race time where a move of its last lap was settled: at the overtaking spot `share` of the
 * way round, or at the line for 1. Undefined without a time there, as for a car that has broken
 * down. A car that crashed out on the lap still has its times up to the spot where it did.
 */
function timeAtSpotInSeconds(car: CarState, circuitId: string, share: number): number | undefined {
  if (share === 1) return car.retiredOnLap === null ? car.raceTimeInSeconds : undefined;
  const spotIndex = overtakingSpotsOf(circuitId).findIndex((spot) => spot.at === share);
  return car.lastLapSpotTimesInSeconds?.[spotIndex];
}

/* Whether a car made a pit stop on a lap: a change of tyres in a race suspension is not one. */
function boxedOn(car: CarState, lap: number): boolean {
  return pitStopsOf(car.stopsMade).some((stop) => stop.lap === lap);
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
 * A lap's timing points between the race's own times: an even speed from moving on from one to
 * getting to the next, with the sector variation on top, which is nothing at each of those times.
 * The line is the race's own.
 */
function splitBetweenSpots(
  shares: readonly number[],
  raceKnots: readonly Knot[],
  {
    start,
    sectorEnds,
    variationInSeconds,
    outLapLossInSeconds,
    pitLossInSeconds,
  }: Parameters<typeof splitTimes>[0],
): number[] {
  /* The cold tyres cost their time before the first point, and the pit loss comes at the end. */
  const knots = raceKnots.map(({ share, seconds, reachedInSeconds }) => ({
    share,
    seconds: share === 0 ? start + outLapLossInSeconds : seconds,
    reachedInSeconds: share === 1 ? reachedInSeconds - pitLossInSeconds : reachedInSeconds,
  }));
  const variationAt = variationThrough(sectorEnds, variationInSeconds);
  const line = raceKnots.at(-1)?.seconds ?? start;

  return shares.map((share) => {
    if (share === 1) return line;
    const nextIndex = knots.findIndex((knot) => knot.share >= share);
    const from = knots[nextIndex - 1] as Knot;
    const to = knots[nextIndex] as Knot;
    const along = (share - from.share) / (to.share - from.share);
    const variationBetween =
      variationAt(from.share) + (variationAt(to.share) - variationAt(from.share)) * along;
    return (
      from.seconds +
      (to.reachedInSeconds - from.seconds) * along +
      variationAt(share) -
      variationBetween
    );
  });
}

/* The sector variation built up by a share of the lap, evenly through each sector. */
function variationThrough(sectorEnds: SectorEnds, variationInSeconds: readonly number[]) {
  const bounds = [0, ...sectorEnds, 1];
  return (share: number): number =>
    variationInSeconds.reduce((total, variation, sector) => {
      const sectorStart = bounds[sector] ?? 0;
      const sectorShare = (bounds[sector + 1] ?? 1) - sectorStart;
      const run = Math.min(Math.max((share - sectorStart) / sectorShare, 0), 1);
      return total + variation * run;
    }, 0);
}

/*
 * Delays cars, in place, so that each timing point before the line has the order of the last time
 * the race has before it, and of the passes made between the two, without letting a car reach a
 * point after the race has it further on.
 * Past the last spot, cars going into the pits race no one.
 */
function keepSpotOrder(
  splits: readonly SpotSplit[],
  shares: readonly number[],
  passesBetweenSpots: readonly OvertakingMove[],
): void {
  for (const [point, share] of shares.entries()) {
    if (share === 1) continue;
    const nextIndex = splits[0]?.raceKnots.findIndex((knot) => knot.share >= share) ?? 0;
    const isPastLastSpot = splits[0]?.raceKnots[nextIndex]?.share === 1;
    const orderTime = (split: SpotSplit) => split.raceKnots[nextIndex - 1]?.seconds ?? 0;
    const inOrder = splits
      .filter((split) => !(isPastLastSpot && split.isInLap))
      .sort((a, b) => orderTime(a) - orderTime(b));
    const lastSpotAt = splits[0]?.raceKnots[nextIndex - 1]?.share ?? 0;
    for (const { at, attackerDriverId, defenderDriverId } of passesBetweenSpots) {
      if (at <= lastSpotAt || at > share) continue;
      const attackerIndex = inOrder.findIndex(({ driverId }) => driverId === attackerDriverId);
      const defenderIndex = inOrder.findIndex(({ driverId }) => driverId === defenderDriverId);
      if (defenderIndex < 0 || attackerIndex < defenderIndex) continue;
      inOrder.splice(defenderIndex, 0, ...inOrder.splice(attackerIndex, 1));
    }
    /* When a car is here at an even speed between the race's own times. */
    const evenTime = ({ raceKnots }: SpotSplit) => {
      const from = raceKnots[nextIndex - 1] as Knot;
      const to = raceKnots[nextIndex] as Knot;
      const along = (share - from.share) / (to.share - from.share);
      return from.seconds + (to.reachedInSeconds - from.seconds) * along;
    };
    /* The closest each car is shown behind the one ahead of it. */
    const gaps = inOrder.map((split, index) => {
      const ahead = inOrder[index - 1];
      if (!ahead) return 0;
      const gapAtLastSpot = orderTime(split) - orderTime(ahead);
      /* Below 0 for a car passed since: they are as far apart as they have got. */
      const gap =
        gapAtLastSpot < 0 ? Math.max(evenTime(split) - evenTime(ahead), 0) : gapAtLastSpot;
      return Math.min(gap, CLOSEST_GAP_IN_SECONDS);
    });
    /*
     * The latest each car can be here: before the race has it get further on, and ahead of every car
     * behind it, such as one about to pass a car ahead of it.
     */
    const latest = inOrder.map((split) => split.raceKnots[nextIndex]?.reachedInSeconds ?? Infinity);
    for (let index = latest.length - 2; index >= 0; index--) {
      latest[index] = Math.min(
        latest[index] ?? 0,
        (latest[index + 1] ?? 0) - (gaps[index + 1] ?? 0),
      );
    }
    let aheadInSeconds = -Infinity;
    for (const [index, split] of inOrder.entries()) {
      const delayed = Math.max(
        split.timesInSeconds[point] ?? 0,
        aheadInSeconds + (gaps[index] ?? 0),
      );
      aheadInSeconds = Math.min(delayed, latest[index] ?? delayed);
      split.timesInSeconds[point] = aheadInSeconds;
    }
  }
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
