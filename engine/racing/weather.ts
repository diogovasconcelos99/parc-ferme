/**
 * The weather: the showers of a race, and how wet they leave the track on each lap. The whole track
 * is as wet as one value from 0 to 1, which every car gets alike on the same lap. What a wet track
 * costs each tyre is in tyres.ts, and what it does to drivers in errors.ts.
 */
import { floatAtDraw, integerPower, wholeRoot } from '../shared';
import type { RaceBalance, WeatherBalance } from './balance';
import {
  firstWeatherDraw,
  MOST_SHOWERS,
  WEATHER_DRAWS_PER_RACE,
  WEATHER_DRAWS_PER_SHOWER,
} from './raceDraws';
import type { Circuit, RaceWeather, Shower } from './schema';

/**
 * The weather a race will have, known from its seed before the race exists. Its rolls come after
 * every roll of its laps, so that rain never moves another one.
 */
export function raceWeatherOf(
  seed: number,
  circuit: Pick<Circuit, 'laps' | 'rainChance'>,
  carCount: number,
  { weather }: Pick<RaceBalance, 'weather'>,
): RaceWeather {
  const firstDraw = firstWeatherDraw(carCount, circuit.laps);
  return weatherOf(circuit, weather, (draw) => floatAtDraw(seed, firstDraw + draw));
}

/**
 * A race's weather, from its rolls: `rollOf` gives roll number `draw`, from 0 up to
 * `WEATHER_DRAWS`, each uniform in [0, 1).
 */
export function weatherOf(
  { laps, rainChance }: Pick<Circuit, 'laps' | 'rainChance'>,
  balance: WeatherBalance,
  rollOf: (draw: number) => number,
): RaceWeather {
  const showers = rainsOn(rollOf(0), rollOf(1), rainChance, balance)
    ? showersOf(laps, balance, rollOf)
    : [];
  return { showers, wetnessByLap: wetnessByLapOf(showers, laps, balance) };
}

/* Four times a cubed roll is 1 on average: most races are far from rain, and a few are near it. */
function rainsOn(
  chanceRoll: number,
  rainRoll: number,
  rainChance: number,
  { rainChanceMultiplier }: WeatherBalance,
): boolean {
  const chanceInThisRace = rainChance * rainChanceMultiplier * 4 * integerPower(chanceRoll, 3);
  return rainRoll < chanceInThisRace;
}

/* The showers of a race it rains in, in the order they start. */
function showersOf(
  laps: number,
  balance: WeatherBalance,
  rollOf: (draw: number) => number,
): Shower[] {
  const between = (least: number, most: number, share: number) => least + (most - least) * share;
  const count = rollOf(2) < balance.secondShowerChance ? MOST_SHOWERS : 1;
  return Array.from({ length: count }, (_, index): Shower => {
    const firstDraw = WEATHER_DRAWS_PER_RACE + index * WEATHER_DRAWS_PER_SHOWER;
    const startsAtLap =
      laps * between(balance.earliestStartShare, balance.latestStartShare, rollOf(firstDraw + 1));
    /* The roll to the power 1.8, so that long showers are rarer than short ones. */
    const lengthShare = wholeRoot(integerPower(rollOf(firstDraw), 9), 5);
    return {
      startsAtLap,
      endsAtLap:
        startsAtLap +
        laps * between(balance.shortestShowerShare, balance.longestShowerShare, lengthShare),
      strength: between(
        balance.leastStrength,
        balance.mostStrength,
        rollOf(firstDraw + 2) * Math.sqrt(rollOf(firstDraw + 3)),
      ),
    };
  }).sort((a, b) => a.startsAtLap - b.startsAtLap);
}

/**
 * How wet showers leave the track on each lap of a race, lap 1 first. On a lap that starts in rain
 * stronger than the track is wet, the track soaks a share of the way up to it; otherwise it dries a
 * little, though never below the rain. A shower from before the race has already left the track as
 * wet as it is strong, less what has dried since it stopped.
 */
export function wetnessByLapOf(
  showers: readonly Shower[],
  laps: number,
  { soakingShare, dryingPerRace }: Pick<WeatherBalance, 'soakingShare' | 'dryingPerRace'>,
): number[] {
  const dryingPerLap = dryingPerRace / laps;
  let wetness = 0;
  for (const { startsAtLap, endsAtLap, strength } of showers) {
    if (startsAtLap >= 0) continue;
    const lapsSinceItStopped = Math.max(0, -endsAtLap);
    wetness = Math.max(wetness, strength - dryingPerLap * lapsSinceItStopped);
  }
  return Array.from({ length: laps }, (_, lapsBefore) => {
    let rain = 0;
    for (const { startsAtLap, endsAtLap, strength } of showers) {
      if (startsAtLap <= lapsBefore && lapsBefore < endsAtLap) rain = Math.max(rain, strength);
    }
    wetness =
      rain > wetness
        ? wetness + soakingShare * (rain - wetness)
        : Math.max(rain, wetness - dryingPerLap);
    return wetness;
  });
}

/** How wet the track is on a lap of the race, from 1: 0 is dry. */
export function wetnessOnLap({ wetnessByLap }: RaceWeather, lap: number): number {
  return wetnessByLap[lap - 1] ?? 0;
}

/** Whether a race is a wet one: it has a lap on which intermediates are quicker than slicks. */
export function isWetRace(
  { wetnessByLap }: RaceWeather,
  { wetTrack }: Pick<RaceBalance['tyres'], 'wetTrack'>,
): boolean {
  return wetnessByLap.some((wetness) => wetness >= wetTrack.wetFrom);
}
