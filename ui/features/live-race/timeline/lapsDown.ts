/** The laps each car is down on the leader at a moment of the race, and the laps that leaves it to run. */
import { stintsOf, type Stint, type Strategy } from '../../../../engine';
import { hasTakenFlag, type RaceMoment, type RaceTimeline } from './raceTimeline';

type Runner = RaceMoment['running'][number];

/**
 * How many laps down on the first of them each running car is, in race order: the whole laps the leader
 * was ahead by as the car passed its last timing point, or, once it has taken the flag, those it
 * finished short.
 */
export function lapsDownOf(
  { timingPointsPerLap }: Pick<RaceTimeline, 'timingPointsPerLap'>,
  running: readonly Runner[],
): readonly number[] {
  const [leader] = running;
  let lapsDownAhead = 0;
  return running.map((runner) => {
    /* A car is never fewer laps down than the one ahead of it, whose last timing point is later. */
    lapsDownAhead = Math.max(lapsDownAhead, leader ? lapsBehind(leader, runner) : 0);
    return lapsDownAhead;
  });

  function lapsBehind(first: Runner, runner: Runner): number {
    if (hasTakenFlag(runner)) return first.lapsCompleted - runner.lapsCompleted;
    const { timingTimesInSeconds } = first.car;
    const passedAtInSeconds = runner.car.timingTimesInSeconds[runner.pointsPassed] ?? 0;
    const wasAheadBy = (laps: number) =>
      (timingTimesInSeconds[runner.pointsPassed + laps * timingPointsPerLap] ?? Infinity) <=
      passedAtInSeconds;
    let laps = 0;
    while (wasAheadBy(laps + 1)) laps += 1;
    return laps;
  }
}

/** The last lap a driver's car runs as things stand: the race's last, less the laps it is down. */
export function finalLapOf(
  timeline: Pick<RaceTimeline, 'timingPointsPerLap' | 'laps'>,
  running: readonly Runner[],
  driverId: string,
): number {
  const index = running.findIndex(({ car }) => car.entry.driverId === driverId);
  return timeline.laps - (lapsDownOf(timeline, running)[index] ?? 0);
}

/** A race on a plan as stints, up to the car's last lap: a stop planned for after it is never made. */
export function stintsToFlag({ startingCompound, stops }: Strategy, lastLap: number): Stint[] {
  return stintsOf({ startingCompound, stops: stops.filter(({ lap }) => lap <= lastLap) }, lastLap);
}
