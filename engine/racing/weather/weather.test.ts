import { describe, expect, it } from 'vitest';
import { fakeBalance } from '../../testing/fakeWorld';
import type { WeatherBalance } from '../balance';
import { floatAtDraw } from '../../shared';
import { firstWeatherDraw, WEATHER_DRAWS } from '../raceDraws';
import type { Shower } from '../schema';
import { isWetRace, weatherOf, weatherOutlookOf, wetnessByLapOf, wetnessOnLap } from './weather';

/* Round values, so that each lap can be worked out by hand: a 10-lap race dries 0.1 a lap. */
const balance: WeatherBalance = {
  rainChanceMultiplier: 1,
  secondShowerChance: 0.5,
  shortestShowerShare: 0.1,
  longestShowerShare: 1.1,
  earliestStartShare: -0.5,
  latestStartShare: 0.5,
  leastStrength: 0.2,
  mostStrength: 1,
  soakingShare: 0.5,
  dryingPerRace: 1,
};
const circuit = { laps: 10, rainChance: 0.5 };

const shower = (startsAtLap: number, endsAtLap: number, strength: number): Shower => ({
  startsAtLap,
  endsAtLap,
  strength,
});

describe('weatherOf', () => {
  /* The rolls in order: rain chance, rain, second shower, then length, start and strength of each. */
  const weatherWith = (rolls: readonly number[], changes: Partial<WeatherBalance> = {}) =>
    weatherOf(circuit, { ...balance, ...changes }, (draw) => rolls[draw] ?? 0);

  it("rains when the roll is under the race's own chance, drawn around the circuit's", () => {
    /* Half of four times a half cubed: 0.25. */
    expect(weatherWith([0.5, 0.24, 0.9]).showers).toHaveLength(1);
    expect(weatherWith([0.5, 0.26, 0.9]).showers).toEqual([]);
  });

  it('never rains with a multiplier of 0, which leaves every lap dry', () => {
    const weather = weatherWith([0.999, 0], { rainChanceMultiplier: 0 });

    expect(weather).toEqual({ showers: [], wetnessByLap: Array(10).fill(0) });
  });

  it("gives a shower its length, start and strength, as shares of the race's laps", () => {
    const [longest] = weatherWith([1, 0, 0.9, 1, 0, 1, 1]).showers;
    const [shortest] = weatherWith([1, 0, 0.9, 0, 1, 0, 0]).showers;

    expect(longest?.startsAtLap).toBeCloseTo(-5);
    expect(longest?.endsAtLap).toBeCloseTo(6);
    expect(longest?.strength).toBeCloseTo(1);
    expect(shortest?.startsAtLap).toBeCloseTo(5);
    expect(shortest?.endsAtLap).toBeCloseTo(6);
    expect(shortest?.strength).toBeCloseTo(0.2);
  });

  it('can have a second shower, and lists the two in the order they start', () => {
    const { showers } = weatherWith([1, 0, 0.4, 0, 1, 0, 0, 0, 0, 0, 0]);

    expect(showers.map(({ startsAtLap }) => startsAtLap)).toEqual([-5, 5]);
  });

  it('asks for no roll past the ones set aside for it', () => {
    const asked: number[] = [];
    weatherOf(circuit, { ...balance, secondShowerChance: 1 }, (draw) => {
      asked.push(draw);
      return draw === 0 ? 0.99 : 0;
    });

    expect(Math.max(...asked)).toBe(WEATHER_DRAWS - 1);
  });
});

