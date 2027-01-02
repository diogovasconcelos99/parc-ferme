/**
 * What the weather does over a race: when its track is wet, how many laps cars run on the wrong kind
 * of tyre for it, and how often they stop.
 */
import type { World } from '../engine';
import { currentCompound, pitStopsOf, wetnessOnLap, type RaceState } from '../engine/racing';

export interface WeatherOutcomes {
  /** Whether the track is wet on lap 1, and on every lap: wet enough for intermediates. */
  readonly startsWet: boolean;
  readonly isWetThroughout: boolean;
  /** Laps the running cars did on tyres for a drier track, and for a wetter one, than it was. */
  readonly tooDryCarLaps: number;
  readonly tooWetCarLaps: number;
  /** Pit stops made, by every car. */
  readonly stops: number;
}

/** The weather of a race and what cars raced it on. `laps[i]` is the race after i laps. */
export function weatherOutcomesOf(
  laps: readonly RaceState[],
  { wetFrom, veryWetFrom }: World['balance']['tyres']['wetTrack'],
): WeatherOutcomes {
  let wetLaps = 0;
  let tooDryCarLaps = 0;
  let tooWetCarLaps = 0;
  /* The tyres a car starts a lap on are the ones it runs it on. */
  const starts = laps.slice(0, -1);
  for (const [lapsBefore, race] of starts.entries()) {
    const wetness = wetnessOnLap(race.weather, lapsBefore + 1);
    if (wetness >= wetFrom) wetLaps += 1;
    /* A lapped car finishes on fewer laps than the race. */
    const finishedEarly = new Set(
      (laps[lapsBefore + 1]?.cars ?? [])
        .filter((car) => car.retiredOnLap === null && car.lapsCompleted <= lapsBefore)
        .map((car) => car.entry.driverId),
    );
    for (const car of race.cars) {
      if (car.retiredOnLap !== null || finishedEarly.has(car.entry.driverId)) continue;
      const compound = currentCompound(car);
      if (compound === 'wet') tooWetCarLaps += wetness < veryWetFrom ? 1 : 0;
      else if (compound === 'intermediate') {
        tooWetCarLaps += wetness < wetFrom ? 1 : 0;
        tooDryCarLaps += wetness >= veryWetFrom ? 1 : 0;
      } else tooDryCarLaps += wetness >= wetFrom ? 1 : 0;
    }
  }
  const [start] = laps;
  return {
    startsWet: start !== undefined && wetnessOnLap(start.weather, 1) >= wetFrom,
    isWetThroughout: starts.length > 0 && wetLaps === starts.length,
    tooDryCarLaps,
    tooWetCarLaps,
    stops: (laps.at(-1)?.cars ?? []).reduce(
      (total, car) => total + pitStopsOf(car.stopsMade).length,
      0,
    ),
  };
}
