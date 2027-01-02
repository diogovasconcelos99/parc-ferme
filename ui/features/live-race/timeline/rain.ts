/** The rain in a race's forecast: when it falls, and the events that tell the player it has started. */
import { forecastOf, wetnessOnLap, type Forecast } from '../../../../engine';
import {
  isWetter,
  trackConditionOf,
  type TrackCondition,
  type WetTrack,
} from '../../../shared/trackCondition';
import type { RaceTimeline } from './raceTimeline';
import { lapEndInSeconds } from './safetyCarPeriods';

/** Rain without a break, in laps from the start of the race, fractions of a lap included. */
export interface RainSpell {
  /** 0 for rain that was falling before the race. */
  readonly startsAtLap: number;
  /** The race's laps for rain that lasts to the flag. */
  readonly endsAtLap: number;
  /** How wet it makes the track if it lasts long enough, from 0 to 1: its strongest shower's. */
  readonly strength: number;
}

/** Rain starting during the race. */
export interface RainEvent {
  readonly id: string;
  /** The last lap it rains on, or null when it lasts to the flag. */
  readonly rainsUntilLap: number | null;
  /** How strong the rain is at its strongest, from 0 to 1. */
  readonly strength: number;
  /**
   * The laps from which that rain has the track wet, and then very wet, where it was not already.
   * None when the rain is too light for either, or when the track is as wet as it gets.
   */
  readonly wetFrom: readonly { readonly condition: TrackCondition; readonly lap: number }[];
  /** The rain leaves the track no more than damp. */
  readonly staysDamp: boolean;
  /** The lap the leader is on when it starts. */
  readonly lap: number;
  readonly timeInSeconds: number;
}

/** The forecast for the race on a timeline. */
export function raceForecastOf({ raceStates }: Pick<RaceTimeline, 'raceStates'>): Forecast {
  const weather = raceStates[0]?.weather;
  return weather ? forecastOf(weather) : { showers: [], wetnessByLap: [] };
}

/** When it rains during a race of `laps` laps, in order, with showers that overlap as one. */
export function rainSpellsOf({ showers }: Forecast, laps: number): readonly RainSpell[] {
  const spells: RainSpell[] = [];
  for (const shower of showers) {
    const startsAtLap = Math.max(0, shower.startsAtLap);
    const endsAtLap = Math.min(laps, shower.endsAtLap);
    if (endsAtLap <= startsAtLap) continue;
    const last = spells.at(-1);
    if (last && startsAtLap <= last.endsAtLap) {
      spells[spells.length - 1] = {
        ...last,
        endsAtLap: Math.max(last.endsAtLap, endsAtLap),
        strength: Math.max(last.strength, shower.strength),
      };
    } else {
      spells.push({ startsAtLap, endsAtLap, strength: shower.strength });
    }
  }
  return spells;
}

/** The lap a spell starts on and the last one it rains on, both counted from 1. */
export function rainyLapsOf({ startsAtLap, endsAtLap }: RainSpell): {
  readonly first: number;
  readonly last: number;
} {
  return { first: Math.floor(startsAtLap) + 1, last: Math.ceil(endsAtLap) };
}

/**
 * Every time it starts to rain during the race, in order, as far into the leader's lap as the
 * forecast has it. Rain from before the race is not told, nor any after the last car has retired.
 */
export function rainEventsOf(timeline: RaceTimeline, wetTrack: WetTrack): readonly RainEvent[] {
  const { laps, raceStates, lapEndStates } = timeline;
  const forecast = raceForecastOf(timeline);
  return rainSpellsOf(forecast, laps).flatMap((spell) => {
    const { first, last } = rainyLapsOf(spell);
    const lapStart = lapEndInSeconds(raceStates, first - 1);
    const lapEnd = lapEndInSeconds(lapEndStates, first);
    if (spell.startsAtLap === 0 || lapStart === null || lapEnd === null) return [];

    let wettest = trackConditionOf(wetnessOnLap(forecast, first), wetTrack);
    const wetFrom: { condition: TrackCondition; lap: number }[] = [];
    for (let lap = first + 1; lap <= last; lap++) {
      const condition = trackConditionOf(wetnessOnLap(forecast, lap), wetTrack);
      if (!isWetter(condition, wettest)) continue;
      wettest = condition;
      if (condition !== 'damp') wetFrom.push({ condition, lap });
    }
    return {
      id: `rain-${first}`,
      rainsUntilLap: spell.endsAtLap === laps ? null : last,
      strength: spell.strength,
      wetFrom,
      staysDamp: !isWetter(wettest, 'damp'),
      lap: first,
      timeInSeconds: lapStart + (spell.startsAtLap - (first - 1)) * (lapEnd - lapStart),
    };
  });
}
