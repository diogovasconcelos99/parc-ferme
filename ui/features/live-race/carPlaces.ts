/**
 * Where every running car is on the circuit map at a time on the race clock. The engine knows only
 * when each car crosses the line, so a car is placed by the share of its lap's time that has passed,
 * as if it ran the lap at an even speed by distance along its way round:
 *
 * - a lap without a stop is the track, from the line back to it;
 * - an in-lap is the track up to the pit entry at the pace of a lap without the stop, then the pit
 *   lane up to its point beside the line, in all the time the stop adds;
 * - an out-lap is the pit lane from beside the line to the pit exit, then the track to the line;
 * - lap 1 starts behind the line, where the car's grid offset puts it at the pace of its first lap.
 *
 * A car that breaks down leaves the map when it does, and a car that takes the flag leaves it then.
 */
import type { CircuitPaths, MapPath } from './circuitPaths';
import { pointAtDistance } from './circuitPaths';
import type { MapPoint } from './geometry';
import { raceAt, type CarTimeline, type RaceTimeline } from './raceTimeline';

/** A running car on the map. */
export interface CarPlace {
  readonly driverId: string;
  /** Its place in the race order, as the table shows it. */
  readonly position: number;
  readonly point: MapPoint;
  readonly inPitLane: boolean;
  readonly isPlayer: boolean;
}

/*
 * A stretch of a car's way round its lap, along one path. The track is a loop, so a stretch of it
 * may run past the line: `to` is then more than the track's length.
 */
interface Stretch {
  readonly path: MapPath;
  readonly from: number;
  readonly to: number;
  readonly inPitLane: boolean;
}

/**
 * Every running car on the map at `raceTimeInSeconds`, in race order: none once every car has taken
 * the flag or broken down. Positions count the cars that have already taken the flag.
 */
export function carPlacesAt(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  raceTimeInSeconds: number,
  playerDriverId: string,
): readonly CarPlace[] {
  const places: CarPlace[] = [];
  raceAt(timeline, raceTimeInSeconds).running.forEach(({ car, lapsCompleted }, index) => {
    const lapStartInSeconds = car.lineTimesInSeconds[lapsCompleted] ?? 0;
    const lapEndInSeconds = car.lineTimesInSeconds[lapsCompleted + 1] ?? car.retiresAtInSeconds;
    /* No lap ahead and no breakdown to come: the car has taken the flag. */
    if (lapEndInSeconds === null) return;
    const lap = lapsCompleted + 1;
    const { point, inPitLane } = placeOnLap({
      stretches: stretchesOf(paths, car, lap),
      isInLap: car.inLaps.includes(lap),
      elapsedInSeconds: raceTimeInSeconds - lapStartInSeconds,
      lapInSeconds: lapEndInSeconds - lapStartInSeconds,
      pitLossInSeconds: timeline.pitLossInSeconds,
      paths,
    });
    places.push({
      driverId: car.entry.driverId,
      position: index + 1,
      point,
      inPitLane,
      isPlayer: car.entry.driverId === playerDriverId,
    });
  });
  return places;
}

/**
 * When a car reaches the pit entry on `lap`, on the race clock, in seconds. Null for a lap the
 * timeline does not have for the car.
 */
export function pitEntryAtInSeconds(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  car: CarTimeline,
  lap: number,
): number | null {
  return trackPointAtInSeconds(timeline, paths, car, lap, paths.pitEntryAlongTrack);
}

/**
 * When a car is level with the point `alongTrack` of the track on `lap`, on the race clock, in
 * seconds, moving as the map moves it: on an in-lap at the pace of the lap without the stop up to
 * the pit entry, on any other lap at the lap's even pace. While the pit lane stands in for a part of
 * the track, the car goes along that part evenly over the time it is in the lane. Null for a lap the
 * timeline does not have for the car.
 */
export function trackPointAtInSeconds(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  car: CarTimeline,
  lap: number,
  alongTrack: number,
): number | null {
  const lapStartInSeconds = car.lineTimesInSeconds[lap - 1];
  const lapEndInSeconds = car.lineTimesInSeconds[lap] ?? car.retiresAtInSeconds;
  if (lapStartInSeconds === undefined || lapEndInSeconds === null) return null;
  const lapInSeconds = lapEndInSeconds - lapStartInSeconds;
  const stretches = stretchesOf(paths, car, lap);
  const total = stretches.reduce((sum, stretch) => sum + lengthOf(stretch), 0);
  const pitStretch = stretches.at(-1);
  const lapWithoutStopInSeconds = lapInSeconds - timeline.pitLossInSeconds;
  const inLap =
    car.inLaps.includes(lap) && pitStretch && lapWithoutStopInSeconds > 0
      ? inLapToPit(total - lengthOf(pitStretch), paths, lapInSeconds, lapWithoutStopInSeconds)
      : null;
  /* How far into the lap the car is `distance` along its way round, up to the pit entry. */
  const secondsAt = (distance: number) => {
    if (inLap) return distance / inLap.pacePerSecond;
    return total > 0 ? (distance / total) * lapInSeconds : 0;
  };

  /* An out-lap starts in the pit lane, which covers the track up to the pit exit. */
  const pitLaneOut = stretches[0]?.inPitLane ? lengthOf(stretches[0]) : 0;
  const trackFrom = pitLaneOut > 0 ? paths.pitExitAlongTrack : 0;
  if (alongTrack < trackFrom) {
    return lapStartInSeconds + (alongTrack / trackFrom) * secondsAt(pitLaneOut);
  }
  if (inLap && alongTrack > paths.pitEntryAlongTrack) {
    const shareOfRest =
      (alongTrack - paths.pitEntryAlongTrack) / (paths.track.length - paths.pitEntryAlongTrack);
    return (
      lapStartInSeconds +
      inLap.reachesPitInSeconds +
      shareOfRest * (lapInSeconds - inLap.reachesPitInSeconds)
    );
  }
  return lapStartInSeconds + secondsAt(pitLaneOut + alongTrack - trackFrom);
}