describe('wetnessByLapOf', () => {
  const wetness = (...showers: Shower[]) =>
    wetnessByLapOf(showers, 10, balance).map((value) => Number(value.toFixed(3)));

  it('soaks half of the way to the rain on each lap that starts in it, then dries a little', () => {
    expect(wetness(shower(2, 5, 0.8))).toEqual([0, 0, 0.4, 0.6, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2]);
  });

  it('is never wetter than before the rain starts', () => {
    /* It starts during lap 3, which is over dry. */
    expect(wetness(shower(2.5, 20, 0.8)).slice(0, 4)).toEqual([0, 0, 0, 0.4]);
  });

  it('starts as wet as a shower from before the race is strong, less what has dried since', () => {
    expect(wetness(shower(-3, 2, 0.8)).slice(0, 4)).toEqual([0.8, 0.8, 0.7, 0.6]);
    expect(wetness(shower(-5, -2, 0.8)).slice(0, 3)).toEqual([0.5, 0.4, 0.3]);
  });

  it('dries no further than the rain still falling', () => {
    expect(wetness(shower(-3, 1, 0.8), shower(1, 20, 0.6)).slice(0, 5)).toEqual([
      0.8, 0.7, 0.6, 0.6, 0.6,
    ]);
  });

  it('follows the stronger of two showers at once', () => {
    expect(wetness(shower(0, 10, 0.4), shower(0, 10, 0.8))[0]).toBe(0.4);
  });
});

describe('wetnessOnLap', () => {
  it('counts laps from 1', () => {
    const weather = { showers: [], wetnessByLap: [0.1, 0.2] };

    expect([1, 2].map((lap) => wetnessOnLap(weather, lap))).toEqual([0.1, 0.2]);
  });
});

describe('weatherOutlookOf', () => {
  const CAR_COUNT = 2;
  const outlookOf = (seed: number, changes: Partial<WeatherBalance>, rainChance = 1) =>
    weatherOutlookOf(seed, { laps: 10, rainChance }, CAR_COUNT, {
      weather: { ...balance, secondShowerChance: 0, ...changes },
    });
  const startingAt = (share: number) => ({ earliestStartShare: share, latestStartShare: share });
  const seeds = Array.from({ length: 200 }, (_, seed) => seed);
  const showersChanceOf = (seed: number) =>
    Math.min(1, 4 * floatAtDraw(seed, firstWeatherDraw(CAR_COUNT, 10)) ** 3);

  it('expects a dry race with rain turned off', () => {
    expect(outlookOf(1, { rainChanceMultiplier: 0 })).toEqual({ wetnessNow: 0, rainChance: 0 });
  });

  it("gives the race's own chance when every shower is still to come, and never the outcome", () => {
    for (const seed of seeds) {
      const { wetnessNow, rainChance } = outlookOf(seed, startingAt(0.5));
      expect(wetnessNow).toBe(0);
      expect(rainChance).toBeCloseTo(showersChanceOf(seed), 10);
    }
  });

  it('leaves out rain that is over before the start, however wet it left the track', () => {
    const changes = { ...startingAt(-0.2), shortestShowerShare: 0.1, longestShowerShare: 0.1 };
    const outlooks = seeds.map((seed) => outlookOf(seed, changes));

    expect(outlooks.some(({ wetnessNow }) => wetnessNow > 0)).toBe(true);
    expect(outlooks.every(({ rainChance }) => rainChance === 0)).toBe(true);
  });

  it('is sure of rain on a track that only rain still falling can have wet', () => {
    const changes = { ...startingAt(-0.1), shortestShowerShare: 0.5, longestShowerShare: 0.5 };
    const wet = seeds
      .map((seed) => outlookOf(seed, changes, 0.5))
      .filter(({ wetnessNow }) => wetnessNow > 0);

    expect(wet.length).toBeGreaterThan(0);
    expect(wet.every(({ rainChance }) => rainChance === 1)).toBe(true);
  });
});

describe('isWetRace', () => {
  const isWet = (...wetnessByLap: number[]) =>
    isWetRace({ showers: [], wetnessByLap }, fakeBalance.tyres);

  it('takes one lap wet enough for intermediates', () => {
    expect(isWet(0, 0.25, 0)).toBe(true);
    expect(isWet(0, 0.24, 0)).toBe(false);
  });
});
