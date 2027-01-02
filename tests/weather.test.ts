/**
 * The weather of the seed world: how often it is wet against how often the game is meant to be, and how
 * the teams race it.
 */
import { describe, expect, it } from 'vitest';
import { createRng, loadSeedWorld, SEED_YEAR, type RaceState } from '../engine';
import {
  aiStrategies,
  breaksPitRules,
  createRace,
  currentCompound,
  isChangeForWeather,
  playerRaceOf,
  lapsToFlag,
  playRace,
  raceResultOf,
  raceWeatherOf,
  runRace,
  runToFlag,
  weatherOutlookOf,
  wetnessOnLap,
  withWeatherPlan,
  type RaceCall,
} from '../engine/racing';
import { createSeason } from '../engine/season';
import { LONG_TEST_TIMEOUT_MS } from './timeouts';

const SEASONS = 4000;
const CAR_COUNT = 22;

describe('weather on the seed calendar', () => {
  it('gives about as many wet races, and as wet, as the game is meant to have', () => {
    const { circuits, balance } = loadSeedWorld();
    const { weather } = balance;
    const { wetFrom } = balance.tyres.wetTrack;
    let wet = 0;
    let startWet = 0;
    let wetThroughout = 0;
    for (let season = 0; season < SEASONS; season++) {
      for (const [round, circuit] of circuits.entries()) {
        const seed = season * circuits.length + round;
        const { wetnessByLap } = raceWeatherOf(seed, circuit, CAR_COUNT, { weather });
        const isWet = wetnessByLap.map((wetness) => wetness >= wetFrom);
        if (!isWet.includes(true)) continue;
        wet++;
        if (isWet[0]) startWet++;
        if (!isWet.includes(false)) wetThroughout++;
      }
    }

    expect(Math.abs(wet / SEASONS - 5)).toBeLessThan(0.25);
    expect(Math.abs(startWet / wet - 0.4)).toBeLessThan(0.03);
    expect(Math.abs(wetThroughout / wet - 0.175)).toBeLessThan(0.02);
  });
});

describe('the chance of rain before a race', () => {
  it(
    'is as often right as it says, on a dry and on a wet track',
    () => {
      const { circuits, balance } = loadSeedWorld();
      const { weather } = balance;
      const [rainiest] = [...circuits].sort((a, b) => b.rainChance - a.rainChance);
      if (!rainiest) throw new Error('The seed world has no circuits');
      const races = Array.from({ length: 6000 }, (_, seed) => {
        const outlook = weatherOutlookOf(seed, rainiest, CAR_COUNT, { weather });
        const { showers } = raceWeatherOf(seed, rainiest, CAR_COUNT, { weather });
        return { ...outlook, rains: showers.some(({ endsAtLap }) => endsAtLap > 0) };
      });
      const expectRight = (alike: typeof races) => {
        const expected = alike.reduce((total, { rainChance }) => total + rainChance, 0);
        const rained = alike.filter(({ rains }) => rains).length;
        expect(alike.length).toBeGreaterThan(300);
        expect(Math.abs(expected - rained) / alike.length).toBeLessThan(0.05);
      };

      expectRight(races.filter(({ wetnessNow }) => wetnessNow > 0));
      const dry = races.filter(({ wetnessNow }) => wetnessNow === 0);
      expectRight(dry.filter(({ rainChance }) => rainChance < 0.4));
      expectRight(dry.filter(({ rainChance }) => rainChance >= 0.4));
    },
    LONG_TEST_TIMEOUT_MS,
  );
});

describe('a heavy shower in a race that starts dry', () => {
  it(
    'has most cars take intermediates before full wets, if they take those at all',
    () => {
      const world = loadSeedWorld();
      const { circuits, balance } = world;
      const { entries: grid, form, ratings } = createSeason(world, SEED_YEAR, createRng(1)).season;
      const { wetFrom, veryWetFrom } = balance.tyres.wetTrack;
      let races = 0;
      let toIntermediates = 0;
      let toFullWets = 0;
      for (let seed = 0; seed < 300 * circuits.length; seed++) {
        const circuit = circuits[seed % circuits.length];
        if (!circuit) throw new Error('The seed world has no circuits');
        const { wetnessByLap } = raceWeatherOf(seed, circuit, grid.length, balance);
        const startsWet = (wetnessByLap[0] ?? 0) >= wetFrom;
        if (startsWet || !wetnessByLap.some((wetness) => wetness >= veryWetFrom)) continue;
        races++;
        const strategies = aiStrategies({ seed, circuit, grid, balance });
        const race = createRace({ seed, circuit, grid, strategies, balance, form, ratings });
        for (const { startingCompound, stopsMade } of runToFlag(race, balance).cars) {
          if (startingCompound === 'intermediate' || startingCompound === 'wet') continue;
          const firstRainTyre = stopsMade.find(
            ({ compound }) => compound === 'intermediate' || compound === 'wet',
          )?.compound;
          if (firstRainTyre === 'intermediate') toIntermediates++;
          if (firstRainTyre === 'wet') toFullWets++;
        }
      }

      expect(races).toBeGreaterThan(60);
      expect(toFullWets / (toIntermediates + toFullWets)).toBeLessThan(0.25);
    },
    LONG_TEST_TIMEOUT_MS,
  );
});

