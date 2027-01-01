import { describe, expect, it } from 'vitest';
import { fakeBalance } from '../../testing/fakeWorld';
import type { RaceBalance } from '../balance';
import { strategyProblems } from '../raceActions';
import type { CarDamage, Circuit, Entry, PlannedStop, Strategy, TyreCompound } from '../schema';
import {
  aiStrategies,
  MOST_STRATEGY_OPTIONS,
  replanStops,
  stopOnLapPlanner,
  strategyOptions,
  stopsWithNextBroughtForward,
  strategyTimeBehindFastestInSeconds,
  withNextStopMissed,
} from './strategyOptions';
import { raceWeatherOf, wetnessOnLap } from '../weather/weather';

/*
 * Round values set here, so retuning balance.json cannot break these tests. At tyre stress 3 the
 * wear multiplier is 1, so a lap at tyre age `a` adds to the reference lap 0.2a on softs,
 * 0.55 + 0.1a on mediums and 1.1 on hards, and no compound reaches its cliff. On the 10-lap test
 * circuit the quickest stints, worked out lap by lap, are:
 *  - soft and medium: 5 laps each, 2.0 s + 3.75 s of tyre time;
 *  - soft and hard: 6 soft laps (up to 1.0 s a lap) and 4 hard ones, 3.0 s + 4.4 s;
 *  - medium and hard: 6 medium laps (up to 1.05 s a lap) and 4 hard ones, 4.8 s + 4.4 s.
 * With a pit loss of 20 s, every two-stop plan is slower than all of them.
 */
const balance: RaceBalance = {
  ...fakeBalance,
  pitRules: { minimumDryCompounds: 2 },
  aiStrategy: { planWindowInSeconds: 0, maxStopLapShift: 0, maxWeatherStopLapShift: 2 },
  tyres: {
    referenceLapInSeconds: 90,
    pacePointInSeconds: 0.1,
    stressWearFactor: 2,
    lapTimeWearShare: 0,
    wetTrack: fakeBalance.tyres.wetTrack,
    compounds: {
      ...fakeBalance.tyres.compounds,
      soft: {
        paceOffsetInSeconds: 0,
        wearInSecondsPerLap: 0.2,
        cliffLap: 100,
        dropOffInSecondsPerLap: 0,
      },
      medium: {
        paceOffsetInSeconds: 0.55,
        wearInSecondsPerLap: 0.1,
        cliffLap: 100,
        dropOffInSecondsPerLap: 0,
      },
      hard: {
        paceOffsetInSeconds: 1.1,
        wearInSecondsPerLap: 0,
        cliffLap: 100,
        dropOffInSecondsPerLap: 0,
      },
    },
  },
};

const circuit: Circuit = {
  id: 'test-ring',
  name: 'Test Ring',
  country: 'Nowhere',
  laps: 10,
  pitLossInSeconds: 20,
  tyreStress: 3,
  rainChance: 0,
};

const softThenMedium: Strategy = {
  startingCompound: 'soft',
  stops: [{ lap: 5, compound: 'medium' }],
};
const softThenHard: Strategy = { startingCompound: 'soft', stops: [{ lap: 6, compound: 'hard' }] };
const mediumThenHard: Strategy = {
  startingCompound: 'medium',
  stops: [{ lap: 6, compound: 'hard' }],
};

/* Cars a, b, c... on the grid in that order, each in its own team. */
const gridOf = (count: number): Entry[] =>
  Array.from({ length: count }, (_, i) => {
    const id = String.fromCharCode(97 + i);
    return { driverId: id, teamId: `team-${id}` };
  });

const withAiStrategy = (
  aiStrategy: Omit<RaceBalance['aiStrategy'], 'maxWeatherStopLapShift'>,
): RaceBalance => ({
  ...balance,
  aiStrategy: { ...balance.aiStrategy, ...aiStrategy },
});

/* The strategies of one grid over consecutive race seeds, all cars together. */
const strategiesOverSeeds = (raceBalance: RaceBalance, seeds: number, race = circuit) =>
  Array.from({ length: seeds }, (_, seed) =>
    Object.values(aiStrategies({ seed, circuit: race, grid: gridOf(4), balance: raceBalance })),
  ).flat();

