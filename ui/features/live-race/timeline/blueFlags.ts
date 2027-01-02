/**
 * Blue flags as the live race shows them: who is lapped by whom, and when on the race clock. The race
 * decides who is shown one, and works out in advance about where the cars meet. Where one really goes
 * past the other, and so when, comes from their times round the lap.
 */
import type { BlueFlag } from '../../../../engine';
import { raceAt, type RaceTimeline } from './raceTimeline';
import { redFlagAt } from './redFlagPeriods';
import { safetyCarAt } from './safetyCarPeriods';

/** A car being lapped. */
export interface Lapping {
  readonly lappedDriverId: string;
  readonly lappingDriverId: string;
  /** The lap the lapping car is on as it goes past. */
  readonly lappingCarLap: number;
  /** When it goes past, in seconds. */
  readonly timeInSeconds: number;
}

/** The leader lapping a car, as told in a toast. */
export interface LappedByLeaderEvent {
  readonly id: string;
  readonly lappedDriverId: string;
  readonly lappingDriverId: string;
  /** The lap the leader is on, which is the race's. */
  readonly lap: number;
  readonly timeInSeconds: number;
}

/** How long before the other car goes past a car is shown its blue flag, in race seconds. */
export const BLUE_FLAG_SHOWN_FOR_IN_SECONDS = 10;

/* Laps from the start of the flag's own in which the other car goes past, or it never does. */
const LAPS_TO_GO_PAST = 2;

type Lapped = Pick<
  RaceTimeline,
  'raceStates' | 'cars' | 'timingPointsPerLap' | 'safetyCarPeriods' | 'redFlagPeriods'
>;

/**
 * Every car shown a blue flag and then lapped, in the order it happens. A car the other never gets
 * past, or only with the safety car or a red flag out, is left out.
 */
export function lappingsOf(timeline: Lapped): readonly Lapping[] {
  return timeline.raceStates
    .flatMap(({ blueFlags }, lap) => blueFlags.filter((flag) => flag.lap === lap))
    .flatMap((flag) => lappingOf(timeline, flag) ?? [])
    .sort((a, b) => a.timeInSeconds - b.timeInSeconds);
}

/** The drivers shown a blue flag at a time on the race clock: until the other car is past. */
export function blueFlaggedDriverIdsAt(
  lappings: readonly Lapping[],
  raceTimeInSeconds: number,
): ReadonlySet<string> {
  return new Set(
    lappings
      .filter(
        ({ timeInSeconds }) =>
          raceTimeInSeconds >= timeInSeconds - BLUE_FLAG_SHOWN_FOR_IN_SECONDS &&
          raceTimeInSeconds < timeInSeconds,
      )
      .map(({ lappedDriverId }) => lappedDriverId),
  );
}

/** Every time the race's leader laps a car. */
export function lappedByLeaderEventsOf(timeline: RaceTimeline): readonly LappedByLeaderEvent[] {
  return lappingsOf(timeline)
    .filter(({ lappingDriverId, timeInSeconds }) => {
      const [leader] = raceAt(timeline, timeInSeconds).running;
      return leader?.car.entry.driverId === lappingDriverId;
    })
    .map(({ lappedDriverId, lappingDriverId, lappingCarLap: lap, timeInSeconds }) => ({
      id: `lapped-${lappedDriverId}-${lap}`,
      lappedDriverId,
      lappingDriverId,
      lap,
      timeInSeconds,
    }));
}

/*
 * The first point round the lap that the lapping car gets to no later than the lapped car. Between
 * timing points, both go at an even pace.
 */
function lappingOf(
  { cars, timingPointsPerLap, safetyCarPeriods, redFlagPeriods }: Lapped,
  { lappedDriverId, lappingDriverId, lap, lapsAhead }: BlueFlag,
): Lapping | null {
  const timesOf = (driverId: string) =>
    cars.find(({ entry }) => entry.driverId === driverId)?.timingTimesInSeconds ?? [];
  const lappedTimes = timesOf(lappedDriverId);
  const lappingTimes = timesOf(lappingDriverId);
  const firstPoint = (lap - 1) * timingPointsPerLap;
  let before: { readonly behindInSeconds: number; readonly lappedInSeconds: number } | null = null;
  for (
    let point = firstPoint;
    point <= firstPoint + LAPS_TO_GO_PAST * timingPointsPerLap;
    point++
  ) {
    const lappedInSeconds = lappedTimes[point];
    const lappingInSeconds = lappingTimes[point + lapsAhead * timingPointsPerLap];
    if (lappedInSeconds === undefined || lappingInSeconds === undefined) return null;
    const behindInSeconds = lappingInSeconds - lappedInSeconds;
    if (behindInSeconds <= 0) {
      const share = before
        ? before.behindInSeconds / (before.behindInSeconds - behindInSeconds)
        : 0;
      const startInSeconds = before?.lappedInSeconds ?? lappedInSeconds;
      const timeInSeconds = startInSeconds + share * (lappedInSeconds - startInSeconds);
      if (safetyCarAt(safetyCarPeriods, timeInSeconds)) return null;
      if (redFlagAt(redFlagPeriods, timeInSeconds)) return null;
      /* The stretch it goes past on ends at `point`. */
      const lappedCarLap = Math.max(lap, Math.ceil(point / timingPointsPerLap));
      return {
        lappedDriverId,
        lappingDriverId,
        lappingCarLap: lappedCarLap + lapsAhead,
        timeInSeconds,
      };
    }
    before = { behindInSeconds, lappedInSeconds };
  }
  return null;
}
