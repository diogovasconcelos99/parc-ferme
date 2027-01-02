/**
 * Where every running car is on the circuit map at a time on the race clock. A car goes at an even
 * speed by distance between one timing point and the next, along its way round its lap:
 *
 * - a lap without a stop is the track, from the line back to it;
 * - an in-lap is the track up to the pit entry, then the pit lane up to its point beside the line,
 *   both at the pace of a lap without the stop; the car stands there for the rest of the lap;
 * - an out-lap is the pit lane from beside the line to the pit exit, then the track to the line;
 * - the lap a red flag stops the race on ends in the pit lane too, without a stop: the car leaves the
 *   map as it gets beside the line, and is on the grid from the restart;
 * - lap 1, and the first lap after a restart, start behind the line, where the car's grid offset puts it
 *   at the pace of that lap.
 *
 * A car that passes another, or is passed, is also held to where the two are just short of the pass
 * and at it, so their dots cross there. A car that loses time to contact or an error of its own
 * stands where it happened for as long as it lost.
 *
 * A car that takes the flag leaves the map then. A car that retires stays beside the track where it
 * stopped, until it is cleared away.
 */
import type { CircuitPaths, MapPath } from './circuitPaths';
import { pointAtDistance, pointBesidePath } from './circuitPaths';
import type { MapPoint } from './geometry';
import { everyCarInAtInSeconds, redFlagAt } from '../timeline/redFlagPeriods';
import {
  lapStartInSeconds as startOfLap,
  raceAt,
  type CarTimeline,
  type RaceTimeline,
} from '../timeline/raceTimeline';

/** A running car on the map. */
export interface CarPlace {
  readonly driverId: string;
  /** Its place in the race order, as the table shows it. */
  readonly position: number;
  readonly point: MapPoint;
  readonly inPitLane: boolean;
  readonly isPlayer: boolean;
}

/** A car that retired on the map, beside the track. */
export interface StoppedCarPlace {
  readonly driverId: string;
  readonly point: MapPoint;
  readonly isPlayer: boolean;
}

/* How far a stopped car is from the middle of the track, in grid units: clear of it. */
const STOPPED_OFF_TRACK_DISTANCE = 42;