/* A car's way round `lap`: out of the pit lane after a stop, and into it before one. */
function stretchesOf(paths: CircuitPaths, car: CarTimeline, lap: number): readonly Stretch[] {
  const { track, pitLane, pitEntryAlongTrack, pitExitAlongTrack, lineAlongPitLane } = paths;
  const isOutLap = car.inLaps.includes(lap - 1);
  const isInLap = car.inLaps.includes(lap);
  const stretches: Stretch[] = [];
  if (isOutLap) {
    stretches.push({ path: pitLane, from: lineAlongPitLane, to: pitLane.length, inPitLane: true });
  }
  const trackFrom = isOutLap ? pitExitAlongTrack : 0;
  const trackTo = isInLap ? pitEntryAlongTrack : track.length;
  stretches.push({
    path: track,
    from: trackFrom,
    /*
     * On a lap both out of and into the pit lane, the stretch from the pit exit to the pit entry.
     * Only an exit later round the lap than the entry would make it run past the line.
     */
    to: trackTo < trackFrom ? trackTo + track.length : trackTo,
    inPitLane: false,
  });
  if (isInLap) stretches.push({ path: pitLane, from: 0, to: lineAlongPitLane, inPitLane: true });
  return stretches;
}

/*
 * Where on its way round a car is, `elapsedInSeconds` into a lap of `lapInSeconds`. On an in-lap,
 * the stretches before the pit lane go at the pace of the lap without the stop, the whole lap being
 * the track then, and the pit lane takes the rest of the time. When the stop takes up the whole
 * lap, which only made-up data can do, the lap is run at one even speed instead.
 */
function placeOnLap({
  stretches,
  isInLap,
  elapsedInSeconds,
  lapInSeconds,
  pitLossInSeconds,
  paths,
}: {
  readonly stretches: readonly Stretch[];
  readonly isInLap: boolean;
  readonly elapsedInSeconds: number;
  readonly lapInSeconds: number;
  readonly pitLossInSeconds: number;
  readonly paths: CircuitPaths;
}): { readonly point: MapPoint; readonly inPitLane: boolean } {
  const total = stretches.reduce((sum, stretch) => sum + lengthOf(stretch), 0);
  const evenly = () => (lapInSeconds > 0 ? (elapsedInSeconds / lapInSeconds) * total : 0);
  const pitStretch = stretches.at(-1);
  const lapWithoutStopInSeconds = lapInSeconds - pitLossInSeconds;
  if (!isInLap || !pitStretch || lapWithoutStopInSeconds <= 0) {
    return placeAlong(stretches, evenly());
  }

  const beforePit = total - lengthOf(pitStretch);
  const { pacePerSecond, reachesPitInSeconds } = inLapToPit(
    beforePit,
    paths,
    lapInSeconds,
    lapWithoutStopInSeconds,
  );
  if (elapsedInSeconds < reachesPitInSeconds) {
    return placeAlong(stretches, elapsedInSeconds * pacePerSecond);
  }
  const inPitInSeconds = lapInSeconds - reachesPitInSeconds;
  const shareOfPit =
    inPitInSeconds > 0 ? (elapsedInSeconds - reachesPitInSeconds) / inPitInSeconds : 1;
  return placeAlong(stretches, beforePit + Math.min(shareOfPit, 1) * lengthOf(pitStretch));
}

/*
 * How an in-lap runs up to the pit lane: at the pace of the lap without the stop, over the
 * `beforePit` distance, and never past the end of the lap.
 */
function inLapToPit(
  beforePit: number,
  paths: CircuitPaths,
  lapInSeconds: number,
  lapWithoutStopInSeconds: number,
) {
  /* The track the pit lane cuts out, from the pit entry to the line. */
  const skippedTrack = paths.track.length - paths.pitEntryAlongTrack;
  const pacePerSecond = (beforePit + skippedTrack) / lapWithoutStopInSeconds;
  return { pacePerSecond, reachesPitInSeconds: Math.min(beforePit / pacePerSecond, lapInSeconds) };
}

/*
 * The point `distance` along a car's way round, stretch by stretch. Before the start of the first
 * stretch, as on the grid, it is behind the start of that stretch; past the end, at the end.
 */
function placeAlong(
  stretches: readonly Stretch[],
  distance: number,
): { readonly point: MapPoint; readonly inPitLane: boolean } {
  let left = distance;
  for (const [index, stretch] of stretches.entries()) {
    const isLast = index === stretches.length - 1;
    if (left < lengthOf(stretch) || isLast) {
      const along = Math.min(stretch.from + left, stretch.to);
      return { point: pointAtDistance(stretch.path, along), inPitLane: stretch.inPitLane };
    }
    left -= lengthOf(stretch);
  }
  /* Unreachable: every lap has at least its track stretch. */
  throw new RangeError('A lap needs a way round');
}

function lengthOf({ from, to }: Stretch): number {
  return to - from;
}