describe('wet races on the seed calendar', () => {
  const world = loadSeedWorld();
  const { balance } = world;
  const { entries: grid, form, ratings } = createSeason(world, SEED_YEAR, createRng(1)).season;
  const { wetFrom, veryWetFrom } = balance.tyres.wetTrack;
  /* The wet races of eight rounds of the calendar, on their grids. */
  const wetRaces = Array.from({ length: 8 }, (_, seed) => seed).flatMap((seed) =>
    world.circuits.flatMap((circuit): RaceState[] => {
      const { wetnessByLap } = raceWeatherOf(seed, circuit, grid.length, balance);
      if (!wetnessByLap.some((wetness) => wetness >= wetFrom)) return [];
      const strategies = aiStrategies({ seed, circuit, grid, balance });
      return [createRace({ seed, circuit, grid, strategies, balance, form, ratings })];
    }),
  );

  it(
    'has cars on the right kind of tyre on nearly every lap, and none disqualified',
    () => {
      let carLaps = 0;
      let onTooDryTyres = 0;
      let onTooWetTyres = 0;
      for (const race of wetRaces) {
        const laps = lapsToFlag(race, balance);
        for (const [lapsBefore, { cars }] of laps.slice(0, -1).entries()) {
          const wetness = wetnessOnLap(race.weather, lapsBefore + 1);
          for (const car of cars) {
            if (car.retiredOnLap !== null) continue;
            const compound = currentCompound(car);
            carLaps += 1;
            if (compound === 'wet') onTooWetTyres += wetness < veryWetFrom ? 1 : 0;
            else if (compound === 'intermediate') {
              onTooWetTyres += wetness < wetFrom ? 1 : 0;
              onTooDryTyres += wetness >= veryWetFrom ? 1 : 0;
            } else onTooDryTyres += wetness >= wetFrom ? 1 : 0;
          }
        }
        const atFlag = laps.at(-1)?.cars ?? [];
        expect(atFlag.filter((car) => breaksPitRules(car, balance.pitRules))).toEqual([]);
      }

      expect(wetRaces.length).toBeGreaterThan(20);
      expect(onTooDryTyres / carLaps).toBeLessThan(0.05);
      expect(onTooWetTyres / carLaps).toBeLessThan(0.07);
    },
    LONG_TEST_TIMEOUT_MS,
  );

  it(
    'gives the same race for the same seed, watched with no calls or straight to the flag',
    () => {
      const player = grid[7]?.driverId ?? '';
      for (const race of wetRaces) {
        const atFlag = runToFlag(race, balance);

        expect(runToFlag(race, balance)).toEqual(atFlag);
        const watched = runRace(playerRaceOf(race, player), balance, []);
        expect(raceResultOf(watched, [], balance)).toEqual(raceResultOf(atFlag, [], balance));
      }
    },
    LONG_TEST_TIMEOUT_MS,
  );

  it(
    "takes the player's calls on the laps their team would box on for the weather",
    () => {
      const player = grid[7]?.driverId ?? '';
      const choices = ['soft', 'intermediate', 'wet', null] as const;
      let called = 0;
      for (const [index, race] of wetRaces.entries()) {
        const start = playerRaceOf(race, player);
        const before = [start, ...playRace(start, balance, [])].find((playerRace) => {
          const car = playerRace.race.cars.find(({ entry }) => entry.driverId === player);
          const [stop] = withWeatherPlan(playerRace, balance, []).playerStops;
          return (
            car?.retiredOnLap === null &&
            stop?.lap === playerRace.race.lapsCompleted + 1 &&
            isChangeForWeather(currentCompound(car) ?? 'soft', stop.compound)
          );
        });
        if (!before) continue;
        called += 1;
        const lap = before.race.lapsCompleted + 1;
        const boxFor = choices[index % choices.length] ?? null;
        const calls: RaceCall[] = [{ lap, boxFor, safetyCarCalledOnLap: null }];
        const atFlag = runRace(start, balance, calls);

        /* The same race from its start and from the lap of the call, as the live race runs it. */
        expect(playRace(before, balance, calls).at(-1)?.race).toEqual(atFlag);
        const car = atFlag.cars.find(({ entry }) => entry.driverId === player);
        const stop = car?.stopsMade.find((made) => made.lap === lap);
        if (car?.retiredOnLap !== lap) expect(stop?.compound ?? null).toBe(boxFor);
      }
      expect(called).toBeGreaterThan(15);
    },
    LONG_TEST_TIMEOUT_MS,
  );
});
