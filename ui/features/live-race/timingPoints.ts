/**
 * Timing points round the lap, so the live race view moves on more often than once a lap and can
 * show sector times. The engine gives each car's time at every point (`lapTimingPointsOf`); the
 * map and the tower both read them from the timeline, so they agree.
 */
import {
  lapTimingPointsOf,
  TIMING_POINTS_PER_SECTOR,
  timingPointShares,
  type SectorEnds,
} from '../../../engine';
import { momentsOf, type CarTimeline, type RaceTimeline } from './raceTimeline';

/** The timing points round a lap, the line included. */
export const TIMING_POINTS_PER_LAP = TIMING_POINTS_PER_SECTOR * 3;

type TimingBalance = Parameters<typeof lapTimingPointsOf>[3];
type LapTimes = ReturnType<typeof lapTimingPointsOf>;

/*
 * A timeline never changes, and the screen needs the very same object back for it: a new one would
 * restart the race clock's frames.
 */
const cache = new WeakMap<RaceTimeline, RaceTimeline>();

/** A race timeline with `TIMING_POINTS_PER_LAP` points round each lap. */
export function withTimingPoints(
  timeline: RaceTimeline,
  sectorEnds: SectorEnds,
  balance: TimingBalance,
): RaceTimeline {
  const cached = cache.get(timeline);
  if (cached) return cached;
  const lapTimes = timeline.raceStates.slice(1).map((after, index) => {
    const before = timeline.raceStates[index] ?? after;
    return lapTimingPointsOf(before, after, sectorEnds, balance);
  });
  const shares = timingPointShares(sectorEnds);
  const cars = timeline.cars.map((car) => ({
    ...car,
    timingTimesInSeconds: timingTimesOf(car, lapTimes, shares),
  }));
  const timed = {
    ...timeline,
    timingPointsPerLap: TIMING_POINTS_PER_LAP,
    timingPointShares: shares,
    cars,
    momentsInSeconds: momentsOf(cars),
  };
  cache.set(timeline, timed);
  return timed;
}

/* A car's time at every timing point it passes, from the grid. */
function timingTimesOf(
  car: CarTimeline,
  lapTimes: readonly LapTimes[],
  shares: readonly number[],
): number[] {
  const { driverId } = car.entry;
  const times = [car.lineTimesInSeconds[0] ?? 0];
  for (let lap = 1; lap < car.lineTimesInSeconds.length; lap++) {
    times.push(...(lapTimes[lap - 1]?.[driverId] ?? []));
  }
  /*
   * The engine has no times for the lap a car breaks down on: it runs it at an even speed, up to
   * the last point before the line, which it never reaches.
   */
  if (car.retiresAtInSeconds !== null) {
    const lapStart = times.at(-1) ?? 0;
    const lapInSeconds = car.retiresAtInSeconds - lapStart;
    times.push(...shares.slice(0, -1).map((share) => lapStart + lapInSeconds * share));
  }
  return times;
}
