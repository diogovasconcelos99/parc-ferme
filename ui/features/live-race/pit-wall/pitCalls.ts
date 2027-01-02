/**
 * Which lap a pit call made now is for. The engine works a lap out before it is shown, so a call
 * for the lap the player's car is on works that lap out again with it, which only makes sense
 * until the car reaches the pit entry: until then a call is for this lap, after it for the next.
 * With the safety car out, the first call takes the place of what the player's team would do.
 */
import type { RaceCall } from '../../../../engine';
import { pitEntryAtInSeconds } from '../circuit-map/carPlaces';
import type { CircuitPaths } from '../circuit-map/circuitPaths';
import { finalLapOf } from '../timeline/lapsDown';
import { raceAt, type RaceTimeline } from '../timeline/raceTimeline';
import { redFlagAt } from '../timeline/redFlagPeriods';
import { safetyCarAt } from '../timeline/safetyCarPeriods';

/** What a call made now is for: all of it but the player's choice. */
export type CallSlot = Pick<RaceCall, 'lap' | 'safetyCarCalledOnLap'>;

/**
 * What a call made at `raceTimeInSeconds` is for: the lap the player's car is on until it
 * reaches the pit entry, the next one after. From the moment the safety car is called until the car
 * next reaches the pit entry, it is about the safety car, on the very lap its team weighs a stop on.
 * Null once the car has broken down or taken the flag, or when that lap is its last as things stand,
 * where no stop can be made: a lapped car runs fewer than the race. Null too from a red flag to the
 * restart, as nobody boxes until then.
 */
export function nextCallAt(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  playerDriverId: string,
  raceTimeInSeconds: number,
): CallSlot | null {
  if (redFlagAt(timeline.redFlagPeriods, raceTimeInSeconds)) return null;
  const { running } = raceAt(timeline, raceTimeInSeconds);
  const player = running.find(({ car }) => car.entry.driverId === playerDriverId);
  if (!player) return null;
  const lap = player.lapsCompleted + 1;
  const entryInSeconds = pitEntryAtInSeconds(timeline, paths, player.car, lap);
  const nextLapToBox =
    entryInSeconds !== null && raceTimeInSeconds >= entryInSeconds ? lap + 1 : lap;
  const safetyCar = safetyCarAt(timeline.safetyCarPeriods, raceTimeInSeconds);
  const teamsLap = safetyCar?.firstPitEntryLaps[playerDriverId] ?? 0;
  const callLap = Math.max(nextLapToBox, teamsLap);
  if (callLap >= finalLapOf(timeline, running, playerDriverId)) return null;
  return {
    lap: callLap,
    safetyCarCalledOnLap: safetyCar && callLap === teamsLap ? safetyCar.calledOnLap : null,
  };
}

/**
 * When something leaves the player a choice to make, in seconds, in order: the safety car comes out,
 * their car is damaged and boxing at once would help, or it starts a lap their team would box on for
 * the weather. None once their car is out of the race, or with no lap left to stop on.
 */
export function pitChoicesInSeconds(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  playerDriverId: string,
): number[] {
  const calls = timeline.safetyCarPeriods.map(({ calledAtInSeconds }) => calledAtInSeconds);
  const damages = timeline.damages
    .filter(({ driverId, isWorthBoxingFor }) => driverId === playerDriverId && isWorthBoxingFor)
    .map(({ timeInSeconds }) => timeInSeconds);
  const forWeather = timeline.weatherCalls
    .filter(({ isAsked }) => isAsked)
    .map(({ timeInSeconds }) => timeInSeconds);
  return [...calls, ...damages, ...forWeather]
    .filter((seconds) => nextCallAt(timeline, paths, playerDriverId, seconds) !== null)
    .sort((a, b) => a - b);
}

/**
 * When the race slows down for the player to follow, in seconds, in order: at each choice they have to
 * make, and as a red flag stops the race while their car is running.
 */
export function slowDownsInSeconds(
  timeline: RaceTimeline,
  paths: CircuitPaths,
  playerDriverId: string,
): number[] {
  const redFlags = timeline.redFlagPeriods
    .map(({ calledAtInSeconds }) => calledAtInSeconds)
    .filter((seconds) =>
      raceAt(timeline, seconds).running.some(({ car }) => car.entry.driverId === playerDriverId),
    );
  return [...pitChoicesInSeconds(timeline, paths, playerDriverId), ...redFlags].sort(
    (a, b) => a - b,
  );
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