describe('strategyOptions', () => {
  it('lists the fastest plan first, with the quickest stop lap for its compounds', () => {
    const [fastest, second, third] = strategyOptions(circuit, balance);
    expect(fastest).toEqual({ strategy: softThenMedium, timeBehindFastestInSeconds: 0 });
    expect(second?.strategy).toEqual(softThenHard);
    expect(second?.timeBehindFastestInSeconds).toBeCloseTo(1.65);
    expect(third?.strategy).toEqual(mediumThenHard);
    expect(third?.timeBehindFastestInSeconds).toBeCloseTo(3.45);
  });

  it('gives back the same list for the same circuit and balance, and works out a new one for others', () => {
    const options = strategyOptions(circuit, balance);
    const cheapStops = { ...circuit, pitLossInSeconds: 0.5 };
    const oneCompound = { ...balance, pitRules: { minimumDryCompounds: 1 } };

    expect(strategyOptions(circuit, balance)).toBe(options);
    expect(strategyOptions(cheapStops, balance)).not.toBe(options);
    expect(strategyOptions(cheapStops, balance)).toBe(strategyOptions(cheapStops, balance));
    expect(strategyOptions(circuit, oneCompound)).not.toBe(options);
    /* A copy of the circuit with the same values gets the same plans, worked out again. */
    expect(strategyOptions({ ...circuit }, balance)).toEqual(options);
  });

  it('lists the five fastest plans, fastest first, each on its own set of compounds', () => {
    const options = strategyOptions(circuit, balance);
    /*
     * The three one-stop plans, then the two fastest of the seven two-stop sets: 8 soft laps and
     * 2 medium ones take 3.6 s of tyre time, and 9 soft laps and a hard one 4.3 s. The next, with
     * 4 soft laps and 6 medium ones, takes 5.1 s.
     */
    const compoundsRaced = options.map(({ strategy: { startingCompound, stops } }) =>
      [startingCompound, ...stops.map(({ compound }) => compound)].sort().join(' '),
    );
    expect(MOST_STRATEGY_OPTIONS).toBe(5);
    expect(compoundsRaced).toEqual([
      'medium soft',
      'hard soft',
      'hard medium',
      'medium soft soft',
      'hard soft soft',
    ]);
    const times = options.map((option) => option.timeBehindFastestInSeconds);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('starts every plan on its softest compound and changes compound at the first stop', () => {
    const softness = { soft: 0, medium: 1, hard: 2, intermediate: NaN, wet: NaN };
    for (const { strategy } of strategyOptions(circuit, balance)) {
      const [firstStop, ...laterStops] = strategy.stops;
      expect(firstStop?.compound).not.toBe(strategy.startingCompound);
      for (const { compound } of [...(firstStop ? [firstStop] : []), ...laterStops]) {
        expect(softness[compound]).toBeGreaterThanOrEqual(softness[strategy.startingCompound]);
      }
    }
  });

  it('picks a two-stop plan when stops are cheap enough, changing compound at the first', () => {
    /*
     * At 0.5 s a stop, two 4-lap soft stints (up to 0.6 s a lap) and 2 medium laps are quickest.
     * The medium stint goes between the softs, and each stint keeps its laps.
     */
    const [fastest] = strategyOptions({ ...circuit, pitLossInSeconds: 0.5 }, balance);
    expect(fastest?.strategy).toEqual({
      startingCompound: 'soft',
      stops: [
        { lap: 4, compound: 'medium' },
        { lap: 6, compound: 'soft' },
      ],
    });
  });

  it('keeps to the pit rules: one compound allows single-compound plans, three need all of them', () => {
    /* Two 5-lap soft stints take 4.0 s of tyre time, against 5.75 s for soft and medium. */
    const [fastest] = strategyOptions(circuit, {
      ...balance,
      pitRules: { minimumDryCompounds: 1 },
    });
    expect(fastest?.strategy).toEqual({
      startingCompound: 'soft',
      stops: [{ lap: 5, compound: 'soft' }],
    });
    const threeCompounds = strategyOptions(circuit, {
      ...balance,
      pitRules: { minimumDryCompounds: 3 },
    });
    expect(threeCompounds.map(({ strategy }) => strategy)).toEqual([
      {
        startingCompound: 'soft',
        stops: [
          { lap: 5, compound: 'medium' },
          { lap: 9, compound: 'hard' },
        ],
      },
    ]);
  });

  it('lists only one-stop plans on a circuit too short for two stops', () => {
    const options = strategyOptions({ ...circuit, laps: 2 }, balance);
    expect(options.map(({ strategy }) => strategy.stops)).toEqual([
      [{ lap: 1, compound: 'medium' }],
      [{ lap: 1, compound: 'hard' }],
      [{ lap: 1, compound: 'hard' }],
    ]);
  });
});

describe('strategyTimeBehindFastestInSeconds', () => {
  it('is 0 for the fastest option and agrees with the time behind of every other option', () => {
    for (const { strategy, timeBehindFastestInSeconds } of strategyOptions(circuit, balance)) {
      expect(strategyTimeBehindFastestInSeconds(strategy, circuit, balance)).toBeCloseTo(
        timeBehindFastestInSeconds,
        9,
      );
    }
  });

  it('times a stop on any lap: soft to lap 4 then 6 medium laps is 0.25 s behind', () => {
    /* Soft laps 0.2 × (0 + 1 + 2 + 3) = 1.2 s, medium laps 6 × 0.55 + 0.1 × 15 = 4.8 s. */
    const earlyStop: Strategy = {
      startingCompound: 'soft',
      stops: [{ lap: 4, compound: 'medium' }],
    };

    expect(strategyTimeBehindFastestInSeconds(earlyStop, circuit, balance)).toBeCloseTo(0.25, 9);
  });

  it('counts the out-lap loss of each stop, so a plan with one more stop falls further behind', () => {
    const coldTyres = { ...balance, tyres: { ...balance.tyres, outLapLossInSeconds: 0.7 } };
    const twoStop: Strategy = {
      startingCompound: 'soft',
      stops: [
        { lap: 3, compound: 'medium' },
        { lap: 6, compound: 'hard' },
      ],
    };

    expect(strategyTimeBehindFastestInSeconds(twoStop, circuit, coldTyres)).toBeCloseTo(
      strategyTimeBehindFastestInSeconds(twoStop, circuit, balance) + 0.7,
    );
  });

  it('adds a pit loss for each stop, as for a three-stop plan', () => {
    /* 0.6 s on 3 softs, 1.95 s on 3 mediums, 2.2 s on 2 hards, 0.2 s on 2 softs, and 3 stops. */
    const threeStops: Strategy = {
      startingCompound: 'soft',
      stops: [
        { lap: 3, compound: 'medium' },
        { lap: 6, compound: 'hard' },
        { lap: 8, compound: 'soft' },
      ],
    };

    expect(strategyTimeBehindFastestInSeconds(threeStops, circuit, balance)).toBeCloseTo(
      4.95 + 60 - (5.75 + 20),
      9,
    );
  });
});

describe('aiStrategies', () => {
  it('puts every car on the fastest plan with no window and no shift', () => {
    const strategies = aiStrategies({ seed: 7, circuit, grid: gridOf(4), balance });
    expect(strategies).toEqual({
      a: softThenMedium,
      b: softThenMedium,
      c: softThenMedium,
      d: softThenMedium,
    });
  });

  it('picks only plans inside the window, the fastest most often', () => {
    /* A 2 s window holds soft-medium (weight 1) and soft-hard (weight 0.175), not medium-hard. */
    const strategies = strategiesOverSeeds(
      withAiStrategy({ planWindowInSeconds: 2, maxStopLapShift: 0 }),
      200,
    );
    const count = (strategy: Strategy) =>
      strategies.filter((picked) => JSON.stringify(picked) === JSON.stringify(strategy)).length;
    expect(count(softThenMedium) + count(softThenHard)).toBe(strategies.length);
    expect(count(softThenHard)).toBeGreaterThan(0);
    expect(count(softThenMedium)).toBeGreaterThan(3 * count(softThenHard));
  });

  it('moves each stop by up to the shift, every way it can', () => {
    const strategies = strategiesOverSeeds(
      withAiStrategy({ planWindowInSeconds: 0, maxStopLapShift: 1 }),
      100,
    );
    const stopLaps = new Set(strategies.map((strategy) => strategy.stops[0]?.lap));
    expect([...stopLaps].sort()).toEqual([4, 5, 6]);
  });

  it('keeps every stint at least a lap long however far stops move', () => {
    const shortRace = { ...circuit, laps: 3, pitLossInSeconds: 0 };
    const strategies = strategiesOverSeeds(
      withAiStrategy({ planWindowInSeconds: 100, maxStopLapShift: 5 }),
      100,
      shortRace,
    );
    for (const strategy of strategies) {
      expect(
        strategyProblems(strategy, shortRace, balance.pitRules, { isWetStart: false }),
      ).toEqual([]);
    }
  });

  it('gives a car the same strategy whatever the other cars on the grid', () => {
    const varied = withAiStrategy({ planWindowInSeconds: 2, maxStopLapShift: 1 });
    for (let seed = 0; seed < 50; seed++) {
      const [a, b, c] = gridOf(3);
      const x: Entry = { driverId: 'x', teamId: 'team-x' };
      if (!a || !b || !c) throw new Error('gridOf(3) holds three entries');
      const grid = [a, b, c];
      const otherGrid = [x, b, a];
      const strategies = aiStrategies({ seed, circuit, grid, balance: varied });
      const otherStrategies = aiStrategies({ seed, circuit, grid: otherGrid, balance: varied });
      /* b keeps grid slot 1, so it keeps its strategy. */
      expect(otherStrategies.b).toEqual(strategies.b);
    }
  });

  it('gives the same strategies for the same seed', () => {
    const varied = withAiStrategy({ planWindowInSeconds: 2, maxStopLapShift: 1 });
    const setup = { seed: 123, circuit, grid: gridOf(6), balance: varied };
    expect(aiStrategies(setup)).toEqual(aiStrategies(setup));
  });

  it('throws when no plan fits the circuit', () => {
    expect(() =>
      aiStrategies({ seed: 1, circuit: { ...circuit, laps: 1 }, grid: gridOf(2), balance }),
    ).toThrow(RangeError);
  });
});

describe('aiStrategies on a wet start', () => {
  const rainy: RaceBalance = {
    ...balance,
    weather: { ...balance.weather, rainChanceMultiplier: 10 },
  };
  const rainyCircuit = { ...circuit, rainChance: 1 };
  /* Every race of a hundred seeds: how wet it starts, and how its cars do. */
  const starts = Array.from({ length: 100 }, (_, seed) => ({
    wetness: wetnessOnLap(raceWeatherOf(seed, rainyCircuit, 4, rainy), 1),
    strategies: aiStrategies({ seed, circuit: rainyCircuit, grid: gridOf(4), balance: rainy }),
    inTheDry: aiStrategies({ seed, circuit: rainyCircuit, grid: gridOf(4), balance }),
  }));
  const { wetFrom, veryWetFrom } = balance.tyres.wetTrack;

  it('has every car on the tyre for it, with no stop planned before there is a forecast', () => {
    const wetStarts = starts.filter(({ wetness }) => wetness >= wetFrom);

    for (const { wetness, strategies } of wetStarts) {
      const startingCompound = wetness >= veryWetFrom ? 'wet' : 'intermediate';
      for (const strategy of Object.values(strategies)) {
        expect(strategy).toEqual({ startingCompound, stops: [] });
      }
    }
    expect(wetStarts.some(({ wetness }) => wetness >= veryWetFrom)).toBe(true);
    expect(wetStarts.some(({ wetness }) => wetness < veryWetFrom)).toBe(true);
  });

  it('keeps the plans for a dry race otherwise, whatever rain is to come', () => {
    const dryStarts = starts.filter(({ wetness }) => wetness < wetFrom);

    expect(dryStarts.length).toBeGreaterThan(0);
    for (const { strategies, inTheDry } of dryStarts) expect(strategies).toEqual(inTheDry);
  });
});

describe('replanStops', () => {
  it('plans a fresh set from the start as the fastest pre-race option on that compound', () => {
    expect(replanStops({ compound: 'soft', tyreAge: 0 }, 1, [], circuit, balance)).toEqual(
      softThenMedium.stops,
    );
  });

  it('counts the laps the set has done, and may stop on the first lap it plans', () => {
    /* Softs 4 laps old: lap 5 at 0.8 s, then mediums from 0.55 s beat the softs' 1.0 s. */
    expect(replanStops({ compound: 'soft', tyreAge: 4 }, 5, ['soft'], circuit, balance)).toEqual([
      { lap: 5, compound: 'medium' },
    ]);
  });

  it('stops no more once the compounds used meet the pit rules and a stop costs more', () => {
    expect(
      replanStops({ compound: 'medium', tyreAge: 0 }, 6, ['soft', 'medium'], circuit, balance),
    ).toEqual([]);
  });

  it('stops for the pit rules even when staying out would be quicker', () => {
    /* Two soft laps left take 3.4 s; a stop for mediums costs 20 s more, but the rules ask for it. */
    expect(replanStops({ compound: 'soft', tyreAge: 8 }, 9, ['soft'], circuit, balance)).toEqual([
      { lap: 9, compound: 'medium' },
    ]);
  });

  it('changes compound at the next stop when the car has raced on one only', () => {
    /* With stops at 0.5 s the quickest plan from a new soft set is soft, soft, medium. */
    const cheapStops = { ...circuit, pitLossInSeconds: 0.5 };

    expect(replanStops({ compound: 'soft', tyreAge: 0 }, 1, [], cheapStops, balance)).toEqual([
      { lap: 4, compound: 'medium' },
      { lap: 6, compound: 'soft' },
    ]);
  });

  it('keeps softer stints first once the car has raced on two compounds', () => {
    const cheapStops = { ...circuit, pitLossInSeconds: 0.5 };

    const [nextStop] = replanStops(
      { compound: 'soft', tyreAge: 0 },
      1,
      ['medium'],
      cheapStops,
      balance,
    );

    expect(nextStop?.compound).toBe('soft');
  });

  it('plans the quickest way home once no stop can meet the pit rules any more', () => {
    expect(replanStops({ compound: 'soft', tyreAge: 9 }, 10, ['soft'], circuit, balance)).toEqual(
      [],
    );
  });

  describe('with a damaged car', () => {
    /* Fresh mediums from lap 6 of 10, both compounds raced: undamaged, the team stops no more. */
    const stopsWith = (damage: Partial<CarDamage>, earliestStopLap?: number) =>
      replanStops({ compound: 'medium', tyreAge: 0 }, 6, ['soft', 'medium'], circuit, balance, {
        ...(earliestStopLap !== undefined && { earliestStopLap }),
        damage: {
          permanentInSecondsPerLap: 0,
          frontWingInSecondsPerLap: 0,
          blownTyreInSecondsPerLap: 0,
          ...damage,
        },
      }).map(({ lap }) => lap);

    it('stops at once for a blown tyre, or as soon as it may', () => {
      expect(stopsWith({ blownTyreInSecondsPerLap: 27 })).toEqual([6]);
      expect(stopsWith({ blownTyreInSecondsPerLap: 27 }, 8)).toEqual([8]);
    });

    it('stops for a front wing only when that wins back the stop and the change', () => {
      /* Four laps without it, against a 20 s stop and 7.5 s for the wing. */
      expect(stopsWith({ frontWingInSecondsPerLap: 8 })).toEqual([6]);
      expect(stopsWith({ frontWingInSecondsPerLap: 6 })).toEqual([]);
    });

    it('stops no more for floor damage, which no stop helps', () => {
      expect(stopsWith({ permanentInSecondsPerLap: 20 })).toEqual([]);
    });
  });

  describe('waiting until a lap before the first stop', () => {
    const softsFourLapsOld = { compound: 'soft', tyreAge: 4 } as const;

    it('plans no stop before it, even where stopping sooner would be quicker', () => {
      /* From lap 5 the quickest plan stops at once (above): asked to wait, it stops on lap 7. */
      expect(
        replanStops(softsFourLapsOld, 5, ['soft'], circuit, balance, { earliestStopLap: 7 }),
      ).toEqual([{ lap: 7, compound: 'medium' }]);
    });

    it('keeps the quickest plan when that already stops on the lap or after it', () => {
      expect(
        replanStops({ compound: 'soft', tyreAge: 0 }, 1, [], circuit, balance, {
          earliestStopLap: 4,
        }),
      ).toEqual(replanStops({ compound: 'soft', tyreAge: 0 }, 1, [], circuit, balance));
    });

    it('puts the pit rules first, stopping on the last lap it can when the wait is too long', () => {
      expect(
        replanStops(softsFourLapsOld, 5, ['soft'], circuit, balance, { earliestStopLap: 12 }),
      ).toEqual([{ lap: 9, compound: 'medium' }]);
    });

    it('plans no stop at all when the rules are met and the wait runs past the flag', () => {
      expect(
        replanStops({ compound: 'medium', tyreAge: 0 }, 6, ['soft', 'medium'], circuit, balance, {
          earliestStopLap: 12,
        }),
      ).toEqual([]);
    });
  });

  it('refuses a lap the race does not have', () => {
    expect(() => replanStops({ compound: 'soft', tyreAge: 0 }, 0, [], circuit, balance)).toThrow(
      RangeError,
    );
    expect(() => replanStops({ compound: 'soft', tyreAge: 0 }, 11, [], circuit, balance)).toThrow(
      RangeError,
    );
  });
});

describe('replanStops on a forecast', () => {
  const replanned = (wetnessByLap: readonly number[], earliestStopLap?: number) =>
    replanStops({ compound: 'soft', tyreAge: 2 }, 3, ['soft'], circuit, balance, {
      forecast: { showers: [], wetnessByLap },
      ...(earliestStopLap === undefined ? {} : { earliestStopLap }),
    });
  const inTheDry = replanStops({ compound: 'soft', tyreAge: 2 }, 3, ['soft'], circuit, balance);

  it('is the plan for a dry track when no rain is left, however wet it was', () => {
    expect(replanned([0.9, 0.5, 0, 0, 0, 0, 0, 0, 0, 0])).toEqual(inTheDry);
  });

  it('boxes for the tyre the rain needs, as the track gets wet enough for it', () => {
    /* From lap 6 on it costs slicks 13.5 s a lap more than full wets, for a 20 s stop. */
    expect(replanned([0, 0, 0, 0, 0, 1, 1, 1, 1, 1])).toEqual([{ lap: 5, compound: 'wet' }]);
  });

  it('waits until the last lap a stop can be made when the pit rules still need one', () => {
    expect(replanned([0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.1], 10)).toMatchObject([{ lap: 9 }]);
  });

  it('plans what it can when the rules cannot be met any more', () => {
    const forecast = { showers: [], wetnessByLap: Array<number>(10).fill(0.1) };

    expect(
      replanStops({ compound: 'soft', tyreAge: 9 }, 10, ['soft'], circuit, balance, { forecast }),
    ).toEqual([]);
  });
});

describe('withNextStopMissed', () => {
  const stops = [
    { lap: 5, compound: 'intermediate' },
    { lap: 8, compound: 'soft' },
  ] as const;
  const nextLaps = (planned: readonly PlannedStop[], fromLap = 1) =>
    [0, 0.2, 0.4, 0.6, 0.8].map(
      (roll) => withNextStopMissed(planned, fromLap, roll, circuit, balance.aiStrategy)[0]?.lap,
    );

  it('moves the next stop by up to the most laps either way, each as likely', () => {
    expect(nextLaps(stops)).toEqual([3, 4, 5, 6, 7]);
  });

  it('leaves every stint a lap at least, and the later stops as they are', () => {
    expect(nextLaps(stops, 4)).toEqual([4, 4, 5, 6, 7]);
    expect(nextLaps([stops[0], { lap: 6, compound: 'soft' }])).toEqual([3, 4, 5, 5, 5]);
    expect(nextLaps([{ lap: 9, compound: 'soft' }])).toEqual([7, 8, 9, 9, 9]);
    expect(withNextStopMissed(stops, 1, 0, circuit, balance.aiStrategy)[1]).toBe(stops[1]);
  });

  it('has nothing to move without a stop', () => {
    expect(withNextStopMissed([], 1, 0, circuit, balance.aiStrategy)).toEqual([]);
  });
});

describe('stopOnLapPlanner', () => {
  const stopFor = (
    compound: 'soft' | 'medium' | 'hard',
    tyreAge: number,
    lap: number,
    raceBalance = balance,
  ) =>
    stopOnLapPlanner(
      circuit,
      raceBalance,
    )({ tyresOn: { compound, tyreAge }, lap, usedCompounds: [compound], damage: null });

  it('gains the stop still to come, and what fresher tyres are worth, less the laps they cost', () => {
    const stop = stopFor('soft', 3, 4);

    /*
     * Six laps to go after lap 4. Boxing: 6 medium laps, 6 x 0.55 + 0.1 x 15 = 4.8 s. Staying out,
     * the best is one more soft lap at age 4, then a full 20 s stop for 5 mediums, 3.75 s.
     */
    expect(stop?.stops).toEqual([{ lap: 4, compound: 'medium' }]);
    expect(stop?.gainInSeconds).toBeCloseTo(0.8 + 20 + 3.75 - 4.8);
  });

  it('gains little for a car that has stopped already', () => {
    const usedBoth = stopOnLapPlanner(
      circuit,
      balance,
    )({
      tyresOn: { compound: 'medium', tyreAge: 1 },
      lap: 7,
      usedCompounds: ['soft', 'medium'],
      damage: null,
    });

    /* 3 soft laps, 0.6 s, against 3 medium laps at ages 2 to 4, 2.55 s. */
    expect(usedBoth?.stops).toEqual([{ lap: 7, compound: 'soft' }]);
    expect(usedBoth?.gainInSeconds).toBeCloseTo(2.55 - 0.6);
  });

  it('is the only way to meet the rules once no later stop can be made', () => {
    /* Lap 9 of 10 is the last a stop can be made on. */
    expect(stopFor('soft', 8, 9)?.gainInSeconds).toBe(Infinity);
  });

  it('has no stop to give on the last lap, or when no plan meets the pit rules', () => {
    const threeCompounds = { ...balance, pitRules: { minimumDryCompounds: 3 } };

    expect(stopFor('soft', 9, 10)).toBeNull();
    expect(stopFor('soft', 8, 9, threeCompounds)).toBeNull();
  });

  it('changes compound at the stop when the plan has another after it', () => {
    const freeStops = { ...circuit, pitLossInSeconds: 0.01 };
    const stop = stopOnLapPlanner(
      freeStops,
      balance,
    )({
      tyresOn: { compound: 'soft', tyreAge: 0 },
      lap: 1,
      usedCompounds: ['soft'],
      damage: null,
    });

    expect(stop?.stops).toHaveLength(2);
    expect(stop?.stops[0]).toMatchObject({ lap: 1 });
    expect(stop?.stops[0]?.compound).not.toBe('soft');
  });

  it('gives a car the same stop whatever it has planned at the circuit before', () => {
    const damages: (CarDamage | null)[] = [
      { permanentInSecondsPerLap: 0, frontWingInSecondsPerLap: 5, blownTyreInSecondsPerLap: 0 },
      { permanentInSecondsPerLap: 0, frontWingInSecondsPerLap: 0, blownTyreInSecondsPerLap: 27 },
      null,
    ];
    const cars = (['soft', 'medium', 'hard'] as const).flatMap((compound) =>
      [1, 4, 8].flatMap((lap) =>
        damages.map((damage) => ({
          tyresOn: { compound, tyreAge: lap - 1 },
          lap,
          usedCompounds: [compound],
          damage,
        })),
      ),
    );
    const plannedInTurn = cars.map((car) => stopOnLapPlanner(circuit, balance)(car));
    /* A copy of the circuit has no plans kept from the cars before. */
    const plannedAlone = cars.map((car) => stopOnLapPlanner({ ...circuit }, balance)(car));

    expect(plannedInTurn).toEqual(plannedAlone);
  });

  describe('with a forecast', () => {
    const stopIn = (
      wetnessByLap: readonly number[],
      compound: TyreCompound,
      safetyCar?: { readonly calledOnLap: number },
    ) =>
      stopOnLapPlanner(circuit, balance, { forecast: { showers: [], wetnessByLap }, safetyCar })({
        tyresOn: { compound, tyreAge: 3 },
        lap: 4,
        usedCompounds: [compound],
        damage: null,
      });
    /* 18 s a lap between slicks and intermediates at wetness 1, so 4.5 s either way from 0.25. */
    const dryFromLap5 = [0.5, 0.5, 0.5, 0.5, 0.001, 0, 0, 0, 0, 0];

    it('is the same as without one when the track stays dry', () => {
      expect(stopIn([1, 1, 1, 1, 0, 0, 0, 0, 0, 0], 'soft')).toEqual(stopFor('soft', 3, 4));
    });

    it('boxes for slicks on a track that has dried, against doing so a lap later', () => {
      const stop = stopIn(dryFromLap5, 'intermediate');

      expect(stop?.stops[0]).toMatchObject({ lap: 4, compound: 'soft' });
      /* A lap on old intermediates in place of the sixth on softs, and the stop itself. */
      expect(stop?.gainInSeconds).toBeGreaterThan(20);
      expect(stop?.gainInSeconds).toBeLessThan(26);
    });

    it('counts only the laps after the safety car, where the wrong tyre costs time', () => {
      /* Still too wet for slicks on the three laps it is out, and dry after them. */
      const dryFromLap7 = [1, 1, 1, 1, 1, 1, 0.001, 0, 0, 0];

      expect(stopIn(dryFromLap7, 'intermediate')?.stops[0]?.compound).not.toBe('soft');
      expect(stopIn(dryFromLap7, 'intermediate', { calledOnLap: 4 })?.stops).toEqual([
        { lap: 4, compound: 'soft' },
      ]);
    });

    it('can box for the rain before it comes, and is the only way out with no lap left to stop', () => {
      const rainFromLap8 = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1];

      expect(stopIn(rainFromLap8, 'soft', { calledOnLap: 4 })?.stops[0]?.compound).toBe('wet');
      expect(stopIn(rainFromLap8, 'soft', { calledOnLap: 8 })?.gainInSeconds).toBe(Infinity);
    });
  });

  describe('with a damaged car', () => {
    /*
     * On softs after lap 4 of 10, both compounds raced. Boxing leaves 6 fresh soft laps, 3.0 s.
     * Staying out costs 7.8 s of tyre time to the flag, or 0.8 s for a lap and 2.0 s for 5 fresh ones.
     */
    const stopWith = (damage: Partial<CarDamage>) =>
      stopOnLapPlanner(
        circuit,
        balance,
      )({
        tyresOn: { compound: 'soft', tyreAge: 3 },
        lap: 4,
        usedCompounds: ['soft', 'medium'],
        damage: {
          permanentInSecondsPerLap: 0,
          frontWingInSecondsPerLap: 0,
          blownTyreInSecondsPerLap: 0,
          ...damage,
        },
      });
    const undamagedGainInSeconds = 7.8 - 3;

    it('gains the laps a new front wing saves, with its change on the later stop only', () => {
      const stop = stopWith({ frontWingInSecondsPerLap: 5 });

      /* Staying out stops a lap later: 5 s lost, a 20 s stop and 7.5 s for the wing. */
      expect(stop?.gainInSeconds).toBeCloseTo(0.8 + 5 + 20 + 7.5 + 2 - 3);
      expect(stop?.stops).toEqual([{ lap: 4, compound: 'soft' }]);
      expect(stop?.stopsForRepair).toEqual([{ lap: 5, compound: 'soft' }]);
    });

    it('gains nothing for a front wing not worth changing', () => {
      const stop = stopWith({ frontWingInSecondsPerLap: 0.2 });

      expect(stop?.gainInSeconds).toBeCloseTo(undamagedGainInSeconds);
      expect(stop?.stopsForRepair).toBeNull();
    });

    it('gains the slow lap a blown tyre would cost before the next stop', () => {
      const stop = stopWith({ blownTyreInSecondsPerLap: 27 });

      expect(stop?.gainInSeconds).toBeCloseTo(0.8 + 27 + 20 + 2 - 3);
      expect(stop?.stopsForRepair).toEqual([{ lap: 5, compound: 'soft' }]);
    });

    it('is the same as without damage for floor damage, which no stop helps', () => {
      const stop = stopWith({ permanentInSecondsPerLap: 0.5 });

      expect(stop?.gainInSeconds).toBeCloseTo(undamagedGainInSeconds);
      expect(stop?.stopsForRepair).toBeNull();
    });
  });
});

describe('stopsWithNextBroughtForward', () => {
  const broughtForward = (
    strategy: Strategy,
    { windowInSeconds, fromLap = 1 }: { windowInSeconds: number; fromLap?: number },
  ) =>
    stopsWithNextBroughtForward(
      {
        tyresOn: { compound: strategy.startingCompound, tyreAge: fromLap - 1 },
        fromLap,
        plannedStops: strategy.stops,
        windowInSeconds,
      },
      circuit,
      balance,
    );

  it('moves the next stop to the earliest lap within the window, as whole plans are timed', () => {
    const timeOf = (lap: number) =>
      strategyTimeBehindFastestInSeconds(
        { startingCompound: 'soft', stops: [{ lap, compound: 'hard' }] },
        circuit,
        balance,
      );
    for (const windowInSeconds of [0, 0.5, 1, 2, 4]) {
      const [stop] = broughtForward(softThenHard, { windowInSeconds });
      const lap = stop?.lap ?? NaN;

      expect(stop?.compound).toBe('hard');
      expect(timeOf(lap) - timeOf(6)).toBeLessThanOrEqual(windowInSeconds + 1e-9);
      if (lap > 1) expect(timeOf(lap - 1) - timeOf(6)).toBeGreaterThan(windowInSeconds);
    }
    /* A hard lap in place of the sixth, fifth and fourth soft ones: 0.1 s, 0.3 s and 0.5 s. */
    expect(broughtForward(softThenHard, { windowInSeconds: 1 })[0]?.lap).toBe(3);
  });

  it('counts the weather of the laps the new set takes over', () => {
    const laps = (wetnessByLap: readonly number[]) =>
      stopsWithNextBroughtForward(
        {
          tyresOn: { compound: 'soft', tyreAge: 0 },
          fromLap: 1,
          plannedStops: [{ lap: 6, compound: 'intermediate' }],
          windowInSeconds: 5,
          forecast: { showers: [], wetnessByLap },
        },
        circuit,
        balance,
      )[0]?.lap;

    /* A dry lap on intermediates costs 4.5 s; from a wetness of 0.25 on they gain time. */
    expect(laps([0, 0, 0, 0, 0, 0, 1, 1, 1, 1])).toBe(5);
    expect(laps([0, 0, 0.3, 0.3, 0.3, 0.3, 1, 1, 1, 1])).toBeLessThan(4);
  });

  it('never moves it to a lap already run', () => {
    expect(broughtForward(softThenHard, { windowInSeconds: 100, fromLap: 5 })[0]?.lap).toBe(5);
  });

  it('leaves the later stops as they are, and adds none', () => {
    const later = { lap: 8, compound: 'medium' } as const;
    const twoStops = { ...softThenHard, stops: [...softThenHard.stops, later] };

    expect(broughtForward(twoStops, { windowInSeconds: 1 })).toEqual([
      { lap: 3, compound: 'hard' },
      later,
    ]);
    expect(broughtForward({ ...softThenHard, stops: [] }, { windowInSeconds: 100 })).toEqual([]);
  });
});
