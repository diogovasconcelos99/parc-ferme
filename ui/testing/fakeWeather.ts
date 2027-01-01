/** Races with rain in them, built by hand for the weather tests, with a round 100 s a lap. */
import type { RaceState } from '../../engine';
import { car, raceRoundEast } from './fakeRaceState';

export const wetTrack = { wetFrom: 0.25, veryWetFrom: 0.65 };

/** One car alone for as many laps as `wetnessByLap` has, in this weather. */
export function rainyRaceLaps(
  showers: readonly (readonly [startsAtLap: number, endsAtLap: number])[],
  wetnessByLap: readonly number[],
): RaceState[] {
  const laps = wetnessByLap.length;
  const weather: RaceState['weather'] = {
    showers: showers.map(([startsAtLap, endsAtLap]) => ({ startsAtLap, endsAtLap, strength: 1 })),
    wetnessByLap: [...wetnessByLap],
  };
  return Array.from({ length: laps + 1 }, (_, lap) => ({
    ...raceRoundEast(laps)(lap, [car('ana', 0, { raceTimeInSeconds: lap * 100, tyreAge: lap })]),
    weather,
  }));
}
