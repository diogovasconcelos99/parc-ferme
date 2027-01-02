/**
 * Where the safety car is on the circuit map. It waits near the end of the pit lane from the moment
 * it is called, joins the track ahead of the leader as the queue starts, and goes back into the pit
 * lane at the end of its last lap. The race has no times for it, so it goes round at an even speed
 * from one end of the leader's laps to the next, a little way ahead of the leader.
 */
import { pointAtDistance, type CircuitPaths } from './circuitPaths';
import type { MapPoint } from './geometry';
import { lapStartInSeconds, type CarTimeline, type RaceTimeline } from '../timeline/raceTimeline';
import { safetyCarAt } from '../timeline/safetyCarPeriods';

/* How far ahead of the leader it runs, in grid units: right in front, where the two may just touch. */
const LEAD_DISTANCE = 42;
/* How far down the pit lane from beside the line it waits, as a share of the way to the exit. */
const WAITING_SHARE = 0.75;

/** The safety car's place at `raceTimeInSeconds`, or null while it is not out. */
export function safetyCarPlaceAt(
  { cars, safetyCarPeriods }: Pick<RaceTimeline, 'cars' | 'safetyCarPeriods'>,
  { track, pitLane, pitEntryAlongTrack, pitExitAlongTrack, lineAlongPitLane }: CircuitPaths,
  raceTimeInSeconds: number,
): MapPoint | null {
  const period = safetyCarAt(safetyCarPeriods, raceTimeInSeconds);
  if (!period) return null;
  const waitsAt = lineAlongPitLane + (pitLane.length - lineAlongPitLane) * WAITING_SHARE;
  if (raceTimeInSeconds < period.queueStartsAtInSeconds) return pointAtDistance(pitLane, waitsAt);

  const firstLap = period.joinsOnLap;
  let lap = firstLap;
  /* Before the call when a car more than a lap down brings it out: it then joins on the track. */
  let lapStartInSeconds = leaderLapStartInSeconds(cars, lap);
  let lapEndInSeconds = leaderLapEndInSeconds(cars, lap);
  while (raceTimeInSeconds >= lapEndInSeconds) {
    lap += 1;
    lapStartInSeconds = lapEndInSeconds;
    lapEndInSeconds = leaderLapEndInSeconds(cars, lap);
  }
  /* Back in the pits, with cars still on their way to the flag. */
  if (lap > period.lastLap || lapEndInSeconds === Infinity) return null;

  const share = (raceTimeInSeconds - lapStartInSeconds) / (lapEndInSeconds - lapStartInSeconds);
  const leaderAlongTrack = share * track.length;
  const alongTrack = leaderAlongTrack + LEAD_DISTANCE;
  if (lap === firstLap && alongTrack < pitExitAlongTrack) {
    const shareToExit = leaderAlongTrack / (pitExitAlongTrack - LEAD_DISTANCE);
    return pointAtDistance(pitLane, waitsAt + shareToExit * (pitLane.length - waitsAt));
  }
  if (lap === period.lastLap && alongTrack > pitEntryAlongTrack) {
    const alongPitLane = Math.min(alongTrack - pitEntryAlongTrack, lineAlongPitLane);
    return pointAtDistance(pitLane, alongPitLane);
  }
  return pointAtDistance(track, alongTrack);
}

/*
 * When the car first in line behind the safety car ends a lap, or would without a stop or a
 * breakdown on it: the safety car keeps its pace, and lets the next in line catch it on the lap
 * after. Infinity when no car ends the lap.
 */
function leaderLapEndInSeconds(cars: readonly CarTimeline[], lap: number): number {
  const startOf = (car: CarTimeline) => leaderLapStartInSeconds([car], lap);
  const [firstToEndIt] = cars
    .filter(({ lineTimesInSeconds }) => lineTimesInSeconds[lap] !== undefined)
    .sort((a, b) => startOf(a) - startOf(b));
  if (!firstToEndIt) return Infinity;
  const { lineTimesInSeconds, inLaps, pitLossesInSeconds } = firstToEndIt;
  const pitLossInSeconds = pitLossesInSeconds[inLaps.indexOf(lap)] ?? 0;
  const lapInSeconds =
    (lineTimesInSeconds[lap] ?? Infinity) - startOf(firstToEndIt) - pitLossInSeconds;
  return leaderLapStartInSeconds(cars, lap) + lapInSeconds;
}

/* When the first car starts a lap. Infinity when none does. */
function leaderLapStartInSeconds(cars: readonly CarTimeline[], lap: number): number {
  return Math.min(...cars.map((car) => lapStartInSeconds(car, lap) ?? Infinity));
}
