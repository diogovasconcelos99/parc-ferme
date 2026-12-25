/**
 * Timing points round the lap, so the live race view moves on more often than once a lap. The
 * engine only knows when each car crosses the line, so the time at every other point is an
 * estimate, taken from the way the circuit map moves the car: the map and the tower agree.
 */
import type { CircuitOutline } from '../../../engine';
import { trackPointAtInSeconds } from './carPlaces';
import { circuitPathsOf, type CircuitPaths } from './circuitPaths';
import { momentsOf, type CarTimeline, type RaceTimeline } from './raceTimeline';

/** The timing points round a lap, the line included. */
export const TIMING_POINTS_PER_LAP = 10;

/*
 * A timeline never changes, and the screen needs the very same object back for it: a new one would
 * restart the race clock's frames.
 */
const cache = new WeakMap<RaceTimeline, RaceTimeline>();

/**
 * A race timeline with `TIMING_POINTS_PER_LAP` points round each lap, evenly spaced along the
 * track. The times at the line, and so the finish, stay as they were.
 */
export function withTimingPoints(timeline: RaceTimeline, outline: CircuitOutline): RaceTimeline {
  const cached = cache.get(timeline);
  if (cached) return cached;
  const paths = circuitPathsOf(outline);
  const cars = timeline.cars.map((car) => ({
    ...car,
    timingTimesInSeconds: timingTimesOf(timeline, paths, car),
  }));
  const timed = {
    ...timeline,
    timingPointsPerLap: TIMING_POINTS_PER_LAP,
    cars,
    momentsInSeconds: momentsOf(cars),
  };
  cache.set(timeline, timed);
  return timed;
}

/* A car's time at every timing point it passes, from the grid. */
function timingTimesOf(timeline: RaceTimeline, paths: CircuitPaths, car: CarTimeline): number[] {
  const times = [car.lineTimesInSeconds[0] ?? 0];
  for (let lap = 1; lap <= (car.retiredOnLap ?? timeline.laps); lap++) {
    for (let point = 1; point < TIMING_POINTS_PER_LAP; point++) {
      const alongTrack = (point / TIMING_POINTS_PER_LAP) * paths.track.length;
      const time = trackPointAtInSeconds(timeline, paths, car, lap, alongTrack);
      if (time !== null) times.push(time);
    }
    /* A car that breaks down on this lap never reaches the line. */
    const lineTime = car.lineTimesInSeconds[lap];
    if (lineTime !== undefined) times.push(lineTime);
  }
  return times;
}
