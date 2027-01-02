/**
 * Penalties as the live race tells of them: when each is given and served on the race clock, what a
 * car has to serve at a moment on it, and where that would leave it. The race is worked out ahead of
 * the clock, so nothing here tells of one before its time.
 */
import { pendingPenaltyInSeconds, type Penalty } from '../../../../engine';
import { lapsDownOf } from './lapsDown';
import {
  hasTakenFlag,
  pointTimeAt,
  type CarTimeline,
  type RaceMoment,
  type RaceTimeline,
} from './raceTimeline';

type Penalised = Pick<RaceTimeline, 'raceStates' | 'cars'>;

/** A driver being given a penalty, as their car crosses the line. */
export interface PenaltyEvent {
  readonly id: string;
  readonly driverId: string;
  /** Who they had the contact with. Null when they had more than one on that lap. */
  readonly otherDriverId: string | null;
  readonly penaltyInSeconds: number;
  /** The lap of the contact, which the car has just ended. */
  readonly lap: number;
  readonly timeInSeconds: number;
}

/** A penalty's time as short as the tower needs it, "+5". */
export function penaltyMark(penaltyInSeconds: number): string {
  return `+${penaltyInSeconds}`;
}

/** Every penalty of a race, in the order given. */
export function penaltyEventsOf(timeline: Penalised): readonly PenaltyEvent[] {
  return penaltiesOf(timeline).flatMap(
    ({ driverId, givenOnLap: lap, sizeInSeconds: penaltyInSeconds }, index) => {
      const timeInSeconds = carOf(timeline, driverId)?.lineTimesInSeconds[lap];
      if (timeInSeconds === undefined) return [];
      return [
        {
          id: `penalty-${index}`,
          driverId,
          otherDriverId: otherDriverIn(timeline, driverId, lap),
          penaltyInSeconds,
          lap,
          timeInSeconds,
        },
      ];
    },
  );
}

/** The time a car has to serve at `raceTimeInSeconds`, all of its penalties together, in seconds. */
export function pendingPenaltyAt(
  timeline: Penalised,
  driverId: string,
  raceTimeInSeconds: number,
): number {
  const car = carOf(timeline, driverId);
  const penalties = penaltiesGivenBy(timeline, driverId, raceTimeInSeconds).map((penalty) =>
    penalty.servedOnLap !== null && !hasEnded(car, penalty.servedOnLap, raceTimeInSeconds)
      ? { ...penalty, servedOnLap: null }
      : penalty,
  );
  return pendingPenaltyInSeconds(penalties, driverId);
}

/**
 * How much of that a stop on `stopLap` would serve, in seconds: all of it, unless the car is already
 * stopping on the lap before.
 */
export function penaltyAtStopOn(
  timeline: Penalised,
  driverId: string,
  { stopLap, raceTimeInSeconds }: { readonly stopLap: number; readonly raceTimeInSeconds: number },
): number {
  const penalties = penaltiesGivenBy(timeline, driverId, raceTimeInSeconds)
    .filter(({ servedOnLap }) => servedOnLap === null || servedOnLap >= stopLap)
    .map((penalty) => ({ ...penalty, servedOnLap: null }));
  return pendingPenaltyInSeconds(penalties, driverId);
}

/**
 * The place a driver would have if every penalty still to be served were added now, from the running
 * cars in race order: an estimate until every car is home, when it is their place in the result. Gaps
 * count to the thousandth, as they do there, and no penalty puts a car behind one that is more laps
 * down.
 * Null when they are not among those cars.
 */
export function placeWithPenalties(
  timeline: Penalised & Pick<RaceTimeline, 'timingPointsPerLap'>,
  running: RaceMoment['running'],
  driverId: string,
  raceTimeInSeconds: number,
): number | null {
  const leader = running[0]?.car;
  const leaderTimes = leader?.timingTimesInSeconds ?? [];
  const timeAt = (car: CarTimeline | undefined, point: number) =>
    (car && pointTimeAt(timeline, car, point, raceTimeInSeconds)) ?? 0;
  const lapsDownByPlace = lapsDownOf(timeline, running);
  let gapAheadInSeconds = 0;
  const cars = running.map((runner, index) => {
    const { car, pointsPassed } = runner;
    const gapInSeconds = timeAt(car, pointsPassed) - timeAt(leader, pointsPassed);
    /*
     * It has yet to get where the leader was back then, so it is at least that far behind. A lapped car
     * that has finished never will.
     */
    const leaderNextInSeconds = hasTakenFlag(runner)
      ? Infinity
      : (leaderTimes[pointsPassed + 1] ?? Infinity);
    /* A car passed since then was still ahead there: the order on the road comes first. */
    gapAheadInSeconds = Math.max(
      gapAheadInSeconds,
      gapInSeconds,
      raceTimeInSeconds - leaderNextInSeconds,
    );
    const penaltyInSeconds = pendingPenaltyAt(timeline, car.entry.driverId, raceTimeInSeconds);
    return {
      driverId: car.entry.driverId,
      lapsDown: lapsDownByPlace[index] ?? 0,
      millisecondsBehind:
        Math.round(gapAheadInSeconds * 1000) + Math.round(penaltyInSeconds * 1000),
    };
  });
  /* The sort is stable, so on a tie the car ahead on the road stays ahead. */
  const place = cars
    .sort((a, b) => a.lapsDown - b.lapsDown || a.millisecondsBehind - b.millisecondsBehind)
    .findIndex((car) => car.driverId === driverId);
  return place < 0 ? null : place + 1;
}

/* Every penalty of the race, served or not, as it ends. */
function penaltiesOf({ raceStates }: Penalised): readonly Penalty[] {
  return raceStates.at(-1)?.penalties ?? [];
}

function carOf({ cars }: Penalised, driverId: string): CarTimeline | undefined {
  return cars.find(({ entry }) => entry.driverId === driverId);
}

/* Whether a car has crossed the line at the end of a lap. */
function hasEnded(car: CarTimeline | undefined, lap: number, raceTimeInSeconds: number): boolean {
  return (car?.lineTimesInSeconds[lap] ?? Infinity) <= raceTimeInSeconds;
}

function penaltiesGivenBy(
  timeline: Penalised,
  driverId: string,
  raceTimeInSeconds: number,
): readonly Penalty[] {
  const penalties = penaltiesOf(timeline).filter((penalty) => penalty.driverId === driverId);
  if (penalties.length === 0) return penalties;
  const car = carOf(timeline, driverId);
  return penalties.filter(({ givenOnLap }) => hasEnded(car, givenOnLap, raceTimeInSeconds));
}

/* The other driver in the contact a driver had on a lap, or null when there was not just one. */
function otherDriverIn({ raceStates }: Penalised, driverId: string, lap: number): string | null {
  const contacts = (raceStates[lap]?.lastLapIncidents ?? []).filter(
    ({ kind, cars }) => kind === 'contact' && cars.some((car) => car.driverId === driverId),
  );
  if (contacts.length !== 1) return null;
  return contacts[0]?.cars.find((car) => car.driverId !== driverId)?.driverId ?? null;
}
