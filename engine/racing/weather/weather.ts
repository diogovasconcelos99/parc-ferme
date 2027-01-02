/**
 * The weather: the showers of a race, and how wet they leave the track on each lap. The whole track
 * is as wet as one value from 0 to 1, which every car gets alike on the same lap. What a wet track
 * costs each tyre is in tyres.ts, and what it does to drivers in errors.ts.
 */
import { floatAtDraw, integerPower, wholeRoot } from '../../shared';
import type { RaceBalance, WeatherBalance } from '../balance';
import {
  firstWeatherDraw,
  MOST_SHOWERS,
  WEATHER_DRAWS_PER_RACE,
  WEATHER_DRAWS_PER_SHOWER,
} from '../raceDraws';
import type { Circuit, RaceWeather, Shower } from '../schema';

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

/** What every team knows of a race's weather before it starts. */
export interface WeatherOutlook {
  /** How wet the track is now, as the cars line up: 0 is dry. */
  readonly wetnessNow: number;
  /** The chance that it rains at some point of the race, from 0 to 1. Rain before it does not count. */
  readonly rainChance: number;
}

/**
 * What every team knows of the weather of `raceWeatherOf`, for the same arguments, before the race
 * starts. It gives away none of what is to come: the chance rests only on the race's own rain chance
 * and on whether the track is wet already.
 */
export function weatherOutlookOf(
  seed: number,
  circuit: Pick<Circuit, 'laps' | 'rainChance'>,
  carCount: number,
  balance: Pick<RaceBalance, 'weather'>,
): WeatherOutlook {
  const wetnessNow = wetnessOnLap(raceWeatherOf(seed, circuit, carCount, balance), 1);
  const chanceRoll = floatAtDraw(seed, firstWeatherDraw(carCount, circuit.laps));
  const showersChance = Math.min(
    1,
    showersChanceOf(chanceRoll, circuit.rainChance, balance.weather),
  );
  return {
    wetnessNow,
    rainChance: chanceOfRainAhead(showersChance, wetnessNow > 0, circuit.laps, balance.weather),
  };
}

/* How many races' showers the chance of rain ahead is counted over: enough to be right to 2%. */
const SAMPLE_RACES = 2000;

/*
 * The chance of rain from the start of a race on, for the chance that it has showers at all. They can
 * be over before the start, and a track that is still dry makes them less likely, so it is counted over
 * races with showers that start as wet or as dry as this one. Their rolls are always the same ones,
 * and no race's own.
 */
function chanceOfRainAhead(
  showersChance: number,
  isWetNow: boolean,
  laps: number,
  balance: WeatherBalance,
): number {
  if (showersChance === 0) return 0;
  let alike = 0;
  let alikeWithRain = 0;
  for (let sample = 0; sample < SAMPLE_RACES; sample++) {
    const showers = showersOf(laps, balance, (draw) => floatAtDraw(sample, draw));
    const wetnessBefore = wetnessBeforeRace(showers, laps, balance);
    const isWetAtStart = wetnessOnNextLap(wetnessBefore, showers, 0, laps, balance) > 0;
    if (isWetAtStart !== isWetNow) continue;
    alike++;
    if (showers.some(({ endsAtLap }) => endsAtLap > 0)) alikeWithRain++;
  }
  /* A wet track has had a shower. A dry one may be in for none. */
  const withoutShowers = isWetNow ? 0 : 1 - showersChance;
  const withShowers = (showersChance * alike) / SAMPLE_RACES;
  const withRain = (showersChance * alikeWithRain) / SAMPLE_RACES;
  return withRain === 0 ? 0 : withRain / (withoutShowers + withShowers);
}

function rainsOn(
  chanceRoll: number,
  rainRoll: number,
  rainChance: number,
  balance: WeatherBalance,
): boolean {
  return rainRoll < showersChanceOf(chanceRoll, rainChance, balance);
}

/*
 * The chance that a race has showers, before, in it or both. Four times a cubed roll is 1 on average:
 * most races are far from rain, and a few are near it.
 */
function showersChanceOf(
  chanceRoll: number,
  rainChance: number,
  { rainChanceMultiplier }: WeatherBalance,
): number {
  return rainChance * rainChanceMultiplier * 4 * integerPower(chanceRoll, 3);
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
  balance: DryingBalance,
): number[] {
  /* Most races are dry: there is nothing to work out. */
  if (showers.length === 0) return new Array<number>(laps).fill(0);
  let wetness = wetnessBeforeRace(showers, laps, balance);
  return Array.from({ length: laps }, (_, lapsBefore) => {
    wetness = wetnessOnNextLap(wetness, showers, lapsBefore, laps, balance);
    return wetness;
  });
}

type DryingBalance = Pick<WeatherBalance, 'soakingShare' | 'dryingPerRace'>;

/* How wet showers from before the race have left the track. */
function wetnessBeforeRace(
  showers: readonly Shower[],
  laps: number,
  { dryingPerRace }: DryingBalance,
): number {
  let wetness = 0;
  for (const { startsAtLap, endsAtLap, strength } of showers) {
    if (startsAtLap >= 0) continue;
    const lapsSinceItStopped = Math.max(0, -endsAtLap);
    wetness = Math.max(wetness, strength - (dryingPerRace / laps) * lapsSinceItStopped);
  }
  return wetness;
}

/* How wet the track is on the lap after `lapsBefore` of them, from how wet it was before that lap. */
function wetnessOnNextLap(
  wetness: number,
  showers: readonly Shower[],
  lapsBefore: number,
  laps: number,
  { soakingShare, dryingPerRace }: DryingBalance,
): number {
  let rain = 0;
  for (const { startsAtLap, endsAtLap, strength } of showers) {
    if (startsAtLap <= lapsBefore && lapsBefore < endsAtLap) rain = Math.max(rain, strength);
  }
  return rain > wetness
    ? wetness + soakingShare * (rain - wetness)
    : Math.max(rain, wetness - dryingPerRace / laps);
}

/** How wet the track is on a lap of the race, from 1: 0 is dry. */
export function wetnessOnLap(
  { wetnessByLap }: Pick<RaceWeather, 'wetnessByLap'>,
  lap: number,
): number {
  return wetnessByLap[lap - 1] ?? 0;
}

/** Whether a race is a wet one: it has a lap on which intermediates are quicker than slicks. */
export function isWetRace(
  { wetnessByLap }: RaceWeather,
  { wetTrack }: Pick<RaceBalance['tyres'], 'wetTrack'>,
): boolean {
  return wetnessByLap.some((wetness) => wetness >= wetTrack.wetFrom);
}