/** The cars that retired and are still beside the track at `raceTimeInSeconds`. */
export function stoppedCarPlacesAt(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  raceTimeInSeconds: number,
  playerDriverId: string,
): readonly StoppedCarPlace[] {
  return timeline.cars.flatMap(({ entry, stopped, retiresAtInSeconds }) => {
    if (!stopped || retiresAtInSeconds === null) return [];
    if (raceTimeInSeconds < retiresAtInSeconds) return [];
    if (raceTimeInSeconds >= stopped.clearedAtInSeconds) return [];
    return [
      {
        driverId: entry.driverId,
        point: pointBesidePath(
          paths.track,
          stopped.share * paths.track.length,
          STOPPED_OFF_TRACK_DISTANCE,
        ),
        isPlayer: entry.driverId === playerDriverId,
      },
    ];
  });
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
 * the flag or broken down, or is in the pit lane for a restart. Positions count the cars that have already taken the flag, and those waiting
 * in the pit lane for a restart, which are not on the map either.
 */
export function carPlacesAt(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  raceTimeInSeconds: number,
  playerDriverId: string,
): readonly CarPlace[] {
  const redFlag = redFlagAt(timeline.redFlagPeriods, raceTimeInSeconds);
  if (redFlag && raceTimeInSeconds >= everyCarInAtInSeconds(redFlag)) return [];
  const places: CarPlace[] = [];
  raceAt(timeline, raceTimeInSeconds).running.forEach(({ car, lapsCompleted }, index) => {
    const isWaiting = car.suspensions.some(
      ({ afterLap, restartsAtInSeconds }) =>
        afterLap === lapsCompleted && raceTimeInSeconds < restartsAtInSeconds,
    );
    if (isWaiting) return;
    const run = lapRunOf(timeline, paths, car, lapsCompleted + 1);
    /* No lap ahead and no breakdown to come: the car has taken the flag. */
    if (!run) return;
    const distance = valueAt(run.knots, 'seconds', 'distance', raceTimeInSeconds);
    const { point, inPitLane } = placeAlong(run.stretches, distance);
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
  const run = lapRunOf(timeline, paths, car, lap);
  if (!run) return null;
  return valueAt(run.knots, 'distance', 'seconds', run.distanceAt(paths.pitEntryAlongTrack));
}

/**
 * One visit to the pit lane: for a stop, from the pit entry on the in-lap to the pit exit on the
 * out-lap; for a red flag, from the pit entry, or the call for a car already past it, to the restart.
 */
export interface PitStay {
  readonly reason: 'stop' | 'red-flag';
  readonly driverId: string;
  readonly fromInSeconds: number;
  readonly toInSeconds: number;
}

/**
 * Every car's visits to the pit lane, on the race clock. A car that breaks down or takes the flag
 * before it has an out-lap leaves at the line. A stop on the lap a red flag stops the race on lasts until
 * the call.
 */
export function pitStaysOf(timeline: RaceTimeline, paths: CircuitPaths): readonly PitStay[] {
  return timeline.cars.flatMap((car) => [...stopsOf(car), ...suspensionsOf(car)]);

  function suspensionsOf(car: CarTimeline): PitStay[] {
    return car.suspensions.flatMap(({ afterLap, restartsAtInSeconds }) => {
      const entryInSeconds = pitEntryAtInSeconds(timeline, paths, car, afterLap);
      const redFlag = timeline.redFlagPeriods.find((period) => period.stoppedAfterLap === afterLap);
      if (entryInSeconds === null || !redFlag) return [];
      return [
        {
          reason: 'red-flag' as const,
          driverId: car.entry.driverId,
          fromInSeconds: Math.max(entryInSeconds, redFlag.calledAtInSeconds),
          toInSeconds: restartsAtInSeconds,
        },
      ];
    });
  }

  function stopsOf(car: CarTimeline): PitStay[] {
    return car.inLaps.flatMap((inLap) => {
      const fromInSeconds = pitEntryAtInSeconds(timeline, paths, car, inLap);
      if (fromInSeconds === null) return [];
      const { driverId } = car.entry;
      const redFlag = timeline.redFlagPeriods.find((period) => period.stoppedAfterLap === inLap);
      if (redFlag) {
        const toInSeconds = Math.max(fromInSeconds, redFlag.calledAtInSeconds);
        return [{ reason: 'stop' as const, driverId, fromInSeconds, toInSeconds }];
      }
      const outLap = lapRunOf(timeline, paths, car, inLap + 1);
      const laneOut = outLap?.stretches[0];
      const toInSeconds =
        outLap && laneOut
          ? valueAt(outLap.knots, 'distance', 'seconds', lengthOf(laneOut))
          : (car.lineTimesInSeconds[inLap] ?? fromInSeconds);
      return [{ reason: 'stop' as const, driverId, fromInSeconds, toInSeconds }];
    });
  }
}

/* A time on the clock and how far along its way round the lap the car is then. */
interface Knot {
  readonly seconds: number;
  readonly distance: number;
}

/*
 * A car's run of one lap: the way it goes, how far along it each point of the track is, and where
 * it is at the start, at each timing point, at the pit entry and at the end. Null for a lap the
 * timeline does not have for the car.
 */
function lapRunOf(timeline: RaceTimeline, paths: CircuitPaths, car: CarTimeline, lap: number) {
  const lapStartInSeconds = startOfLap(car, lap);
  const lapEndInSeconds = car.lineTimesInSeconds[lap] ?? car.lastLapEndsAtInSeconds;
  if (lapStartInSeconds === undefined || lapEndInSeconds === null) return null;

  const stretches = stretchesOf(paths, car, lap);
  const total = stretches.reduce((sum, stretch) => sum + lengthOf(stretch), 0);
  const isInLap = endsInPitLane(car, lap);
  const isStopping = car.inLaps.includes(lap);
  const pitLossInSeconds = car.pitLossesInSeconds[car.inLaps.indexOf(lap)] ?? 0;
  const pitLength = isInLap ? lengthOf(stretches.at(-1) as Stretch) : 0;
  const beforePit = total - pitLength;
  /* An out-lap starts in the pit lane, which covers the track up to the pit exit. */
  const pitLaneOut = stretches[0]?.inPitLane ? lengthOf(stretches[0]) : 0;
  const trackFrom = pitLaneOut > 0 ? paths.pitExitAlongTrack : 0;
  const distanceAt = (alongTrack: number) => {
    if (alongTrack < trackFrom) return (alongTrack / trackFrom) * pitLaneOut;
    if (isInLap && alongTrack > paths.pitEntryAlongTrack) {
      const shareOfRest =
        (alongTrack - paths.pitEntryAlongTrack) / (paths.track.length - paths.pitEntryAlongTrack);
      return beforePit + shareOfRest * pitLength;
    }
    return pitLaneOut + alongTrack - trackFrom;
  };

  /* The race's own time there, on the laps it settles what a stop behind the safety car costs. */
  const racePitEntryInSeconds = car.lapStates[lap]?.lastLapPitEntryInSeconds;
  const shares = withRacePoints(
    timingPointsOfLap(timeline, car, lap),
    timeline,
    car,
    lap,
    racePitEntryInSeconds === undefined
      ? []
      : [{ share: paths.pitEntryAlongTrack / paths.track.length, seconds: racePitEntryInSeconds }],
  );
  let knots: Knot[] = shares.map(({ seconds, share }) => ({
    seconds,
    distance: distanceAt(share * paths.track.length),
  }));
  knots.unshift({ seconds: lapStartInSeconds, distance: 0 });

  const lostTimeInSeconds = timeLossesOn(timeline, car, lap).reduce(
    (total, loss) => total + loss.toInSeconds - loss.fromInSeconds,
    0,
  );
  const lapWithoutStopInSeconds =
    lapEndInSeconds - lapStartInSeconds - pitLossInSeconds - lostTimeInSeconds;
  /* When the stop takes up the whole lap, which only made-up data can do, there is no pace. */
  if (isInLap && lapWithoutStopInSeconds > 0) {
    /* The track the pit lane cuts out, from the pit entry to the line. */
    const skippedTrack = paths.track.length - paths.pitEntryAlongTrack;
    const distancePerSecond = (beforePit + skippedTrack) / lapWithoutStopInSeconds;
    knots = knots.filter((knot) => knot.distance < beforePit);
    const last = knots.at(-1) as Knot;
    const reachesPit =
      racePitEntryInSeconds ?? last.seconds + (beforePit - last.distance) / distancePerSecond;
    knots.push({ seconds: Math.min(reachesPit, lapEndInSeconds), distance: beforePit });
    /* Where it stops: it stands here until the lap ends. */
    if (isStopping) {
      const reachesStop = reachesPit + pitLength / distancePerSecond;
      knots.push({ seconds: Math.min(reachesStop, lapEndInSeconds), distance: total });
    }
  }
  knots.push({ seconds: lapEndInSeconds, distance: total });
  return { stretches, knots, distanceAt };
}

/* The timing points a car passes on a lap before its line, with how far round the lap each is. */
function timingPointsOfLap(timeline: RaceTimeline, car: CarTimeline, lap: number) {
  const perLap = timeline.timingPointsPerLap;
  const first = (lap - 1) * perLap + 1;
  return car.timingTimesInSeconds.slice(first, first + perLap - 1).map((seconds, index) => ({
    seconds,
    share: timeline.timingPointShares[index] ?? 0,
  }));
}

function timeLossesOn({ timeLosses }: RaceTimeline, { entry }: CarTimeline, lap: number) {
  return timeLosses.filter((loss) => loss.lap === lap && loss.driverId === entry.driverId);
}

/*
 * A car's timing points on a lap with those of its passes, of the time it lost and any other the race
 * has added. A timing point between the approach to a pass and the pass, or out of step with any of them, makes way.
 */
function withRacePoints(
  timingPoints: readonly { readonly seconds: number; readonly share: number }[],
  timeline: RaceTimeline,
  car: CarTimeline,
  lap: number,
  otherPoints: readonly { readonly seconds: number; readonly share: number }[],
) {
  const { passes } = timeline;
  const { entry } = car;
  /* Two points at the same place, so the car stands there from one to the other. */
  const racePoints = timeLossesOn(timeline, car, lap).flatMap(
    ({ share, fromInSeconds, toInSeconds }) => [
      { share, seconds: fromInSeconds },
      { share, seconds: toInSeconds },
    ],
  );
  racePoints.push(...otherPoints);
  const windows: { from: number; to: number }[] = [];
  for (const pass of passes) {
    const isAttacker = pass.attackerDriverId === entry.driverId;
    if (pass.lap !== lap || (!isAttacker && pass.defenderDriverId !== entry.driverId)) continue;
    windows.push({ from: pass.approachShare, to: pass.share });
    racePoints.push({
      share: pass.approachShare,
      seconds: isAttacker ? pass.attackerApproachInSeconds : pass.defenderApproachInSeconds,
    });
    /* A pass at the line needs no point there: the lap already ends on it. */
    if (pass.share < 1) {
      racePoints.push({
        share: pass.share,
        seconds: isAttacker ? pass.attackerTimeInSeconds : pass.defenderTimeInSeconds,
      });
    }
  }
  if (racePoints.length === 0) return timingPoints;

  const kept = timingPoints.filter(
    (point) =>
      !windows.some(({ from, to }) => point.share >= from && point.share <= to) &&
      racePoints.every(
        (race) => Math.sign(point.share - race.share) === Math.sign(point.seconds - race.seconds),
      ),
  );
  let latestSeconds = -Infinity;
  return [...kept, ...racePoints]
    .sort((a, b) => a.share - b.share || a.seconds - b.seconds)
    .filter(({ seconds }) => {
      if (seconds <= latestSeconds) return false;
      latestSeconds = seconds;
      return true;
    });
}

/*
 * One side of the knots at a value of the other, in a straight line between the two knots round it.
 * Before the first knot it carries the first stretch's pace back, as on the grid.
 */
function valueAt(knots: readonly Knot[], from: keyof Knot, to: keyof Knot, value: number): number {
  let index = 1;
  while (index < knots.length - 1 && value > (knots[index] as Knot)[from]) index++;
  const start = knots[index - 1] as Knot;
  const end = knots[index] as Knot;
  const span = end[from] - start[from];
  if (span <= 0) return start[to];
  return start[to] + ((value - start[from]) / span) * (end[to] - start[to]);
}

/* Whether a car drives into the pit lane at the end of a lap, to stop or for a red flag. */
function endsInPitLane(car: CarTimeline, lap: number): boolean {
  return car.inLaps.includes(lap) || car.suspensions.some(({ afterLap }) => afterLap === lap);
}

/* A car's way round `lap`: out of the pit lane after a stop, and into it before one. */
function stretchesOf(paths: CircuitPaths, car: CarTimeline, lap: number): readonly Stretch[] {
  const { track, pitLane, pitEntryAlongTrack, pitExitAlongTrack, lineAlongPitLane } = paths;
  const isRestart = car.suspensions.some(({ afterLap }) => afterLap === lap - 1);
  const isOutLap = car.inLaps.includes(lap - 1) && !isRestart;
  const isInLap = endsInPitLane(car, lap);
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
