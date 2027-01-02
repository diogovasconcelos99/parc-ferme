/*
 * The live race against the engine, in races stopped by red flags: the cars come in at the times the
 * race has for them and start again in its order, and nobody is seen doing anything in between.
 */
import { describe, expect, it } from 'vitest';
import { circuitOutlineOf, type World } from '../engine';
import { aiStrategies, createRace, lapsToFlag } from '../engine/racing';
import { seasonRaces } from '../scripts/seasonRaces';
import { carPlacesAt, pitStaysOf } from '../ui/features/live-race/circuit-map/carPlaces';
import { circuitPathsOf } from '../ui/features/live-race/circuit-map/circuitPaths';
import { raceEventsOf } from '../ui/features/live-race/toasts/raceEvents';
import { lapTimesInMilliseconds } from '../ui/features/live-race/timeline/fastestLaps';
import { raceAt, raceTimelineOf } from '../ui/features/live-race/timeline/raceTimeline';
import { everyCarInAtInSeconds } from '../ui/features/live-race/timeline/redFlagPeriods';
import { withTimingPoints } from '../ui/features/live-race/timeline/timingPoints';
import { worldOfManyCrashes, worldOfRedFlags } from './worldsOfRedFlags';

const timelinesOf = (world: World) =>
  [...seasonRaces(world, 1, 1, { checkPlayerPlan: false })].flatMap(({ raceInput }) => {
    const { balance, circuit } = raceInput;
    const grid = createRace({ ...raceInput, strategies: aiStrategies(raceInput) });
    const laps = [grid, ...lapsToFlag(grid, balance).filter((state) => state.lapsCompleted > 0)];
    if (laps.at(-1)?.redFlags.length === 0) return [];
    const outline = circuitOutlineOf(circuit.id);
    const timeline = withTimingPoints(raceTimelineOf(laps), outline.sectorEnds, balance);
    return { timeline, paths: circuitPathsOf(outline), balance };
  });

describe.each([
  ['a red flag for every crash', worldOfRedFlags()],
  ['many crashes', worldOfManyCrashes()],
])('the live race of a season with %s', (_name, world) => {
  const races = timelinesOf(world);
  const stoppages = races.flatMap(({ timeline, paths }) =>
    timeline.redFlagPeriods.map((redFlag) => ({ timeline, paths, redFlag })),
  );

  it('has races to check', () => {
    expect(stoppages.length).toBeGreaterThan(5);
  });

  it('brings the cars in at their times, and starts them again in the order of the race', () => {
    for (const { timeline, redFlag } of stoppages) {
      const { stoppedAfterLap, arrivalTimesInSeconds, restartsAtInSeconds } = redFlag;
      for (const { entry, lineTimesInSeconds } of timeline.cars) {
        const arrival = arrivalTimesInSeconds[entry.driverId];
        if (arrival !== undefined) expect(lineTimesInSeconds[stoppedAfterLap]).toBe(arrival);
      }
      const shown = raceAt(timeline, restartsAtInSeconds).running;
      const raced = timeline.raceStates[stoppedAfterLap]?.cars.filter(
        ({ entry }) => arrivalTimesInSeconds[entry.driverId] !== undefined,
      );
      expect(shown.map(({ car }) => car.entry.driverId)).toEqual(
        raced?.map(({ entry }) => entry.driverId),
      );
      expect(shown.every(({ lapsCompleted }) => lapsCompleted === stoppedAfterLap)).toBe(true);
    }
  });

  it('never has a car go back in time, nor a lap count the wait', () => {
    for (const { timeline } of races) {
      for (const car of timeline.cars) {
        const { timingTimesInSeconds } = car;
        expect(timingTimesInSeconds).toEqual([...timingTimesInSeconds].sort((a, b) => a - b));
        for (const lapTime of lapTimesInMilliseconds(car, car.lapStates.length - 1)) {
          expect(lapTime).toBeGreaterThan(0);
        }
      }
    }
  });

  it('empties the map as the cars come in, and has them all on the grid at the restart', () => {
    for (const { timeline, paths, redFlag } of stoppages) {
      const { calledAtInSeconds, restartsAtInSeconds, arrivalTimesInSeconds } = redFlag;
      const dotsAt = (seconds: number) => carPlacesAt(timeline, paths, seconds, '');
      const arrivals = Object.values(arrivalTimesInSeconds);
      const step = (restartsAtInSeconds - calledAtInSeconds) / 12;
      for (let at = calledAtInSeconds; at < everyCarInAtInSeconds(redFlag); at += step) {
        const stillOut =
          raceAt(timeline, at).running.length - arrivals.filter((t) => t <= at).length;
        expect(dotsAt(at)).toHaveLength(stillOut);
      }
      expect(dotsAt(everyCarInAtInSeconds(redFlag))).toHaveLength(0);
      const grid = dotsAt(restartsAtInSeconds);
      expect(grid).toHaveLength(arrivals.length);
      expect(grid.every(({ inPitLane }) => !inPitLane)).toBe(true);
    }
  });

  it('has every car in the pit lane by the restart, and none boxing until then', () => {
    for (const { timeline, paths, redFlag } of stoppages) {
      const { restartsAtInSeconds, arrivalTimesInSeconds } = redFlag;
      const stays = pitStaysOf(timeline, paths).filter(
        ({ fromInSeconds, toInSeconds }) =>
          fromInSeconds < restartsAtInSeconds && toInSeconds >= restartsAtInSeconds,
      );
      expect(stays.every(({ reason }) => reason === 'red-flag')).toBe(true);
      expect(stays).toHaveLength(Object.keys(arrivalTimesInSeconds).length);
    }
  });

  it('tells of nothing but incidents, rain and penalties from the call to the restart', () => {
    for (const { timeline, balance } of races) {
      const events = raceEventsOf(timeline, balance.tyres.wetTrack);
      for (const { calledAtInSeconds, restartsAtInSeconds } of timeline.redFlagPeriods) {
        const during = events.filter(
          ({ timeInSeconds }) =>
            timeInSeconds > calledAtInSeconds && timeInSeconds < restartsAtInSeconds,
        );
        for (const event of during) {
          expect(event).not.toHaveProperty('safetyCar');
          expect(event).not.toHaveProperty('lappedDriverId');
          expect(event).not.toHaveProperty('lapTimeInMilliseconds');
        }
      }
    }
  });
});

it('covers a red flag that takes over from a safety car', () => {
  const takenOver = timelinesOf(worldOfManyCrashes()).flatMap(({ timeline }) =>
    timeline.safetyCarPeriods.filter(({ endsInRedFlag }) => endsInRedFlag),
  );

  expect(takenOver.length).toBeGreaterThan(0);
});
