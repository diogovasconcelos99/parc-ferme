/**
 * Which lap a pit call made now is for. The engine works a lap out before it is shown, so a call
 * for the lap the player's car is on works that lap out again with it, which only makes sense
 * until the car reaches the pit entry: until then a call is for this lap, after it for the next.
 */
import { pitEntryAtInSeconds } from './carPlaces';
import type { CircuitPaths } from './circuitPaths';
import { raceAt, type RaceTimeline } from './raceTimeline';

/**
 * The lap a call made at `raceTimeInSeconds` is for: the lap the player's car is on until it
 * reaches the pit entry, the next one after. Null once the car has broken down or taken the flag,
 * or when that lap is the last, where no stop can be made.
 */
export function callLapAt(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  playerDriverId: string,
  raceTimeInSeconds: number,
): number | null {
  const player = raceAt(timeline, raceTimeInSeconds).running.find(
    ({ car }) => car.entry.driverId === playerDriverId,
  );
  if (!player) return null;
  const lap = player.lapsCompleted + 1;
  const entryInSeconds = pitEntryAtInSeconds(timeline, paths, player.car, lap);
  const callLap = entryInSeconds !== null && raceTimeInSeconds >= entryInSeconds ? lap + 1 : lap;
  return callLap < timeline.laps ? callLap : null;
}

/**
 * Every time the player's car reaches the pit entry, in seconds, in order: the moments the lap a
 * call is for moves on, besides the line.
 */
export function playerPitEntriesInSeconds(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  playerDriverId: string,
): number[] {
  const car = timeline.cars.find(({ entry }) => entry.driverId === playerDriverId);
  if (!car) return [];
  const entries: number[] = [];
  for (let lap = 1; lap < car.lineTimesInSeconds.length; lap++) {
    const entryInSeconds = pitEntryAtInSeconds(timeline, paths, car, lap);
    if (entryInSeconds !== null) entries.push(entryInSeconds);
  }
  return entries;
}
