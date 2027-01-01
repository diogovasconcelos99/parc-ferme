import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Season } from '../season';
import { integerPower } from '../shared';
import { fakeBalance } from '../testing/fakeWorld';
import type { RaceBalance } from './balance';
import { overtakingSpotsOf } from './on-track/overtakingSpots';
import { carAndDriverPace } from './pace';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from './raceNoise';
import {
  applyRaceAction,
  breaksPitRules,
  createRace,
  isRaceFinished,
  lapsToFlag,
  passOddsOnNextLap,
  raceResultOf,
  runToFlag,
  stepLap,
  strategyActions,
  strategyProblems,
  type RaceSetup,
} from './raceState';
import { LAPS_TO_WAIT_AFTER_STAYING_OUT } from './strategy/stayingOut';
import {
  raceResultSchema,
  type CarDamage,
  type CarState,
  type Circuit,
  type Entry,
  type Penalty,
  type RaceState,
  type Strategy,
} from './schema';
import { currentCompound, isWetCompound, lapTime } from './strategy/tyres';
import { raceWeatherOf } from './weather/weather';

vi.mock('./on-track/overtakingSpots', { spy: true });
vi.mock('./raceNoise');

/* No noise, unless a test asks for it: every lap and every held-up gap is exactly its value. */
beforeEach(() => {
  setLapNoise(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
});

function setLapNoise(deviationInSeconds: number): void {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(deviationInSeconds);
}

/*
 * Round values set here, so retuning balance.json cannot break these tests: no randomness, no
 * wear and no failures unless a test asks for them, so every lap time can be worked out by hand.
 */
const balance: RaceBalance = {
  ...fakeBalance,
  weights: { car: 0.5, driver: 0.5 },
  raceNoise: 0,
  start: { gapInSecondsPerGridSlot: 0.5 },
  overtaking: { gapThresholdInSeconds: 1, paceDeltaInSeconds: 0.5, followingGapInSeconds: 0.3 },
  pitRules: { minimumDryCompounds: 2 },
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
        wearInSecondsPerLap: 0,
        cliffLap: 100,
        dropOffInSecondsPerLap: 0,
      },
      medium: {
        paceOffsetInSeconds: 0.5,
        wearInSecondsPerLap: 0,
        cliffLap: 100,
        dropOffInSecondsPerLap: 0,
      },
      hard: {
        paceOffsetInSeconds: 1,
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

const dryTrack = { circuit, wetness: 0 };

/* Cars a, b, c... on the grid in that order, each in its own team with the given pace (car and driver alike). */
const gridOf = (count: number): Entry[] =>
  Array.from({ length: count }, (_, i) => {
    const id = String.fromCharCode(97 + i);
    return { driverId: id, teamId: `team-${id}` };
  });

const ratingsOf = (
  grid: readonly Entry[],
  paces: readonly number[],
  reliability = 1,
): Season['ratings'] => ({
  cars: Object.fromEntries(
    grid.map(({ teamId }, i) => [teamId, { carRating: paces[i] ?? 80, reliability }]),
  ),
  race: Object.fromEntries(grid.map(({ driverId }, i) => [driverId, paces[i] ?? 80])),
  qualifying: Object.fromEntries(grid.map(({ driverId }, i) => [driverId, paces[i] ?? 80])),
  freeAgents: {},
});

const noStops: Strategy = { startingCompound: 'soft', stops: [] };
const oneStop = (lap: number): Strategy => ({
  startingCompound: 'medium',
  stops: [{ lap, compound: 'hard' }],
});
/* With one compound needed, a car may run the whole race on one set. */
const oneCompound: RaceBalance = { ...balance, pitRules: { minimumDryCompounds: 1 } };

interface SetupOptions {
  readonly paces?: readonly number[];
  readonly strategies?: Readonly<Record<string, Strategy>>;
  readonly reliability?: number;
  readonly balance?: RaceBalance;
  readonly seed?: number;
  readonly circuit?: Circuit;
}

/* A race of `paces.length` cars, every one on softs without stopping unless told otherwise. */
const setupOf = ({
  paces = [80, 80],
  strategies = {},
  reliability = 1,
  balance: raceBalance = oneCompound,
  seed = 7,
  circuit: raced = circuit,
}: SetupOptions = {}): RaceSetup => {
  const grid = gridOf(paces.length);
  return {
    seed,
    circuit: raced,
    grid,
    strategies: Object.fromEntries(
      grid.map(({ driverId }) => [driverId, strategies[driverId] ?? noStops]),
    ),
    balance: raceBalance,
    form: { drivers: {} },
    ratings: ratingsOf(grid, paces, reliability),
  };
};

const stepLaps = (race: RaceState, laps: number, raceBalance: RaceBalance = oneCompound) => {
  for (let lap = 0; lap < laps; lap++) race = stepLap(race, raceBalance);
  return race;
};
const stepLapsToFlag = (race: RaceState, raceBalance: RaceBalance = oneCompound) =>
  stepLaps(race, race.circuit.laps - race.lapsCompleted, raceBalance);

const order = (race: RaceState) => race.cars.map((car) => car.entry.driverId);
const carOf = (race: RaceState, driverId: string): CarState => {
  const car = race.cars.find((other) => other.entry.driverId === driverId);
  if (!car) throw new Error(`No car ${driverId}`);
  return car;
};
/* A fresh-soft lap with no noise, for a car of this pace (car and driver alike). */
const softLap = (pace: number) => 90 + 0.1 * (99 - pace);

describe('createRace', () => {
  it('starts every car in grid order, each slot a gap behind the one ahead', () => {
    const race = createRace(setupOf({ paces: [80, 80, 80] }));

    expect(order(race)).toEqual(['a', 'b', 'c']);
    expect(race.cars.map((car) => car.raceTimeInSeconds)).toEqual([0, 0.5, 1]);
    expect(race.cars.map((car) => car.gridSlot)).toEqual([0, 1, 2]);
    expect(race.lapsCompleted).toBe(0);
  });

  it("lowers the failure chance of a driver ahead on failures, and raises the teammate's", () => {
    const setup = setupOf({
      reliability: 0.8,
      balance: { ...oneCompound, failureBalancing: { chanceChangePerFailure: 0.25, seasons: 5 } },
    });

    const race = createRace({ ...setup, failureLeads: { a: 2, b: -2 } });

    /* Over the whole race: 0.2 halved for one car, and half as much again for the other. */
    const overTheRace = (driverId: string) =>
      1 - (1 - carOf(race, driverId).failureChancePerLap) ** circuit.laps;
    expect(overTheRace('a')).toBeCloseTo(0.1);
    expect(overTheRace('b')).toBeCloseTo(0.3);
  });

  it('keeps the failure chance between none and twice the usual', () => {
    const setup = setupOf({ reliability: 0.8 });

    const race = createRace({ ...setup, failureLeads: { a: 100, b: -100 } });

    expect(carOf(race, 'a').failureChancePerLap).toBe(0);
    expect(1 - (1 - carOf(race, 'b').failureChancePerLap) ** circuit.laps).toBeCloseTo(0.4);
  });

  it('applies each strategy as race actions', () => {
    const race = createRace(setupOf({ balance, strategies: { a: oneStop(4), b: oneStop(6) } }));

    expect(carOf(race, 'a')).toMatchObject({
      startingCompound: 'medium',
      tyreAge: 0,
      stopsMade: [],
      plannedStops: [{ lap: 4, compound: 'hard' }],
      retiredOnLap: null,
    });
    expect(carOf(race, 'b').plannedStops).toEqual([{ lap: 6, compound: 'hard' }]);
  });

  it('ends up where applying the strategies action by action does', () => {
    const twoStop: Strategy = {
      startingCompound: 'soft',
      stops: [
        { lap: 3, compound: 'medium' },
        { lap: 7, compound: 'hard' },
      ],
    };
    const setup = setupOf({
      balance,
      paces: [80, 82, 84],
      strategies: { a: oneStop(4), b: twoStop, c: oneStop(6) },
    });
    const race = createRace(setup);
    /* The same cars with no tyres and no plans, then every action applied one at a time. */
    let actionByAction: RaceState = {
      ...race,
      cars: race.cars.map((car) => ({ ...car, startingCompound: null, plannedStops: [] })),
    };
    for (const entry of setup.grid) {
      const strategy = setup.strategies[entry.driverId];
      if (!strategy) throw new Error(`No strategy for ${entry.driverId}`);
      for (const action of strategyActions(entry.driverId, strategy)) {
        actionByAction = applyRaceAction(actionByAction, action);
      }
    }

    expect(race).toEqual(actionByAction);
  });

  it("takes the car's race pace from car and driver, plus the race's noise", () => {
    const setup = setupOf({ paces: [80, 90] });
    const race = createRace(setup);
    const expected = carAndDriverPace(
      setup.balance.weights,
      setup,
      { driverId: 'b', teamId: 'team-b' },
      'race',
    );

    expect(carOf(race, 'b').racePace).toBeCloseTo(expected);

    const noisy = createRace(
      setupOf({ paces: [80, 90], balance: { ...oneCompound, raceNoise: 2 } }),
    );
    expect(carOf(noisy, 'b').racePace).not.toBeCloseTo(expected);
  });

  it('turns reliability into a failure chance per lap that leaves the reliability over the race', () => {
    const race = createRace(setupOf({ reliability: 0.6 }));
    const { failureChancePerLap } = carOf(race, 'a');

    expect(integerPower(1 - failureChancePerLap, circuit.laps)).toBeCloseTo(0.6, 12);
    expect(carOf(createRace(setupOf({ reliability: 1 })), 'a').failureChancePerLap).toBe(0);
  });

  it('is the same for the same seed, and draws different noise for another seed', () => {
    const noisy = { ...oneCompound, raceNoise: 2 };

    expect(createRace(setupOf({ balance: noisy }))).toEqual(
      createRace(setupOf({ balance: noisy })),
    );
    expect(carOf(createRace(setupOf({ balance: noisy, seed: 8 })), 'a').racePace).not.toBe(
      carOf(createRace(setupOf({ balance: noisy })), 'a').racePace,
    );
  });

  it('refuses a strategy that breaks the two-compound rule', () => {
    expect(() => createRace(setupOf({ balance }))).toThrow(/a: It uses 1 dry compound/);
  });

  it('refuses a grid with a car twice, a car without a strategy or a strategy without a car', () => {
    const setup = setupOf();
    const [first] = setup.grid;
    if (!first) throw new Error('No grid');

    expect(() => createRace({ ...setup, grid: [first, first] })).toThrow(RangeError);
    expect(() => createRace({ ...setup, strategies: { a: noStops } })).toThrow(/b has no strategy/);
    expect(() => createRace({ ...setup, strategies: { ...setup.strategies, z: noStops } })).toThrow(
      /z has a strategy/,
    );
    expect(() => createRace({ ...setup, seed: -1 })).toThrow(RangeError);
  });
});

describe('strategyProblems', () => {
  const problems = (strategy: Strategy, minimumDryCompounds = 2, isWetStart = false) =>
    strategyProblems(strategy, circuit, { minimumDryCompounds }, { isWetStart });

  it('finds nothing wrong with stops in lap order on two compounds', () => {
    expect(problems(oneStop(5))).toEqual([]);
    expect(
      problems({
        startingCompound: 'soft',
        stops: [
          { lap: 3, compound: 'soft' },
          { lap: 6, compound: 'medium' },
        ],
      }),
    ).toEqual([]);
  });

  it('asks for a missing lap once, however many stops have none', () => {
    const empty = { lap: Number.NaN, compound: 'medium' } as const;

    expect(problems({ startingCompound: 'soft', stops: [empty, empty] })).toEqual([
      `A stop has no lap: choose one between lap 1 and lap ${circuit.laps - 1}`,
    ]);
  });

  it('enforces the two-compound rule, which a ruleset can lift', () => {
    expect(problems(noStops)).toHaveLength(1);
    expect(
      problems({ startingCompound: 'hard', stops: [{ lap: 5, compound: 'hard' }] }),
    ).toHaveLength(1);
    expect(problems(noStops, 1)).toEqual([]);
  });

  it('lets a car that races on wet tyres off the two-compound rule', () => {
    expect(problems({ startingCompound: 'intermediate', stops: [] })).toEqual([]);
    expect(problems({ startingCompound: 'soft', stops: [{ lap: 5, compound: 'wet' }] })).toEqual(
      [],
    );
  });

  it('leaves the two-compound rule to the team on a wet start, as it plans the stops on lap 1', () => {
    expect(problems(noStops, 2, true)).toEqual([]);
    expect(problems(oneStop(0), 2, true)).toHaveLength(1);
  });

  it('refuses stops outside the race, on the last lap or out of lap order', () => {
    expect(problems(oneStop(0))).toHaveLength(1);
    expect(problems(oneStop(circuit.laps))).toHaveLength(1);
    expect(problems(oneStop(circuit.laps - 1))).toEqual([]);
    expect(
      problems({
        startingCompound: 'soft',
        stops: [
          { lap: 6, compound: 'medium' },
          { lap: 6, compound: 'hard' },
        ],
      }),
    ).toHaveLength(1);
  });
});

describe('strategyActions', () => {
  it('is the starting tyre, then a pit for each stop', () => {
    expect(strategyActions('a', oneStop(4))).toEqual([
      { type: 'chooseStartingTyre', driverId: 'a', compound: 'medium' },
      { type: 'pit', driverId: 'a', lap: 4, compound: 'hard' },
    ]);
  });
});

describe('applyRaceAction', () => {
  const race = createRace(setupOf());

  it('keeps planned stops in lap order and leaves the state it was given unchanged', () => {
    const later = applyRaceAction(race, { type: 'pit', driverId: 'a', lap: 7, compound: 'hard' });
    const both = applyRaceAction(later, { type: 'pit', driverId: 'a', lap: 3, compound: 'medium' });

    expect(carOf(both, 'a').plannedStops.map((stop) => stop.lap)).toEqual([3, 7]);
    expect(carOf(race, 'a').plannedStops).toEqual([]);
  });

  it('changes the starting tyre only before the start', () => {
    const changed = applyRaceAction(race, {
      type: 'chooseStartingTyre',
      driverId: 'b',
      compound: 'hard',
    });
    expect(carOf(changed, 'b').startingCompound).toBe('hard');

    const started = stepLap(race, oneCompound);
    expect(() =>
      applyRaceAction(started, { type: 'chooseStartingTyre', driverId: 'b', compound: 'hard' }),
    ).toThrow(RangeError);
  });

  it('refuses a stop on a lap already run, on the last lap, or twice on one lap', () => {
    const started = stepLaps(race, 3);
    const pit = (lap: number) => ({ type: 'pit', driverId: 'a', lap, compound: 'hard' }) as const;

    expect(() => applyRaceAction(started, pit(3))).toThrow(RangeError);
    expect(() => applyRaceAction(started, pit(circuit.laps))).toThrow(RangeError);
    expect(() => applyRaceAction(applyRaceAction(started, pit(5)), pit(5))).toThrow(RangeError);
    expect(carOf(applyRaceAction(started, pit(4)), 'a').plannedStops).toEqual([
      { lap: 4, compound: 'hard' },
    ]);
  });

  it('refuses a car that is not in the race, or one that has retired', () => {
    expect(() =>
      applyRaceAction(race, { type: 'pit', driverId: 'nobody', lap: 4, compound: 'hard' }),
    ).toThrow(/nobody is not in this race/);

    const broken = stepLap(createRace(setupOf({ reliability: 0 })), oneCompound);
    expect(() =>
      applyRaceAction(broken, { type: 'pit', driverId: 'a', lap: 4, compound: 'hard' }),
    ).toThrow(/a has retired/);
  });
});

describe('stepLap', () => {
  it("adds each car's lap time from the tyre model to its race time", () => {
    const race = stepLap(createRace(setupOf({ paces: [90, 80] })), oneCompound);
    const expected = lapTime(
      {
        pace: 90,
        compound: 'soft',
        tyreAge: 0,
        wetness: 0,
        referenceLapInSeconds: 90,
        circuitWearMultiplier: 1,
        noise: 0,
      },
      oneCompound.tyres,
    );

    expect(carOf(race, 'a').raceTimeInSeconds).toBeCloseTo(expected);
    expect(carOf(race, 'a').raceTimeInSeconds).toBeCloseTo(softLap(90));
    expect(race.lapsCompleted).toBe(1);
  });

  it('ages the tyres by one lap every lap', () => {
    const race = stepLaps(createRace(setupOf()), 4);
    expect(race.cars.map((car) => car.tyreAge)).toEqual([4, 4]);
  });

  it('puts the pit loss on the in-lap and starts a fresh set of the new compound on the next', () => {
    const start = createRace(setupOf({ paces: [80], balance, strategies: { a: oneStop(3) } }));
    const inLap = stepLaps(start, 3, balance);
    const outLap = stepLap(inLap, balance);
    const medium = softLap(80) + 0.5;
    const hard = softLap(80) + 1;

    expect(carOf(inLap, 'a').raceTimeInSeconds).toBeCloseTo(3 * medium + 20);
    expect(carOf(inLap, 'a')).toMatchObject({
      tyreAge: 0,
      stopsMade: [{ lap: 3, compound: 'hard' }],
      plannedStops: [],
    });
    expect(currentCompound(carOf(inLap, 'a'))).toBe('hard');
    expect(carOf(outLap, 'a').raceTimeInSeconds).toBeCloseTo(3 * medium + 20 + hard);
    expect(carOf(outLap, 'a').tyreAge).toBe(1);
  });

  it('holds up a quicker car behind that is not quick enough to pass, a following gap back', () => {
    /* b is 0.3 s a lap quicker, under the 0.5 s it needs. */
    const race = stepLap(createRace(setupOf({ paces: [80, 83] })), oneCompound);

    expect(order(race)).toEqual(['a', 'b']);
    expect(carOf(race, 'b').raceTimeInSeconds - carOf(race, 'a').raceTimeInSeconds).toBeCloseTo(
      0.3,
    );
  });

  it('lets a car close enough behind and quick enough get past', () => {
    /* b is 1 s a lap quicker and starts 0.5 s behind. */
    const race = stepLap(createRace(setupOf({ paces: [80, 90] })), oneCompound);

    expect(order(race)).toEqual(['b', 'a']);
    expect(carOf(race, 'b').raceTimeInSeconds).toBeCloseTo(0.5 + softLap(90));
    expect(carOf(race, 'a').raceTimeInSeconds).toBeCloseTo(softLap(80));
  });

  it('keeps the lap each car would have run in clean air, whatever traffic did to it', () => {
    /* b is quicker, but not by enough to pass, so it is held up behind a. */
    const grid = createRace(setupOf({ paces: [80, 83] }));
    const race = stepLap(grid, oneCompound);
    const held = carOf(race, 'b');

    expect(grid.cars.map((car) => car.cleanAirLastLapInSeconds)).toEqual([null, null]);
    expect(carOf(race, 'a').cleanAirLastLapInSeconds).toBeCloseTo(softLap(80));
    expect(held.cleanAirLastLapInSeconds).toBeCloseTo(softLap(83));
    expect(held.raceTimeInSeconds - 0.5).toBeGreaterThan(softLap(83));
  });

  it('keeps a quicker car too far behind from passing, so it is held up when it catches up', () => {
    const farApart = { ...oneCompound, start: { gapInSecondsPerGridSlot: 1.5 } };
    const race = stepLap(createRace(setupOf({ paces: [80, 90], balance: farApart })), farApart);

    expect(order(race)).toEqual(['a', 'b']);
    expect(carOf(race, 'b').raceTimeInSeconds - carOf(race, 'a').raceTimeInSeconds).toBeCloseTo(
      0.5,
    );

    const caughtUp = stepLap(race, farApart);
    expect(order(caughtUp)).toEqual(['b', 'a']);
  });

  it('never lets a car past on a lucky lap: passes are judged without the lap noise', () => {
    /* Equal pace and a lap noise of 1 s, far above the 0.5 s pace delta. */
    const noisy = oneCompound;
    setLapNoise(1);
    for (const seed of [1, 2, 3, 4, 5]) {
      let race = createRace(setupOf({ paces: [80, 80, 80], balance: noisy, seed }));
      for (let lap = 0; lap < circuit.laps; lap++) {
        race = stepLap(race, noisy);
        expect(order(race)).toEqual(['a', 'b', 'c']);
      }
    }
  });

  it('lets a car with the pace to pass get past even on an unlucky lap', () => {
    /* b is 1 s a lap quicker, past the 0.5 s it needs, whatever its lap noise. */
    const noisy = oneCompound;
    setLapNoise(1);
    for (const seed of [1, 2, 3, 4, 5]) {
      const race = stepLap(createRace(setupOf({ paces: [80, 90], balance: noisy, seed })), noisy);
      expect(order(race)).toEqual(['b', 'a']);
    }
  });

  describe('with a pass chance up to the pace delta, as in older saves', () => {
    /* A car 0.3 s quicker, under the 0.5 s pace delta, has a chance of (0.3 / 0.6)² = 25% a lap. */
    const withPassChance: RaceBalance = {
      ...oneCompound,
      overtaking: { ...oneCompound.overtaking, passChanceDeltaInSeconds: 0.6 },
    };
    /* The share of 2000 races in which car b is ahead of car a after one lap. */
    const passShare = (paces: readonly number[], raceBalance: RaceBalance) => {
      const races = 2000;
      let passes = 0;
      for (let seed = 0; seed < races; seed++) {
        const race = stepLap(
          createRace(setupOf({ paces, balance: raceBalance, seed })),
          raceBalance,
        );
        if (order(race)[0] === 'b') passes += 1;
      }
      return passes / races;
    };

    it('lets a car up to the pace delta quicker pass with a chance that grows with the square', () => {
      expect(passShare([80, 83], withPassChance)).toBeGreaterThan(0.22);
      expect(passShare([80, 83], withPassChance)).toBeLessThan(0.28);
      /* 0.15 s quicker, half as much, has a quarter of the chance: 6.25%. */
      expect(passShare([80, 81.5], withPassChance)).toBeGreaterThan(0.045);
      expect(passShare([80, 81.5], withPassChance)).toBeLessThan(0.08);
    });

    it('still always lets a car past that is more than the pace delta quicker', () => {
      const hardlyAnyChance = {
        ...oneCompound,
        overtaking: { ...oneCompound.overtaking, passChanceDeltaInSeconds: 100 },
      };
      expect(passShare([80, 90], hardlyAnyChance)).toBe(1);
    });

    it('never lets a car past that is no quicker, or that starts the lap too far behind', () => {
      const farApart = { ...withPassChance, start: { gapInSecondsPerGridSlot: 1.5 } };

      expect(passShare([80, 80], withPassChance)).toBe(0);
      expect(passShare([83, 80], withPassChance)).toBe(0);
      expect(passShare([80, 83], farApart)).toBe(0);
    });

    it("changes no car's own luck: its pass rolls are drawn after all its other draws", () => {
      /* Cars far apart, so none can pass: any difference would come from the draws. */
      setLapNoise(0.3);
      const noisy = {
        ...oneCompound,
        raceNoise: 2,
        start: { gapInSecondsPerGridSlot: 500 },
      };
      const raced = (raceBalance: RaceBalance) =>
        runToFlag(
          createRace(
            setupOf({ paces: [80, 83, 86], reliability: 0.8, balance: raceBalance, seed: 3 }),
          ),
          raceBalance,
        );

      expect(raced({ ...noisy, overtaking: withPassChance.overtaking })).toEqual(raced(noisy));
    });

    it('plays out the same for the same seed, lap by lap or straight to the flag', () => {
      const setup = setupOf({ paces: [80, 82, 84, 83], balance: withPassChance });

      for (let seed = 0; seed < 20; seed++) {
        const race = createRace({ ...setup, seed });
        expect(runToFlag(race, withPassChance)).toEqual(stepLapsToFlag(race, withPassChance));
      }
    });
  });

  it('lets a car past about as often as its even pass chance says', () => {
    /* A car 0.25 s quicker, half the 0.5 s of an even chance: (1/2)³ to 1, so 1 in 9. */
    const evenAtHalfASecond: RaceBalance = {
      ...oneCompound,
      overtaking: {
        gapThresholdInSeconds: 1,
        evenPassChanceDeltaInSeconds: 0.5,
        followingGapInSeconds: 0.3,
      },
    };
    const passShare = (paces: readonly number[]) => {
      const races = 2000;
      let passes = 0;
      for (let seed = 0; seed < races; seed++) {
        const race = createRace(setupOf({ paces, balance: evenAtHalfASecond, seed }));
        if (order(stepLap(race, evenAtHalfASecond))[0] === 'b') passes += 1;
      }
      return passes / races;
    };

    expect(Math.abs(passShare([80, 82.5]) - 1 / 9)).toBeLessThan(0.025);
    expect(Math.abs(passShare([80, 85]) - 1 / 2)).toBeLessThan(0.04);
    expect(passShare([80, 80])).toBe(0);
    expect(passShare([83, 80])).toBe(0);
  });

  it('slows the lap after a stop by the out-lap loss, and no other lap', () => {
    const coldTyres = { ...balance, tyres: { ...balance.tyres, outLapLossInSeconds: 0.7 } };
    const states = lapsToFlag(
      createRace(setupOf({ paces: [80], balance: coldTyres, strategies: { a: oneStop(3) } })),
      coldTyres,
    );
    const raceTimes = states.map((race) => carOf(race, 'a').raceTimeInSeconds);
    const lapTimes = raceTimes.slice(1).map((time, i) => time - (raceTimes[i] ?? 0));
    const medium = softLap(80) + 0.5;
    const hard = softLap(80) + 1;

    [medium, medium, medium + 20, hard + 0.7, hard, hard].forEach((expected, i) =>
      expect(lapTimes[i]).toBeCloseTo(expected),
    );
  });

  it('lets each car pass at most one car a lap', () => {
    const race = stepLap(createRace(setupOf({ paces: [80, 80, 95] })), oneCompound);
    expect(order(race)).toEqual(['a', 'c', 'b']);
  });

  it('keeps race times in running order, every car on track at least a following gap apart', () => {
    const noisy = oneCompound;
    setLapNoise(0.4);
    let race = createRace(setupOf({ paces: [80, 84, 82, 86, 81, 85], balance: noisy }));
    while (!isRaceFinished(race)) {
      race = stepLap(race, noisy);
      const times = race.cars.map((car) => car.raceTimeInSeconds);
      times
        .slice(1)
        .forEach((time, i) => expect(time - (times[i] ?? 0)).toBeGreaterThanOrEqual(0.3 - 1e-9));
    }
  });

  it('lets cars past a car in the pits, which rejoins by its race time', () => {
    const start = createRace(
      setupOf({
        paces: [80, 80, 80],
        balance,
        strategies: { a: oneStop(1), b: oneStop(8), c: oneStop(8) },
      }),
    );
    const race = stepLap(start, balance);

    expect(order(race)).toEqual(['b', 'c', 'a']);
    expect(carOf(race, 'a').raceTimeInSeconds).toBeCloseTo(softLap(80) + 0.5 + 20);
  });

  it('retires cars that break down, behind the running cars, the latest to retire first', () => {
    const allBreak = stepLap(
      createRace(setupOf({ paces: [80, 80, 80], reliability: 0 })),
      oneCompound,
    );

    expect(allBreak.cars.map((car) => car.retiredOnLap)).toEqual([1, 1, 1]);
    expect(order(allBreak)).toEqual(['a', 'b', 'c']);
    expect(allBreak.cars.map((car) => car.raceTimeInSeconds)).toEqual([0, 0.5, 1]);

    const finished = stepLapsToFlag(createRace(setupOf({ paces: [80, 80, 80] })));
    expect(finished.cars.every((car) => car.retiredOnLap === null)).toBe(true);
  });

  it('breaks cars down about as often as their reliability says over a race', () => {
    let finishes = 0;
    const races = 2000;
    for (let seed = 0; seed < races; seed++) {
      const race = stepLapsToFlag(createRace(setupOf({ paces: [80], reliability: 0.7, seed })));
      if (race.cars[0]?.retiredOnLap === null) finishes += 1;
    }
    expect(finishes / races).toBeGreaterThan(0.66);
    expect(finishes / races).toBeLessThan(0.74);
  });

  it('spreads lap noise with the standard deviation asked for, never beyond its bounds', () => {
    const noisy = oneCompound;
    setLapNoise(0.2);
    const deviations: number[] = [];
    for (let seed = 0; seed < 200; seed++) {
      let race = createRace(setupOf({ paces: [80], balance: noisy, seed }));
      while (!isRaceFinished(race)) {
        const before = carOf(race, 'a').raceTimeInSeconds;
        race = stepLap(race, noisy);
        deviations.push(carOf(race, 'a').raceTimeInSeconds - before - softLap(80));
      }
    }
    const spread = Math.sqrt(
      deviations.reduce((sum, value) => sum + value * value, 0) / deviations.length,
    );

    expect(spread).toBeGreaterThan(0.18);
    expect(spread).toBeLessThan(0.22);
    expect(Math.max(...deviations.map(Math.abs))).toBeLessThanOrEqual(0.2 * Math.sqrt(6));
  });

  it('plays out the same for the same seed and actions', () => {
    const noisy = { ...balance, raceNoise: 2 };
    setLapNoise(0.3);
    const setup = setupOf({
      paces: [84, 82, 86, 80],
      reliability: 0.8,
      balance: noisy,
      strategies: { a: oneStop(4), b: oneStop(5), c: oneStop(6), d: oneStop(3) },
    });

    expect(stepLapsToFlag(createRace(setup), noisy)).toEqual(
      stepLapsToFlag(createRace(setup), noisy),
    );
  });

  it("never changes another car's luck when one car changes its strategy", () => {
    /* Cars far apart, so traffic cannot link them: only their draws could. */
    setLapNoise(0.3);
    const noisy = {
      ...balance,
      raceNoise: 2,
      start: { gapInSecondsPerGridSlot: 500 },
    };
    const raced = (stopLap: number) =>
      stepLapsToFlag(
        createRace(
          setupOf({
            paces: [80, 80, 80],
            reliability: 0.9,
            balance: noisy,
            strategies: { a: oneStop(5), b: oneStop(stopLap), c: oneStop(5) },
          }),
        ),
        noisy,
      );

    expect(carOf(raced(2), 'b')).not.toEqual(carOf(raced(8), 'b'));
    expect(carOf(raced(2), 'a')).toEqual(carOf(raced(8), 'a'));
    expect(carOf(raced(2), 'c')).toEqual(carOf(raced(8), 'c'));
  });

  it('refuses a car with no starting tyre, and any lap after the flag', () => {
    const race = createRace(setupOf());
    const untyred: RaceState = {
      ...race,
      cars: race.cars.map((car) => ({ ...car, startingCompound: null })),
    };
    expect(() => stepLap(untyred, oneCompound)).toThrow(/no starting tyre/);

    const finished = stepLapsToFlag(race);
    expect(isRaceFinished(finished)).toBe(true);
    expect(() => stepLap(finished, oneCompound)).toThrow(/already over/);
  });
});

describe('a certain pass advantage', () => {
  const even: RaceBalance = {
    ...oneCompound,
    overtaking: {
      gapThresholdInSeconds: 1,
      evenPassChanceDeltaInSeconds: 0.5,
      certainPassAdvantageInSeconds: 1.5,
      followingGapInSeconds: 0.3,
    },
  };
  const chanceAt = (pace: number) => {
    const [ahead, behind] = createRace(setupOf({ paces: [80, pace], balance: even })).cars;
    return passOddsOnNextLap(behind as CarState, ahead as CarState, dryTrack, even).passChance;
  };

  it('keeps the even chance, and makes the pass certain from that advantage on', () => {
    expect(chanceAt(85)).toBeCloseTo(0.5);
    expect(chanceAt(95.1)).toBe(1);
    expect(chanceAt(99)).toBe(1);
  });

  it('climbs towards certain below it', () => {
    /* 1 s quicker: odds of 8, doubled by (1.5 - 0.5) / (1.5 - 1). */
    expect(chanceAt(90)).toBeCloseTo(16 / 17);
  });
});

describe('passOddsOnNextLap', () => {
  const withPassChance: RaceBalance = {
    ...balance,
    overtaking: { ...balance.overtaking, passChanceDeltaInSeconds: 0.6 },
    tyres: { ...balance.tyres, outLapLossInSeconds: 0.7 },
  };
  /* Car b's odds against car a, half a second ahead on the grid. */
  const oddsOf = (
    paces: readonly number[],
    raceBalance: RaceBalance = withPassChance,
    changes: Partial<CarState> = {},
  ) => {
    const race = createRace(
      setupOf({ paces, balance: { ...raceBalance, pitRules: { minimumDryCompounds: 1 } } }),
    );
    return passOddsOnNextLap(
      carOf(race, 'b'),
      { ...carOf(race, 'a'), ...changes },
      dryTrack,
      raceBalance,
    );
  };

  const chanceOf = (...inputs: Parameters<typeof oddsOf>) => oddsOf(...inputs).passChance;

  it('gives how much quicker the car is on pace and tyres, negative when slower', () => {
    const onOutLap = { stopsMade: [{ lap: 1, compound: 'soft' }] } as const;

    expect(oddsOf([80, 83]).advantageInSeconds).toBeCloseTo(0.3);
    expect(oddsOf([83, 80]).advantageInSeconds).toBeCloseTo(-0.3);
    expect(oddsOf([80, 80], withPassChance, onOutLap).advantageInSeconds).toBeCloseTo(0.7);
    /* Out of reach too, to show whether it is catching up. */
    expect(
      oddsOf([80, 83], withPassChance, { raceTimeInSeconds: -1 }).advantageInSeconds,
    ).toBeCloseTo(0.3);
  });

  it('is the pass chance up to the pace delta, and certain above it', () => {
    /* 0.3 s quicker: (0.3 / 0.6)². The pace delta is 0.5 s. */
    expect(chanceOf([80, 83])).toBeCloseTo(0.25);
    expect(chanceOf([80, 90])).toBe(1);
  });

  it('is 0 for a car that is no quicker, or without a pass chance in the balance', () => {
    expect(chanceOf([83, 80])).toBe(0);
    expect(chanceOf([80, 83], balance)).toBe(0);
  });

  describe('with an even pass chance', () => {
    const chanceByAdvantage = (advantageInSeconds: number) =>
      chanceOf([80, 80 + advantageInSeconds * 10], {
        ...balance,
        overtaking: {
          gapThresholdInSeconds: 1,
          evenPassChanceDeltaInSeconds: 0.5,
          followingGapInSeconds: 0.3,
        },
      }) ?? NaN;

    it('is 50% at its advantage, and 0 for a car that is no quicker', () => {
      expect(chanceByAdvantage(0.5)).toBeCloseTo(0.5);
      expect(chanceByAdvantage(0)).toBe(0);
      expect(chanceByAdvantage(-0.3)).toBe(0);
    });

    it('climbs smoothly the quicker the car is, never jumping and never certain', () => {
      const chances = Array.from({ length: 19 }, (_, tenths) => chanceByAdvantage(tenths / 10));
      const steps = chances.slice(1).map((chance, i) => chance - (chances[i] ?? 0));

      expect(steps.every((step) => step > 0)).toBe(true);
      expect(Math.max(...steps)).toBeLessThan(0.2);
      expect(chances.at(-1)).toBeLessThan(1);
    });

    it('replaces the pace delta where a balance has both', () => {
      const both = {
        ...balance,
        overtaking: { ...balance.overtaking, evenPassChanceDeltaInSeconds: 0.5 },
      };

      expect(chanceOf([80, 90], both)).toBeCloseTo(8 / 9);
    });
  });

  it('is null for a car too far behind to try', () => {
    expect(chanceOf([80, 90], withPassChance, { raceTimeInSeconds: -1 })).toBeNull();
  });

  it('is how often the race lets the car past', () => {
    const raceBalance = { ...withPassChance, pitRules: { minimumDryCompounds: 1 } };
    const races = 2000;
    let passes = 0;
    for (let seed = 0; seed < races; seed++) {
      const race = createRace(setupOf({ paces: [80, 82.4], balance: raceBalance, seed }));
      if (order(stepLap(race, raceBalance))[0] === 'b') passes += 1;
    }

    expect(Math.abs(passes / races - (chanceOf([80, 82.4]) ?? 0))).toBeLessThan(0.03);
  });
});

describe('passOddsOnNextLap with battles', () => {
  const withBattles: RaceBalance = {
    ...balance,
    overtaking: {
      gapThresholdInSeconds: 1,
      evenPassChanceDeltaInSeconds: 0.5,
      followingGapInSeconds: 0.3,
      battles: {
        towInSeconds: 0,
        dirtyAirInSecondsPerLap: 0,
        fightLossInSeconds: 0,
        deniedMovesPerPass: 0,
        fightBack: { advantageInSeconds: 0.4, laps: 3 },
      },
    },
  };
  /* Car ann, `gapInSeconds` behind car bob and 0.1 s a lap quicker. */
  const carsAt = (gapInSeconds: number) => {
    const race = createRace(setupOf({ paces: [80, 81], balance: oneCompound }));
    const [ahead, chasing] = race.cars as [CarState, CarState];
    return {
      ahead,
      chasing: { ...chasing, raceTimeInSeconds: ahead.raceTimeInSeconds + gapInSeconds },
    };
  };

  beforeEach(() => {
    vi.mocked(overtakingSpotsOf).mockReturnValue([{ at: 0.4, strength: 2 }]);
  });
  afterEach(() => {
    vi.mocked(overtakingSpotsOf).mockReset();
  });

  it('adds the fight-back against the car that passed it, and no other', () => {
    const { ahead, chasing } = carsAt(0.5);
    const oddsWith = (againstDriverId: string) =>
      passOddsOnNextLap(
        { ...chasing, fightBack: { againstDriverId, lapsLeft: 1 } },
        ahead,
        dryTrack,
        withBattles,
      ).passChance;
    const without = passOddsOnNextLap(chasing, ahead, dryTrack, withBattles).passChance ?? 0;

    /* 0.1 s quicker, and 0.5 s with the fight-back: the even chance. */
    expect(oddsWith(ahead.entry.driverId)).toBeCloseTo(0.5);
    expect(oddsWith('someone-else')).toBeCloseTo(without);
    expect(without).toBeLessThan(0.05);
  });

  it('has no chance to give a car too far behind', () => {
    const { ahead, chasing } = carsAt(2);

    expect(passOddsOnNextLap(chasing, ahead, dryTrack, withBattles).passChance).toBeNull();
  });
});

describe('the fastest lap', () => {
  /* On medium, half a second a lap slower, until the stop on lap 3, then on soft. */
  const strategies = {
    a: { startingCompound: 'medium', stops: [{ lap: 3, compound: 'soft' }] },
  } as const;
  const race = createRace(setupOf({ paces: [80], strategies }));
  const fastestAfter = (laps: number) => stepLaps(race, laps).fastestLap;

  it('is null on the grid, then the quickest lap so far', () => {
    expect(race.fastestLap).toBeNull();
    expect(fastestAfter(3)).toMatchObject({
      driverId: 'a',
      lap: 1,
      lapTimeInSeconds: 92.4,
    });
    expect(fastestAfter(4)).toMatchObject({ driverId: 'a', lap: 4, lapTimeInSeconds: 91.9 });
  });

  it('stays with whoever set it first when it is only equalled', () => {
    expect(fastestAfter(circuit.laps)?.lap).toBe(4);
    const { fastestLap } = stepLapsToFlag(createRace(setupOf({ paces: [80, 80] })));
    expect(fastestLap).toMatchObject({ driverId: 'a', lap: 1 });
  });

  it('is kept when the car that set it retires', () => {
    const afterLapOne = stepLap(race, oneCompound);
    const [car] = afterLapOne.cars;
    if (!car) throw new Error('The race has a car');
    const breakingDown = { ...afterLapOne, cars: [{ ...car, failureChancePerLap: 1 }] };

    const next = stepLap(breakingDown, oneCompound);

    expect(carOf(next, 'a').retiredOnLap).toBe(2);
    expect(next.fastestLap).toEqual(afterLapOne.fastestLap);
  });
});

describe('runToFlag', () => {
  /* Noise, failures and stops, so the race has something of everything to agree on. */
  const noisy = { ...balance, raceNoise: 2 };
  beforeEach(() => setLapNoise(0.3));
  const setup = setupOf({
    paces: [84, 82, 86, 80],
    reliability: 0.8,
    balance: noisy,
    strategies: { a: oneStop(4), b: oneStop(5), c: oneStop(6), d: oneStop(3) },
  });

  it('ends the race just as running it lap by lap does', () => {
    for (let seed = 0; seed < 20; seed++) {
      const race = createRace({ ...setup, seed });
      expect(runToFlag(race, noisy)).toEqual(stepLapsToFlag(race, noisy));
    }
  });

  it('runs only the laps still to come of a race under way', () => {
    const underWay = stepLaps(createRace(setup), 4, noisy);

    expect(runToFlag(underWay, noisy)).toEqual(stepLapsToFlag(createRace(setup), noisy));
  });

  it('leaves the state it was given unchanged, and gives a finished race back as it was', () => {
    const race = createRace(setup);
    const before = structuredClone(race);
    const finished = runToFlag(race, noisy);

    expect(race).toEqual(before);
    expect(isRaceFinished(finished)).toBe(true);
    expect(runToFlag(finished, noisy)).toEqual(finished);
    expect(runToFlag(finished, noisy)).not.toBe(finished);
  });
});

describe('lapsToFlag', () => {
  const noisy = { ...balance, raceNoise: 2 };
  beforeEach(() => setLapNoise(0.3));
  const setup = setupOf({
    paces: [84, 82, 86, 80],
    reliability: 0.8,
    balance: noisy,
    strategies: { a: oneStop(4), b: oneStop(5), c: oneStop(6), d: oneStop(3) },
  });

  it('gives the race as it is, then the race after each lap, ending where runToFlag ends', () => {
    for (let seed = 0; seed < 5; seed++) {
      const race = createRace({ ...setup, seed });
      const states = lapsToFlag(race, noisy);

      expect(states).toHaveLength(circuit.laps + 1);
      expect(states[0]).toBe(race);
      states.forEach((state, lap) => {
        expect(state).toEqual(stepLaps(race, lap, noisy));
      });
      expect(states.at(-1)).toEqual(runToFlag(race, noisy));
    }
  });

  it('starts from a race under way, and gives a finished race only itself', () => {
    const underWay = stepLaps(createRace(setup), 4, noisy);
    const finished = runToFlag(underWay, noisy);

    expect(lapsToFlag(underWay, noisy).map((state) => state.lapsCompleted)).toEqual([
      4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(lapsToFlag(finished, noisy)).toEqual([finished]);
  });
});

describe('raceResultOf', () => {
  const grid = gridOf(4);
  const [a, b, c, d] = grid;
  if (!a || !b || !c || !d) throw new Error('The grid has four cars');
  const finished = runToFlag(createRace(setupOf({ paces: [80, 80, 80, 80] })), oneCompound);
  const carAt = (
    entry: Entry,
    gridSlot: number,
    raced: Pick<CarState, 'raceTimeInSeconds' | 'retiredOnLap' | 'stopsMade'>,
  ): CarState => ({
    ...carOf(finished, entry.driverId),
    gridSlot,
    startingCompound: 'soft',
    ...raced,
  });
  /*
   * At the flag: c and a running, in that order, then d (out on lap 7) and b (out on lap 3). The
   * race times are round values, so the gaps can be read off them.
   */
  const atTheFlag: RaceState = {
    ...finished,
    safetyCars: [
      { calledOnLap: 1, calledAtInSeconds: 60, lastLap: 3, firstPitEntryLaps: {}, joinsOnLap: 2 },
    ],
    fastestLap: { driverId: 'a', lap: 2, lapTimeInSeconds: 88.123, completedAtInSeconds: 180 },
    cars: [
      carAt(c, 2, {
        raceTimeInSeconds: 900,
        retiredOnLap: null,
        stopsMade: [{ lap: 5, compound: 'medium' }],
      }),
      carAt(a, 0, {
        raceTimeInSeconds: 912.3456,
        retiredOnLap: null,
        stopsMade: [
          { lap: 3, compound: 'hard' },
          { lap: 6, compound: 'soft' },
        ],
      }),
      carAt(d, 3, {
        raceTimeInSeconds: 540,
        retiredOnLap: 7,
        stopsMade: [{ lap: 4, compound: 'hard' }],
      }),
      carAt(b, 1, { raceTimeInSeconds: 180, retiredOnLap: 3, stopsMade: [] }),
    ],
  };

  it('classifies the running cars in finishing order, and lists the grid by grid slot', () => {
    const result = raceResultOf(atTheFlag, [], balance);

    expect(result.circuitId).toBe('test-ring');
    expect(result.grid).toEqual([a, b, c, d]);
    expect(result.classified).toEqual([c, a]);
  });

  it('keeps the retired cars in the order of the race state, the latest to retire first', () => {
    expect(raceResultOf(atTheFlag, [], balance).retired).toEqual([d, b]);
  });

  it('details each car in the order of the result: strategy codes, retirement laps and gaps', () => {
    expect(raceResultOf(atTheFlag, [], balance).details).toEqual({
      strategyCodes: ['S5M', 'S3H6S', 'S4H', 'S'],
      retiredOnLaps: [7, 3],
      retirementCauses: ['mechanical', 'mechanical'],
      gapsToLeaderInSeconds: [0, 12.346],
      fastestLap: { driverId: 'a', lap: 2, lapTimeInSeconds: 88.123 },
      safetyCars: [{ calledOnLap: 1, lastLap: 3 }],
      penalties: [],
      wetRace: false,
    });
  });

  it('labels a race wet with one lap quicker on intermediates', () => {
    const rainedOn = (...wetnessByLap: number[]) =>
      raceResultOf({ ...atTheFlag, weather: { showers: [], wetnessByLap } }, [], balance);

    expect(rainedOn(0, 0.3, 0).details?.wetRace).toBe(true);
    expect(rainedOn(0, 0.2, 0).details?.wetRace).toBe(false);
  });

  describe('with penalties', () => {
    const penaltyOf = (driverId: string, penalty: Partial<Penalty> = {}): Penalty => ({
      driverId,
      givenOnLap: 2,
      sizeInSeconds: 10,
      servedOnLap: null,
      ...penalty,
    });
    const resultWith = (...penalties: Penalty[]) =>
      raceResultOf({ ...atTheFlag, penalties }, [], balance);

    it('adds those not served to the time at the flag, for the order and the gaps', () => {
      const penalties = [penaltyOf('c'), penaltyOf('c', { sizeInSeconds: 5 })];
      const result = resultWith(...penalties);

      expect(result.classified).toEqual([a, c]);
      expect(result.details).toMatchObject({
        strategyCodes: ['S3H6S', 'S5M', 'S4H', 'S'],
        gapsToLeaderInSeconds: [0, 2.654],
        penalties,
      });
      expect(raceResultSchema.safeParse(result).success).toBe(true);
    });

    it('counts in the gap of a winner who keeps the win', () => {
      const result = resultWith(penaltyOf('c'));

      expect(result.classified).toEqual([c, a]);
      expect(result.details?.gapsToLeaderInSeconds).toEqual([0, 2.346]);
    });

    it('adds nothing for one already served', () => {
      const result = resultWith(penaltyOf('c', { sizeInSeconds: 20, servedOnLap: 5 }));

      expect(result.classified).toEqual([c, a]);
      expect(result.details?.gapsToLeaderInSeconds).toEqual([0, 12.346]);
    });
  });

  it('codes the stops each car made, which for a car still running are all it planned', () => {
    const race = runToFlag(
      createRace(setupOf({ balance, strategies: { a: oneStop(4), b: oneStop(6) } })),
      balance,
    );

    const result = raceResultOf(race, [], balance);
    const codeByDriver = Object.fromEntries(
      result.classified.map((car, index) => [car.driverId, result.details?.strategyCodes[index]]),
    );

    expect(codeByDriver).toEqual({ a: 'M4H', b: 'M6H' });
  });

  it('records the qualifying failures as given, in a result the schema accepts', () => {
    const result = raceResultOf(atTheFlag, [d], balance);

    expect(result.qualifyingFailures).toEqual([d]);
    expect(raceResultSchema.parse(result)).toEqual(result);
  });

  describe('against the two-compound rule', () => {
    /* At the flag: a, c and d running, in that order, b out on lap 3. Only c raced on one compound. */
    const withOneCompoundFinisher: RaceState = {
      ...atTheFlag,
      cars: [
        carAt(a, 0, {
          raceTimeInSeconds: 900,
          retiredOnLap: null,
          stopsMade: [{ lap: 5, compound: 'medium' }],
        }),
        carAt(c, 2, {
          raceTimeInSeconds: 904,
          retiredOnLap: null,
          stopsMade: [{ lap: 6, compound: 'soft' }],
        }),
        carAt(d, 3, {
          raceTimeInSeconds: 910.5,
          retiredOnLap: null,
          stopsMade: [{ lap: 4, compound: 'hard' }],
        }),
        carAt(b, 1, { raceTimeInSeconds: 180, retiredOnLap: 3, stopsMade: [] }),
      ],
    };
    const result = raceResultOf(withOneCompoundFinisher, [], balance);

    it('disqualifies a car that takes the flag on one compound, and moves the cars behind up', () => {
      expect(result.classified).toEqual([a, d]);
      expect(result.disqualified).toEqual([c]);
      expect(result.retired).toEqual([b]);
    });

    it('details the disqualified cars last, with no gap, in a result the schema accepts', () => {
      expect(result.details).toEqual({
        strategyCodes: ['S5M', 'S4H', 'S', 'S6S'],
        retiredOnLaps: [3],
        retirementCauses: ['mechanical'],
        gapsToLeaderInSeconds: [0, 10.5],
        fastestLap: { driverId: 'a', lap: 2, lapTimeInSeconds: 88.123 },
        safetyCars: [{ calledOnLap: 1, lastLap: 3 }],
        penalties: [],
        wetRace: false,
      });
      expect(raceResultSchema.parse(result)).toEqual(result);
    });

    it('keeps a car that broke down on one compound retired, not disqualified', () => {
      expect(result.retired).toContainEqual(b);
      expect(result.disqualified).not.toContainEqual(b);
    });

    it('lists no disqualified cars at all when every finisher meets the rule', () => {
      expect(raceResultOf(atTheFlag, [], balance)).not.toHaveProperty('disqualified');
    });

    it('disqualifies nobody when the pit rules ask for one compound', () => {
      const lenient = raceResultOf(withOneCompoundFinisher, [], oneCompound);

      expect(lenient.classified).toEqual([a, c, d]);
      expect(lenient).not.toHaveProperty('disqualified');
    });

    it('disqualifies every finisher in finishing order when none meets the rule', () => {
      const allOnSofts: RaceState = {
        ...withOneCompoundFinisher,
        cars: withOneCompoundFinisher.cars.map((car) => ({ ...car, stopsMade: [] })),
      };
      const everyoneOut = raceResultOf(allOnSofts, [], balance);

      expect(everyoneOut.classified).toEqual([]);
      expect(everyoneOut.disqualified).toEqual([a, c, d]);
      expect(everyoneOut.details?.gapsToLeaderInSeconds).toEqual([]);
    });
  });

  it('refuses a race before the flag, or qualifying failures that are not the back of the grid', () => {
    expect(() => raceResultOf({ ...atTheFlag, lapsCompleted: 9 }, [], balance)).toThrow(/not over/);
    expect(() => raceResultOf(atTheFlag, [a], balance)).toThrow(/back of the grid/);
    expect(() => raceResultOf(atTheFlag, [d, c], balance)).toThrow(/back of the grid/);
  });
});

describe('breaksPitRules', () => {
  const twoCompounds = balance.pitRules;
  const car = (
    raced: Partial<Pick<CarState, 'retiredOnLap' | 'startingCompound' | 'stopsMade'>>,
  ): Pick<CarState, 'retiredOnLap' | 'startingCompound' | 'stopsMade'> => ({
    retiredOnLap: null,
    startingCompound: 'medium',
    stopsMade: [],
    ...raced,
  });

  it('is broken by a running car on fewer compounds than the rules ask for', () => {
    expect(breaksPitRules(car({}), twoCompounds)).toBe(true);
    expect(breaksPitRules(car({ stopsMade: [{ lap: 4, compound: 'medium' }] }), twoCompounds)).toBe(
      true,
    );
  });

  it('is met once a stop puts the car on another compound, even for the last laps only', () => {
    expect(breaksPitRules(car({ stopsMade: [{ lap: 9, compound: 'hard' }] }), twoCompounds)).toBe(
      false,
    );
  });

  it('is never broken by a car that broke down, or under a one-compound rule', () => {
    expect(breaksPitRules(car({ retiredOnLap: 6 }), twoCompounds)).toBe(false);
    expect(breaksPitRules(car({}), oneCompound.pitRules)).toBe(false);
  });

  it('is never broken by a car that has raced on intermediates or full wets', () => {
    expect(breaksPitRules(car({ startingCompound: 'wet' }), twoCompounds)).toBe(false);
    expect(
      breaksPitRules(car({ stopsMade: [{ lap: 4, compound: 'intermediate' }] }), twoCompounds),
    ).toBe(false);
  });
});

describe('weather', () => {
  const onWetness = (race: RaceState, wetness: number): RaceState => ({
    ...race,
    weather: { showers: [], wetnessByLap: Array<number>(circuit.laps).fill(wetness) },
  });
  /* Every car racing at overtaking spots, with noise, failures, errors and a lot of rain. */
  const eventful: RaceBalance = {
    ...oneCompound,
    raceNoise: 1,
    overtaking: {
      ...oneCompound.overtaking,
      evenPassChanceDeltaInSeconds: 0.5,
      battles: {
        towInSeconds: 0.5,
        dirtyAirInSecondsPerLap: 0.2,
        fightLossInSeconds: 0.1,
        deniedMovesPerPass: 1,
      },
    },
    errors: { ...oneCompound.errors, wideMomentChancePerRace: 0.5, spinChancePerRace: 0.3 },
    weather: { ...oneCompound.weather, rainChanceMultiplier: 10 },
  };
  const eventfulSetup = (raceBalance: RaceBalance, seed: number) =>
    setupOf({
      paces: [80, 82, 84, 86],
      reliability: 0.8,
      balance: raceBalance,
      seed,
      circuit: { ...circuit, id: 'albert-park', rainChance: 1 },
    });
  /* A seed it rains on. */
  const rainySeed = Array.from({ length: 50 }, (_, seed) => seed).find(
    (seed) => createRace(eventfulSetup(eventful, seed)).weather.showers.length > 0,
  ) as number;

  it('is dry on every lap while the balance turns rain off', () => {
    const wettest = { ...circuit, rainChance: 1 };

    expect(createRace(setupOf({ circuit: wettest })).weather).toEqual({
      showers: [],
      wetnessByLap: Array(circuit.laps).fill(0),
    });
  });

  it('is known from the seed before the race is', () => {
    const setup = eventfulSetup(eventful, rainySeed);

    expect(createRace(setup).weather).toEqual(raceWeatherOf(rainySeed, setup.circuit, 4, eventful));
  });

  it('gives every car the same track on a lap, and slows it by what its tyres lose there', () => {
    const strategies = { b: { startingCompound: 'intermediate', stops: [] } } as const;
    /* Stops too slow for a team to make one. */
    const noStopsHere = { ...circuit, pitLossInSeconds: 1000 };
    const race = onWetness(createRace(setupOf({ strategies, circuit: noStopsHere })), 0.5);
    const after = stepLap(race, oneCompound);

    expect(carOf(after, 'a').cleanAirLastLapInSeconds).toBeCloseTo(softLap(80) + 13.5);
    expect(carOf(after, 'b').cleanAirLastLapInSeconds).toBeCloseTo(softLap(80) + 9);
  });

  it('counts in the odds of passing', () => {
    const strategies = { b: { startingCompound: 'intermediate', stops: [] } } as const;
    const race = createRace(setupOf({ strategies }));
    const advantageOn = (wetness: number) =>
      passOddsOnNextLap(carOf(race, 'b'), carOf(race, 'a'), { circuit, wetness }, oneCompound)
        .advantageInSeconds;

    expect(advantageOn(0)).toBeCloseTo(-4.5);
    expect(advantageOn(0.5)).toBeCloseTo(4.5);
  });

  it('moves no other roll: rain that costs nothing leaves the race as it was', () => {
    const harmless: RaceBalance = {
      ...eventful,
      errors: {
        ...eventful.errors,
        wetTimeLossMultiplier: 1,
        wetRetirementMultiplier: 1,
        wrongTyreMultiplier: 1,
      },
      tyres: {
        ...eventful.tyres,
        wetTrack: {
          ...eventful.tyres.wetTrack,
          slickLossInSeconds: 0,
          intermediateLossInSeconds: 0,
          wetLossInSeconds: 0,
        },
      },
    };
    const dry = { ...harmless, weather: { ...harmless.weather, rainChanceMultiplier: 0 } };
    const raced = (raceBalance: RaceBalance) =>
      runToFlag(createRace(eventfulSetup(raceBalance, rainySeed)), raceBalance);
    const inRain = raced(harmless);
    const inTheDry = raced(dry);

    expect(inRain.weather).not.toEqual(inTheDry.weather);
    expect(inRain.cars).toEqual(inTheDry.cars);
  });

  describe('has each team plan its stops on the forecast', () => {
    /* Dry for five laps, then very wet: full wets gain 20 s or more a lap on slicks. */
    const rainFromLap6 = Array.from({ length: circuit.laps }, (_, index) => (index < 5 ? 0 : 1));
    const inRain = (race: RaceState): RaceState => ({
      ...race,
      weather: { showers: [], wetnessByLap: rainFromLap6 },
    });
    const missingBy = (maxWeatherStopLapShift: number): RaceBalance => ({
      ...oneCompound,
      aiStrategy: { ...oneCompound.aiStrategy, maxWeatherStopLapShift },
    });
    const paces = [80, 80, 80, 80, 80, 80];
    const nextStops = (race: RaceState) => race.cars.map((car) => car.plannedStops[0]);

    it('as the race starts, whatever it planned before it', () => {
      const exact = missingBy(0);
      const strategies = Object.fromEntries(
        gridOf(paces.length).map(({ driverId }) => [driverId, oneStop(3)]),
      );
      const start = inRain(createRace(setupOf({ paces, strategies })));

      expect(nextStops(start).every((stop) => stop?.lap === 3)).toBe(true);
      expect(nextStops(stepLap(start, exact))).toEqual(
        paces.map(() => ({ lap: 5, compound: 'wet' })),
      );
      expect(runToFlag(start, exact).cars.map((car) => car.stopsMade.length)).toEqual(
        paces.map(() => 1),
      );
    });

    it('missing the best lap by its own roll, the same for the same seed', () => {
      const missing = missingBy(2);
      const lapsOn = (seed: number) =>
        nextStops(stepLap(inRain(createRace(setupOf({ paces, seed }))), missing)).map(
          (stop) => stop?.lap ?? 0,
        );
      const laps = Array.from({ length: 20 }, (_, seed) => lapsOn(seed));

      expect(lapsOn(3)).toEqual(laps[3]);
      expect(new Set(laps.flat())).toEqual(new Set([3, 4, 5, 6, 7]));
      expect(laps.some((ofRace) => new Set(ofRace).size > 1)).toBe(true);
    });

    it('again after each stop, for the rain still to come', () => {
      const exact = missingBy(0);
      const strategies = { a: oneStop(2) };
      const start = inRain(createRace(setupOf({ strategies })));
      /* Its player has it keep to the plan as the race starts. */
      const afterFirst = stepLap(start, exact, { calledDriverId: 'a' });
      const afterStop = stepLaps(afterFirst, 1, exact);

      expect(carOf(afterFirst, 'a').plannedStops).toEqual(oneStop(2).stops);
      expect(carOf(afterStop, 'a').stopsMade).toHaveLength(1);
      expect(carOf(stepLap(afterStop, exact), 'a').plannedStops).toEqual([
        { lap: 5, compound: 'wet' },
      ]);
    });

    it('and leaves the plans alone once the track stays dry', () => {
      const start = createRace(setupOf({ strategies: { a: oneStop(3) } }));

      expect(carOf(stepLap(start, missingBy(2)), 'a').plannedStops).toEqual(oneStop(3).stops);
    });
  });

  it('plays out the same lap by lap or straight to the flag', () => {
    const race = createRace(eventfulSetup(eventful, rainySeed));

    expect(stepLapsToFlag(race, eventful)).toEqual(runToFlag(race, eventful));
  });
});

describe('held-up gaps', () => {
  it('holds a car up by the noisy following gap of its own lap', () => {
    vi.mocked(noisyFollowingGapInSeconds).mockReturnValue(0.42);

    const race = stepLap(
      createRace(setupOf({ paces: [80, 83], balance: oneCompound })),
      oneCompound,
    );

    const [leader, follower] = race.cars;
    expect((follower?.raceTimeInSeconds ?? NaN) - (leader?.raceTimeInSeconds ?? NaN)).toBeCloseTo(
      0.42,
      10,
    );
  });
});

describe('crashes', () => {
  /* The first of the circuit's spots sees a move from any car close behind. */
  const crashing = (contactChanceAtEqualPace: number): RaceBalance => ({
    ...oneCompound,
    overtaking: {
      ...oneCompound.overtaking,
      evenPassChanceDeltaInSeconds: 0.5,
      battles: {
        towInSeconds: 0.5,
        dirtyAirInSecondsPerLap: 0,
        fightLossInSeconds: 0,
        deniedMovesPerPass: 100,
      },
    },
    crashes: {
      ...oneCompound.crashes,
      contactChanceAtEqualPace,
      oneRetiresShare: 0,
      bothRetireShare: 1,
    },
  });
  const raced = (raceBalance: RaceBalance, crashesEnabled?: boolean) => {
    const setup = setupOf({
      paces: [80, 80, 80, 80],
      balance: raceBalance,
      circuit: { ...circuit, id: 'albert-park' },
    });
    return stepLapsToFlag(createRace({ ...setup, crashesEnabled }), raceBalance);
  };

  const erring = (errors: Partial<RaceBalance['errors']>): RaceBalance => ({
    ...crashing(0),
    errors: { ...oneCompound.errors, ...errors },
  });

  it('retires a car on its own error, with the cause', () => {
    const race = raced(erring({ retirementChancePerRace: 1 }));

    expect(race.cars.map((car) => car.retirementCause)).toEqual([
      'error',
      'error',
      'error',
      'error',
    ]);
    expect(race.cars.every((car) => car.retiredOnLap === 1)).toBe(true);
  });

  it.each([
    { chance: 'spinChancePerRace', kind: 'error' },
    { chance: 'wideMomentChancePerRace', kind: 'wide-moment' },
  ])('costs a car time on its own error, and it carries on ($chance)', ({ chance, kind }) => {
    const race = raced(erring({ [chance]: 1 }));
    const clean = raced(erring({}));

    expect(race.cars.every((car) => car.retiredOnLap === null)).toBe(true);
    expect(race.cars[0]?.raceTimeInSeconds).toBeGreaterThan(clean.cars[0]?.raceTimeInSeconds ?? 0);
    expect(race.lastLapIncidents?.map((incident) => incident.kind)).toEqual(
      race.cars.map(() => kind),
    );
  });

  it('has drivers err far more in the wet, and most of all on slicks', () => {
    const spinning = erring({ spinChancePerRace: 0.2 });
    const spinsOn = (wetness: number, startingCompound: 'soft' | 'intermediate') => {
      let spins = 0;
      for (let seed = 0; seed < 300; seed++) {
        const setup = setupOf({
          paces: [80, 80, 80, 80],
          strategies: Object.fromEntries(
            ['a', 'b', 'c', 'd'].map((id) => [id, { startingCompound, stops: [] }]),
          ),
          balance: spinning,
          seed,
          circuit: { ...circuit, id: 'albert-park' },
        });
        const weather = { showers: [], wetnessByLap: Array<number>(circuit.laps).fill(wetness) };
        const race = stepLap({ ...createRace(setup), weather }, spinning);
        spins += race.lastLapIncidents?.length ?? 0;
      }
      return spins;
    };
    const dry = spinsOn(0, 'soft');
    const onIntermediates = spinsOn(0.5, 'intermediate');
    const onSlicks = spinsOn(0.5, 'soft');

    expect(dry).toBeGreaterThan(0);
    expect(onIntermediates).toBeGreaterThan(1.4 * dry);
    expect(onSlicks).toBeGreaterThan(1.4 * onIntermediates);
  });

  it('runs a race with crashes off without any driver errors', () => {
    const off = raced(erring({ retirementChancePerRace: 1 }), false);

    const clean = raced(erring({}));

    expect(off.lapsCompleted).toBe(clean.lapsCompleted);
    expect(off.cars.map((car) => car.raceTimeInSeconds)).toEqual(
      clean.cars.map((car) => car.raceTimeInSeconds),
    );
    expect(off.cars.every((car) => car.retiredOnLap === null)).toBe(true);
  });

  it('retires cars that hit each other, with the cause, on the lap it happened', () => {
    const race = raced(crashing(1));
    const retired = race.cars.filter((car) => car.retiredOnLap !== null);

    expect(retired.length).toBeGreaterThanOrEqual(2);
    expect(retired.every((car) => car.retirementCause === 'crash')).toBe(true);
    expect(raceResultOf(race, [], oneCompound).details?.retirementCauses).toEqual(
      retired.map(() => 'crash'),
    );
  });

  it('runs a race with crashes off just as one where contact never happens', () => {
    const off = raced(crashing(1), false);

    expect(off).toEqual({ ...raced(crashing(0)), crashesEnabled: false });
    expect(off.cars.every((car) => car.retiredOnLap === null)).toBe(true);
  });
});

describe('damage', () => {
  const noDamage: CarDamage = {
    permanentInSecondsPerLap: 0,
    frontWingInSecondsPerLap: 0,
    blownTyreInSecondsPerLap: 0,
  };
  const everything: CarDamage = {
    permanentInSecondsPerLap: 0.3,
    frontWingInSecondsPerLap: 2,
    blownTyreInSecondsPerLap: 20,
  };
  /* The race with car a damaged. */
  const withDamaged = (race: RaceState, damage: CarDamage): RaceState => ({
    ...race,
    cars: race.cars.map((car) => (car.entry.driverId === 'a' ? { ...car, damage } : car)),
  });

  describe('a car has', () => {
    const start = (strategies: Readonly<Record<string, Strategy>> = {}) =>
      createRace(setupOf({ strategies }));
    const cleanAirLapOf = (race: RaceState) =>
      carOf(stepLap(race, oneCompound), 'a').cleanAirLastLapInSeconds ?? NaN;

    it('makes every lap slower by what it costs', () => {
      const race = start();

      expect(cleanAirLapOf(withDamaged(race, everything)) - cleanAirLapOf(race)).toBeCloseTo(22.3);
    });

    it('gives the car behind a better chance to pass', () => {
      const race = stepLap(start(), oneCompound);
      const [ahead, behind] = race.cars as [CarState, CarState];
      const damaged = { ...ahead, damage: everything };

      expect(
        passOddsOnNextLap(behind, damaged, dryTrack, oneCompound).advantageInSeconds -
          passOddsOnNextLap(behind, ahead, dryTrack, oneCompound).advantageInSeconds,
      ).toBeCloseTo(22.3);
    });

    it('is put right by a stop, all but the floor, which takes longer for a new wing', () => {
      const race = start({ a: oneStop(1) });
      const stopped = stepLap(withDamaged(race, everything), oneCompound);

      expect(carOf(stopped, 'a')).toMatchObject({
        damage: { ...noDamage, permanentInSecondsPerLap: 0.3 },
        lastLapExtraStopInSeconds: 7.5,
      });
      expect(cleanAirLapOf(withDamaged(race, everything)) - cleanAirLapOf(race)).toBeCloseTo(
        22.3 + 7.5,
      );
      expect(carOf(stepLap(stopped, oneCompound), 'a').lastLapExtraStopInSeconds).toBeUndefined();
    });

    it('keeps a damaged wing on a stop too late to win the change back', () => {
      const bentWing = { ...noDamage, frontWingInSecondsPerLap: 2 };
      const lateStop = circuit.laps - 3;
      const race = stepLaps(start({ a: oneStop(lateStop) }), lateStop - 1);

      const stopped = carOf(stepLap(withDamaged(race, bentWing), oneCompound), 'a');

      expect(stopped.stopsMade).toHaveLength(1);
      expect(stopped.damage).toEqual(bentWing);
      expect(stopped.lastLapExtraStopInSeconds).toBeUndefined();
    });
  });

  describe('from contact', () => {
    const albertPark: Circuit = { ...circuit, laps: 30, id: 'albert-park' };
    /* Every move is a contact both cars carry on from. */
    const touching = (damage: Partial<RaceBalance['damage']>): RaceBalance => ({
      ...oneCompound,
      overtaking: {
        ...oneCompound.overtaking,
        evenPassChanceDeltaInSeconds: 0.5,
        battles: {
          towInSeconds: 0.5,
          dirtyAirInSecondsPerLap: 0,
          fightLossInSeconds: 0,
          deniedMovesPerPass: 100,
        },
      },
      crashes: {
        ...oneCompound.crashes,
        contactChanceAtEqualPace: 1,
        oneRetiresShare: 0,
        bothRetireShare: 0,
      },
      damage: { ...oneCompound.damage, ...damage },
    });
    const firstLap = (
      raceBalance: RaceBalance,
      options: {
        crashesEnabled?: boolean;
        calledDriverId?: string | undefined;
      } = {},
    ) => {
      const { crashesEnabled, calledDriverId } = options;
      const setup = setupOf({
        paces: [80, 80],
        balance: raceBalance,
        circuit: albertPark,
        strategies: { a: oneStop(15), b: oneStop(15) },
      });
      return stepLap(createRace({ ...setup, crashesEnabled }), raceBalance, { calledDriverId });
    };

    it('has the team box on the same lap for a blown tyre', () => {
      const race = firstLap(touching({ blownTyreChance: 1 }));

      expect(race.lastLapIncidents?.[0]?.kind).toBe('contact');
      for (const car of race.cars) {
        expect(car.stopsMade.map((stop) => stop.lap)).toEqual([1]);
        expect(car.damage).toBeNull();
      }
    });

    it('leaves the stop to a player who has made their call for the lap', () => {
      const race = firstLap(touching({ blownTyreChance: 1 }), { calledDriverId: 'a' });

      expect(carOf(race, 'a')).toMatchObject({
        stopsMade: [],
        damage: { ...noDamage, blownTyreInSecondsPerLap: expect.closeTo(27) as number },
      });
      expect(carOf(race, 'b').stopsMade).toHaveLength(1);
    });

    it('has a player who stays out on a blown tyre box on the next lap', () => {
      const race = firstLap(touching({ blownTyreChance: 1 }), { calledDriverId: 'a' });

      expect(carOf(race, 'a').plannedStops[0]?.lap).toBe(2);
    });

    it('waits a few laps for a front wing the player would not box for', () => {
      const wingFallingOff = touching({
        frontWingChance: 1,
        minimumFrontWingLossInSecondsPerLap: 9,
        maximumFrontWingLossInSecondsPerLap: 9,
      });
      const race = firstLap(wingFallingOff, { calledDriverId: 'a' });

      expect(carOf(race, 'b').stopsMade).toHaveLength(1);
      expect(carOf(race, 'a').plannedStops[0]?.lap).toBe(1 + LAPS_TO_WAIT_AFTER_STAYING_OUT);
    });

    it("gives a player who stays out as their team would the team's own plan", () => {
      const bentWing = touching({
        frontWingChance: 1,
        minimumFrontWingLossInSecondsPerLap: 1.6,
        maximumFrontWingLossInSecondsPerLap: 1.6,
      });
      /* On tyres that wear, the team fits the wing two laps later rather than at once. */
      const wearing = (compound: 'soft' | 'medium' | 'hard') => ({
        ...bentWing.tyres.compounds[compound],
        wearInSecondsPerLap: 0.2,
      });
      const compounds = {
        ...bentWing.tyres.compounds,
        soft: wearing('soft'),
        medium: wearing('medium'),
        hard: wearing('hard'),
      };
      const onWearingTyres = { ...bentWing, tyres: { ...bentWing.tyres, compounds } };
      const stopLapsOf = (calledDriverId?: string) => {
        const race = firstLap(onWearingTyres, { calledDriverId });
        return carOf(race, 'a').plannedStops.map(({ lap }) => lap);
      };

      expect(stopLapsOf()).toEqual([3, 17]);
      expect(stopLapsOf('a')).toEqual([3, 17]);
    });

    it('keeps the plan for floor damage, which no stop helps', () => {
      const race = firstLap(touching({ permanentChance: 1 }));

      for (const car of race.cars) {
        expect(car.damage?.permanentInSecondsPerLap).toBeGreaterThanOrEqual(0.2);
        expect(car.plannedStops).toEqual(oneStop(15).stops);
      }
    });

    it('never comes with crashes off', () => {
      const race = firstLap(touching({ blownTyreChance: 1 }), { crashesEnabled: false });

      expect(race.cars.every((car) => car.damage === null)).toBe(true);
    });

    describe('in races with a safety car', () => {
      const raceBalance: RaceBalance = {
        ...touching({ permanentChance: 0.2, frontWingChance: 0.5, blownTyreChance: 0.3 }),
        errors: { ...balance.errors, retirementChancePerRace: 0.3 },
        safetyCar: { ...balance.safetyCar, chanceAfterCrash: 1 },
      };
      const races = (racedOn = raceBalance) =>
        Array.from({ length: 20 }, (_, seed) => {
          const paces = Array.from({ length: 10 }, (_slot, slot) => 85 - slot / 4);
          const setup = setupOf({ paces, balance: racedOn, circuit: albertPark, seed });
          return lapsToFlag(createRace(setup), racedOn);
        });

      it('plays out the same lap by lap or straight to the flag', () => {
        for (const laps of races()) {
          expect(runToFlag(laps[0] as RaceState, raceBalance)).toEqual(laps.at(-1));
        }
      });

      it('changes a wing while it is out too', () => {
        const hasBoth = races().filter((laps) =>
          laps.some(
            ({ safetyCar, cars }) =>
              safetyCar !== undefined && cars.some((car) => car.lastLapExtraStopInSeconds),
          ),
        );
        expect(hasBoth.length).toBeGreaterThan(0);
      });

      const lapsWithCall = (laps = races()) =>
        laps.flatMap((race) =>
          race.flatMap((after, lap) => {
            const before = race[lap - 1];
            return before && after.safetyCar?.calledOnLap === lap ? [{ before, after }] : [];
          }),
        );
      /* The cars damaged on those laps that run on, reach the pit entry after the call and may stop. */
      const carsWithChoice = (laps = lapsWithCall()) =>
        laps.flatMap(({ before, after }) => {
          const lap = after.lapsCompleted;
          const calledAt = after.safetyCar?.calledAtInSeconds ?? Infinity;
          if (lap + LAPS_TO_WAIT_AFTER_STAYING_OUT >= albertPark.laps) return [];
          return (after.lastLapIncidents ?? []).flatMap(({ cars }) =>
            cars.flatMap(({ driverId, damage }) => {
              const { retiredOnLap, lastLapPitEntryInSeconds = 0 } = carOf(after, driverId);
              return damage && retiredOnLap === null && lastLapPitEntryInSeconds > calledAt
                ? [{ driverId, damage, lap, before, after }]
                : [];
            }),
          );
        });

      it('counts damage from the lap it is called on for a player who stays out', () => {
        /* A front wing worth a stop of its own. */
        const wing = {
          minimumFrontWingLossInSecondsPerLap: 9,
          maximumFrontWingLossInSecondsPerLap: 9,
        };
        const racedOn = { ...raceBalance, damage: { ...raceBalance.damage, ...wing } };
        const waits = { blownTyre: [] as number[], frontWing: [] as number[] };
        for (const choice of carsWithChoice(lapsWithCall(races(racedOn)))) {
          const { driverId, lap, before, after } = choice;
          if (!carOf(after, driverId).stopsMade.some((stop) => stop.lap === lap)) continue;
          const race = stepLap(before, racedOn, {
            safetyCarCall: { driverId, stopsFromPitEntry: carOf(before, driverId).plannedStops },
          });
          const { stopsMade, plannedStops, damage } = carOf(race, driverId);
          expect(stopsMade).toEqual(carOf(before, driverId).stopsMade);
          const wait = (plannedStops[0]?.lap ?? Infinity) - lap;
          if (damage?.blownTyreInSecondsPerLap) waits.blownTyre.push(wait);
          else if (damage?.frontWingInSecondsPerLap) waits.frontWing.push(wait);
        }

        expect(new Set(waits.blownTyre)).toEqual(new Set([1]));
        /* Later still, or never, when a stop then would not win its time back. */
        expect(Math.min(...waits.frontWing)).toBe(LAPS_TO_WAIT_AFTER_STAYING_OUT);
      });

      it('has a team that stays out plan to put the damage right later', () => {
        const never = { leastGainToBoxInSeconds: 1000, mostGainToBoxInSeconds: 1000 };
        const cautious = { ...raceBalance, safetyCar: { ...raceBalance.safetyCar, ...never } };
        const blownTyres = carsWithChoice(lapsWithCall(races(cautious))).filter(
          ({ damage }) => damage.blownTyreInSecondsPerLap > 0,
        );

        expect(blownTyres.length).toBeGreaterThan(3);
        for (const { driverId, lap, after } of blownTyres) {
          expect(carOf(after, driverId).plannedStops[0]?.lap).toBe(lap + 1);
        }
      });

      it('damages no car that a call earlier on the lap kept from contact', () => {
        const callLaps = lapsWithCall();
        expect(callLaps.length).toBeGreaterThan(5);
        for (const { before, after } of callLaps) {
          const touched = (after.lastLapIncidents ?? [])
            .filter(({ kind }) => kind === 'contact')
            .flatMap(({ cars }) => cars.map((car) => car.driverId));
          const newlyDamaged = after.cars.filter(
            (car) => car.damage && !carOf(before, car.entry.driverId).damage,
          );
          expect(touched).toEqual(
            expect.arrayContaining(newlyDamaged.map((car) => car.entry.driverId)),
          );
        }
      });
    });
  });
});

describe('penalties', () => {
  const penalty: Penalty = { driverId: 'a', givenOnLap: 1, sizeInSeconds: 5, servedOnLap: null };
  const withPenalty = (race: RaceState): RaceState => ({ ...race, penalties: [penalty] });
  const timeOf = (race: RaceState, driverId = 'a') => carOf(race, driverId).raceTimeInSeconds;

  describe('to serve', () => {
    const afterTwoLaps = () => stepLaps(createRace(setupOf({ strategies: { a: oneStop(4) } })), 2);

    it('change nothing on track until a stop', () => {
      const penalised = stepLap(withPenalty(afterTwoLaps()), oneCompound);

      expect(penalised).toEqual({
        ...stepLap(afterTwoLaps(), oneCompound),
        penalties: [penalty],
      });
    });

    it('make the next stop longer, once', () => {
      const stopped = stepLaps(withPenalty(afterTwoLaps()), 2);

      expect(timeOf(stopped) - timeOf(stepLaps(afterTwoLaps(), 2))).toBeCloseTo(5);
      expect(carOf(stopped, 'a').lastLapExtraStopInSeconds).toBe(5);
      expect(stopped.penalties).toEqual([{ ...penalty, servedOnLap: 4 }]);
      expect(carOf(stepLap(stopped, oneCompound), 'a').lastLapExtraStopInSeconds).toBeUndefined();
    });

    it('are all served at one stop, however many there are', () => {
      const penalties = [penalty, { ...penalty, givenOnLap: 2, sizeInSeconds: 10 }];
      const stopped = stepLaps({ ...afterTwoLaps(), penalties }, 2);

      expect(timeOf(stopped) - timeOf(stepLaps(afterTwoLaps(), 2))).toBeCloseTo(15);
      expect(stopped.penalties.map(({ servedOnLap }) => servedOnLap)).toEqual([4, 4]);
    });

    it('come on top of a new front wing', () => {
      const race = stepLap(afterTwoLaps(), oneCompound);
      const damage: CarDamage = {
        permanentInSecondsPerLap: 0,
        frontWingInSecondsPerLap: 2,
        blownTyreInSecondsPerLap: 0,
      };
      const damaged = {
        ...race,
        cars: race.cars.map((car) => (car.entry.driverId === 'a' ? { ...car, damage } : car)),
      };
      const stopped = stepLap(withPenalty(damaged), oneCompound);

      expect(carOf(stopped, 'a')).toMatchObject({
        damage: null,
        lastLapExtraStopInSeconds: 7.5 + 5,
      });
    });
  });

  describe('to serve with the safety car out', () => {
    /* The safety car as the third lap starts, on which car a first reaches the pit entry. */
    const behindSafetyCar = (race: RaceState): RaceState => {
      const safetyCar = {
        calledOnLap: 2,
        calledAtInSeconds: timeOf(race) - 1,
        lastLap: 6,
        firstPitEntryLaps: { a: 4 },
        joinsOnLap: 5,
      };
      return { ...race, safetyCar, safetyCars: [safetyCar] };
    };
    const raceAlone = (strategy: Strategy) =>
      behindSafetyCar(
        stepLaps(createRace(setupOf({ paces: [80], strategies: { a: strategy } })), 2),
      );

    it('take as long as ever, though the stop itself is cheaper', () => {
      const race = raceAlone(oneStop(3));
      const penalised = stepLap(withPenalty(race), oneCompound);

      expect(timeOf(penalised) - timeOf(stepLap(race, oneCompound))).toBeCloseTo(5);
      expect(penalised.penalties[0]?.servedOnLap).toBe(3);
    });

    it('are one more reason for a team to box', () => {
      const race = raceAlone(noStops);
      /* On tyres that do not wear, a stop gains nothing but serving the penalty. */
      const gainToBox = { leastGainToBoxInSeconds: 4, mostGainToBoxInSeconds: 4 };
      const weighing = { ...oneCompound, safetyCar: { ...oneCompound.safetyCar, ...gainToBox } };
      const stopsAfter = (from: RaceState) => carOf(stepLaps(from, 2, weighing), 'a').stopsMade;

      expect(stopsAfter(race)).toEqual([]);
      expect(stopsAfter(withPenalty(race))).toMatchObject([{ lap: 4 }]);
    });
  });

  describe('from contact', () => {
    const albertPark: Circuit = { ...circuit, laps: 30, id: 'albert-park' };
    /* Every move is a contact, and the attacking driver's fault unless told otherwise. */
    const blaming = (
      penalties: Partial<RaceBalance['penalties']> = {},
      crashes: Partial<RaceBalance['crashes']> = {},
    ): RaceBalance => ({
      ...oneCompound,
      overtaking: {
        ...oneCompound.overtaking,
        evenPassChanceDeltaInSeconds: 0.5,
        battles: {
          towInSeconds: 0.5,
          dirtyAirInSecondsPerLap: 0,
          fightLossInSeconds: 0,
          deniedMovesPerPass: 100,
        },
      },
      crashes: {
        ...oneCompound.crashes,
        contactChanceAtEqualPace: 1,
        oneRetiresShare: 0,
        bothRetireShare: 0,
        ...crashes,
      },
      penalties: { ...oneCompound.penalties, attackerAtFaultShare: 1, ...penalties },
    });
    const start = (raceBalance: RaceBalance, options: Partial<RaceSetup> = {}) => {
      const paces = [80, 80, 80, 80];
      const strategies = Object.fromEntries(
        gridOf(paces.length).map(({ driverId }) => [driverId, oneStop(20)]),
      );
      const setup = setupOf({ paces, balance: raceBalance, circuit: albertPark, strategies });
      return createRace({ ...setup, ...options });
    };
    const firstLap = (raceBalance: RaceBalance, options?: Partial<RaceSetup>) =>
      stepLap(start(raceBalance, options), raceBalance);
    const touchedIn = (race: RaceState, place: 0 | 1) =>
      race.lastLapIncidents?.map(({ cars }) => cars[place]?.driverId) ?? [];
    const nextStopOf = (race: RaceState, driverId: string) =>
      carOf(race, driverId).plannedStops[0]?.lap;

    it('go to the driver at fault at the end of the lap, and leave the lap as it was', () => {
      const race = firstLap(blaming());
      const blameless = firstLap(blaming({ attackerAtFaultShare: 0 }));

      expect(race.penalties.length).toBeGreaterThan(0);
      expect(race.penalties).toEqual(
        touchedIn(race, 0).map((driverId) => ({ ...penalty, driverId })),
      );
      expect(race.cars.map((car) => [car.entry.driverId, car.raceTimeInSeconds])).toEqual(
        blameless.cars.map((car) => [car.entry.driverId, car.raceTimeInSeconds]),
      );
      expect(blameless.penalties).toEqual([]);
    });

    it('can go to the driver being passed', () => {
      const race = firstLap(blaming({ attackerAtFaultShare: 0, defenderAtFaultShare: 1 }));

      expect(race.penalties.map(({ driverId }) => driverId)).toEqual(touchedIn(race, 1));
    });

    it('have the team bring its next stop forward, and no other team', () => {
      const race = firstLap(blaming({ earlierStopWindowInSeconds: 2 }));
      const penalised = new Set(race.penalties.map(({ driverId }) => driverId));

      for (const { entry } of race.cars) {
        /* Each lap on hards in place of mediums costs 0.5 s, so 2 s buys four laps. */
        expect(nextStopOf(race, entry.driverId)).toBe(penalised.has(entry.driverId) ? 16 : 20);
      }
      expect(penalised.size).toBeLessThan(race.cars.length);
    });

    it('note the lap a stop was brought forward from until the car next stops', () => {
      const raceBalance = blaming({ earlierStopWindowInSeconds: 2 });
      const race = firstLap(raceBalance);
      const driverId = race.penalties[0]?.driverId ?? '';
      const stopForPenalty = { lap: 16, plannedForLap: 20 };

      expect(carOf(race, driverId).stopForPenalty).toEqual(stopForPenalty);
      expect(
        race.cars.filter(
          (car) => car.stopForPenalty && nextStopOf(race, car.entry.driverId) !== 16,
        ),
      ).toEqual([]);
      const noMoreContact = {
        ...raceBalance,
        crashes: { ...raceBalance.crashes, contactChanceAtEqualPace: 0 },
      };
      const beforeStop = stepLaps(race, 14, noMoreContact);
      expect(carOf(beforeStop, driverId).stopForPenalty).toEqual(stopForPenalty);
      expect(carOf(stepLap(beforeStop, noMoreContact), driverId).stopForPenalty).toBeUndefined();
    });

    it('note nothing when no earlier stop costs little enough', () => {
      const race = firstLap(blaming({ earlierStopWindowInSeconds: 0 }));

      expect(race.penalties.length).toBeGreaterThan(0);
      expect(race.cars.filter((car) => car.stopForPenalty)).toEqual([]);
    });

    it('leave the plan alone for a team that already has one to serve', () => {
      const raceBalance = blaming();
      const pending = gridOf(4).map(({ driverId }) => ({ ...penalty, driverId }));
      const race = stepLap({ ...start(raceBalance), penalties: pending }, raceBalance);

      expect(race.penalties.length).toBeGreaterThan(pending.length);
      expect(race.cars.map((car) => car.plannedStops[0]?.lap)).toEqual([20, 20, 20, 20]);
    });

    it('are bigger for putting a car out, and leave the plan alone once the safety car is out', () => {
      const oneRetires = blaming({}, { oneRetiresShare: 1 });
      const never = { leastGainToBoxInSeconds: 1000, mostGainToBoxInSeconds: 1000 };
      const raceBalance = {
        ...oneRetires,
        safetyCar: { ...oneRetires.safetyCar, ...never, chanceAfterCrash: 1 },
      };
      const races = Array.from({ length: 20 }, (_, seed) => firstLap(raceBalance, { seed }));
      const penalisedRaces = races.filter(({ penalties }) => penalties.length > 0);

      expect(penalisedRaces.length).toBeGreaterThan(0);
      for (const race of penalisedRaces) {
        expect(race.safetyCar).toBeDefined();
        for (const { driverId, sizeInSeconds } of race.penalties) {
          expect(sizeInSeconds).toBe(10);
          expect(carOf(race, driverId).retiredOnLap).toBeNull();
          expect(nextStopOf(race, driverId)).toBe(20);
        }
      }
    });

    it('never come with crashes off', () => {
      expect(firstLap(blaming(), { crashesEnabled: false }).penalties).toEqual([]);
    });

    it('play out the same lap by lap or straight to the flag', () => {
      const raceBalance = blaming({}, { contactChanceAtEqualPace: 0.2 });
      const race = start(raceBalance);
      const atFlag = stepLapsToFlag(race, raceBalance);

      expect(atFlag.penalties.some(({ servedOnLap }) => servedOnLap !== null)).toBe(true);
      expect(runToFlag(race, raceBalance)).toEqual(atFlag);
    });
  });
});

describe('the safety car', () => {
  const albertPark: Circuit = { ...circuit, laps: 30, id: 'albert-park' };
  const lastSpot = overtakingSpotsOf(albertPark.id).length - 1;
  /* Drivers crash out often enough to see one, and every crash brings the safety car out. */
  const withSafetyCar = (safetyCar: Partial<RaceBalance['safetyCar']> = {}): RaceBalance => ({
    ...oneCompound,
    overtaking: {
      ...oneCompound.overtaking,
      battles: {
        towInSeconds: 0,
        dirtyAirInSecondsPerLap: 0,
        fightLossInSeconds: 0,
        deniedMovesPerPass: 0,
      },
    },
    errors: { ...balance.errors, retirementChancePerRace: 0.15 },
    safetyCar: {
      ...balance.safetyCar,
      chanceAfterCrash: 1,
      leastGainToBoxInSeconds: 1000,
      mostGainToBoxInSeconds: 1000,
      ...safetyCar,
    },
  });
  const paces = Array.from({ length: 10 }, (_, slot) => 85 - slot);
  const lapsOf = (raceBalance: RaceBalance, seed: number, options: Partial<SetupOptions> = {}) => {
    const strategies = Object.fromEntries(
      gridOf(paces.length).map(({ driverId }) => [driverId, oneStop(15)]),
    );
    const setup = setupOf({
      paces,
      balance: raceBalance,
      circuit: albertPark,
      strategies,
      seed,
      ...options,
    });
    return lapsToFlag(createRace(setup), raceBalance);
  };
  const callOf = (laps: readonly RaceState[]) =>
    laps.find((race) => race.safetyCar?.calledOnLap === race.lapsCompleted);
  /* The races of a few seeds with a safety car called in time to run its whole stay. */
  const racesWithOne = (raceBalance: RaceBalance, options?: Partial<SetupOptions>) => {
    const races = Array.from({ length: 30 }, (_, seed) =>
      lapsOf(raceBalance, seed, options),
    ).flatMap((laps) => {
      const called = callOf(laps);
      return called?.safetyCar && called.safetyCar.lastLap < albertPark.laps
        ? [{ laps, called, safetyCar: called.safetyCar }]
        : [];
    });
    expect(races.length).toBeGreaterThan(5);
    return races;
  };
  const running = (race: RaceState | undefined) =>
    race?.cars.filter((car) => car.retiredOnLap === null) ?? [];

  it('comes out as the crash happens, and leaves the lap before it as it was', () => {
    const on = withSafetyCar();
    const off = withSafetyCar({ chanceAfterCrash: 0 });

    for (const { laps, called, safetyCar } of racesWithOne(on)) {
      const before = laps[called.lapsCompleted - 1] as RaceState;
      const raced = stepLap(before, off);
      const crashed = called.cars.find((car) => car.retiredOnLap === called.lapsCompleted);
      expect(crashed?.lastLapSpotTimesInSeconds?.at(-1)).toBe(safetyCar.calledAtInSeconds);

      for (const car of raced.cars) {
        const same = called.cars.find(({ entry }) => entry.driverId === car.entry.driverId);
        car.lastLapSpotTimesInSeconds?.forEach((time, spot) => {
          if (time <= safetyCar.calledAtInSeconds) {
            expect(same?.lastLapSpotTimesInSeconds?.[spot]).toBe(time);
          }
        });
      }
    }
  });

  it('keeps the order with no stops, closes the field up, and goes in after its last lap', () => {
    for (const { laps, called, safetyCar } of racesWithOne(withSafetyCar(), { strategies: {} })) {
      const last = laps[safetyCar.lastLap];
      const orderAtCall = running(called).map((car) => car.entry.driverId);
      const cars = running(last);
      const spreadOf = (race: RaceState | undefined) =>
        (running(race).at(-1)?.raceTimeInSeconds ?? 0) - (running(race)[0]?.raceTimeInSeconds ?? 0);

      expect(cars.map((car) => car.entry.driverId)).toEqual(
        orderAtCall.filter((driverId) => cars.some((car) => car.entry.driverId === driverId)),
      );
      expect(spreadOf(last)).toBeLessThanOrEqual(spreadOf(called));
      expect(last?.safetyCar).toEqual(safetyCar);
      expect(last?.lastLapMoves).toEqual([]);
      expect(laps[safetyCar.lastLap + 1]?.safetyCar).not.toEqual(safetyCar);
    }
  });

  it('stays out until the last car is in the queue, and records the laps it was out in the end', () => {
    /* The queue is hardly slower than the cars catching it, so the field takes laps to close up. */
    const slowToClose = withSafetyCar({ queueLapMultiplier: 1.35, catchUpLapMultiplier: 1.3 });
    const { queueGapInSeconds, longestStayInLaps } = slowToClose.safetyCar;
    let longestInLaps = 0;

    for (const { laps, called } of racesWithOne(slowToClose)) {
      const [safetyCar] = laps.at(-1)?.safetyCars ?? [];
      if (!safetyCar) throw new Error('The race had a safety car');
      expect(laps[safetyCar.lastLap]?.safetyCar).toEqual(safetyCar);
      if (safetyCar.lastLap === albertPark.laps) continue;

      const cars = running(laps[safetyCar.lastLap]);
      const spreadInSeconds =
        (cars.at(-1)?.raceTimeInSeconds ?? 0) - (cars[0]?.raceTimeInSeconds ?? 0);
      expect(spreadInSeconds).toBeCloseTo((cars.length - 1) * queueGapInSeconds);
      expect(laps[safetyCar.lastLap + 1]?.safetyCar?.calledOnLap).not.toBe(called.lapsCompleted);
      longestInLaps = Math.max(longestInLaps, safetyCar.lastLap - safetyCar.calledOnLap + 1);
    }
    expect(longestInLaps).toBeGreaterThan(longestStayInLaps);
  });

  it('keeps every safety car of the race, in order, and records their laps in the result', () => {
    const eager = withSafetyCar({ shortestStayInLaps: 1, longestStayInLaps: 1 });
    const races = Array.from({ length: 30 }, (_, seed) => lapsOf(eager, seed));

    for (const laps of races) {
      const called = laps.flatMap(({ safetyCar, lapsCompleted }) =>
        safetyCar?.calledOnLap === lapsCompleted ? [safetyCar] : [],
      );
      const atFlag = laps.at(-1) as RaceState;
      expect(atFlag.safetyCars).toEqual(called);
      expect(raceResultOf(atFlag, [], eager).details?.safetyCars).toEqual(
        called.map(({ calledOnLap, lastLap }) => ({ calledOnLap, lastLap })),
      );
    }
    expect(races.some((laps) => (laps.at(-1)?.safetyCars.length ?? 0) > 1)).toBe(true);
  });

  it('leaves the fastest lap as it was on the laps it slows', () => {
    for (const { laps, called, safetyCar } of racesWithOne(withSafetyCar())) {
      const { calledOnLap, calledAtInSeconds, lastLap } = safetyCar;
      for (const race of laps.slice(called.lapsCompleted, lastLap + 1)) {
        const { lap = 0, completedAtInSeconds = 0 } = race.fastestLap ?? {};
        expect(lap < calledOnLap || completedAtInSeconds <= calledAtInSeconds).toBe(true);
      }
    }
  });

  it('makes a planned stop cheaper once it is out', () => {
    const cheap = withSafetyCar({ pitLossShare: 0 });
    const full = withSafetyCar({ pitLossShare: 1 });
    /* Every car stops on the lap after the call. */
    const [race] = racesWithOne(cheap, { strategies: {} });
    if (!race) throw new Error('No race with a safety car');
    const { laps, called } = race;
    const before = {
      ...called,
      cars: called.cars.map((car) => ({
        ...car,
        plannedStops:
          car.retiredOnLap === null
            ? [{ lap: called.lapsCompleted + 1, compound: 'hard' as const }]
            : [],
      })),
    };

    expect(laps.length).toBe(albertPark.laps + 1);
    const winnerTime = (raceBalance: RaceBalance) =>
      running(stepLap(before, raceBalance))[0]?.raceTimeInSeconds ?? 0;
    expect(winnerTime(full) - winnerTime(cheap)).toBeCloseTo(albertPark.pitLossInSeconds);
  });

  const eager = withSafetyCar({ leastGainToBoxInSeconds: -1000, mostGainToBoxInSeconds: -1000 });

  it('has each team box on the lap its car first reaches the pit entry on after the call', () => {
    let boxedAtOnce = 0;
    let boxedLater = 0;

    for (const { laps, called, safetyCar } of racesWithOne(eager)) {
      for (const car of running(called)) {
        const { driverId } = car.entry;
        const stopLap = safetyCar.firstPitEntryLaps[driverId] ?? 0;
        const after = running(laps[stopLap]).find(({ entry }) => entry.driverId === driverId);
        if (!after) continue;
        const wasPastPitEntry = (car.lastLapPitEntryInSeconds ?? 0) <= safetyCar.calledAtInSeconds;
        expect(stopLap > called.lapsCompleted).toBe(wasPastPitEntry);
        expect(after.stopsMade.some((stop) => stop.lap === stopLap)).toBe(true);
        if (wasPastPitEntry) boxedLater += 1;
        else boxedAtOnce += 1;
      }
    }

    expect(boxedAtOnce).toBeGreaterThan(0);
    expect(boxedLater).toBeGreaterThan(0);
  });

  it('times the pit entry after the last spot, and joins once every car has reached it', () => {
    for (const { called, safetyCar } of racesWithOne(eager)) {
      for (const car of running(called)) {
        const pitEntryInSeconds = car.lastLapPitEntryInSeconds ?? 0;
        expect(pitEntryInSeconds).toBeGreaterThan(car.lastLapSpotTimesInSeconds?.[lastSpot] ?? 0);
        expect(pitEntryInSeconds).toBeLessThan(car.raceTimeInSeconds);
      }
      const latest = Math.max(...Object.values(safetyCar.firstPitEntryLaps));
      expect(safetyCar.joinsOnLap).toBe(latest + 1);
      expect(safetyCar.lastLap).toBeGreaterThanOrEqual(safetyCar.joinsOnLap);
    }
  });

  it("leaves a team's stops alone when its player has made the call", () => {
    for (const { laps, called } of racesWithOne(eager)) {
      const before = laps[called.lapsCompleted - 1] as RaceState;
      const [leader] = running(called);
      const driverId = leader?.entry.driverId ?? '';
      const after = stepLap(before, eager, { safetyCarCall: { driverId } });
      const stopsOf = (race: RaceState) => {
        const car = race.cars.find(({ entry }) => entry.driverId === driverId);
        return [...(car?.stopsMade ?? []), ...(car?.plannedStops ?? [])];
      };

      expect(after.safetyCar?.calledAtInSeconds).toBe(called.safetyCar?.calledAtInSeconds);
      expect(stopsOf(after)).toEqual(stopsOf(before));
      expect(stopsOf(called)).not.toEqual(stopsOf(before));
    }
  });

  describe('on a drying track', () => {
    /* Every car starts on intermediates, and slicks are quicker from lap 20 on. */
    const wetnessByLap = Array.from({ length: albertPark.laps }, (_, index) =>
      Math.max(0, 0.63 - 0.02 * index),
    );
    const strategies = Object.fromEntries(
      gridOf(paces.length).map(({ driverId }) => [
        driverId,
        { startingCompound: 'intermediate', stops: [] } as const,
      ]),
    );
    /* How many cars change to slicks behind a safety car called late enough to think of it. */
    const changedBehindIt = (gainInSeconds: number) => {
      const weighing = withSafetyCar({
        leastGainToBoxForWeatherInSeconds: gainInSeconds,
        mostGainToBoxForWeatherInSeconds: gainInSeconds,
      });
      /* Planned stops come on their best lap, well after those safety cars. */
      const aiStrategy = { ...weighing.aiStrategy, maxWeatherStopLapShift: 0 };
      const raceBalance = { ...weighing, aiStrategy };
      let changed = 0;
      let weighed = 0;
      for (let seed = 0; seed < 60; seed++) {
        const setup = setupOf({
          paces,
          balance: raceBalance,
          circuit: albertPark,
          strategies,
          seed,
        });
        const start = { ...createRace(setup), weather: { showers: [], wetnessByLap } };
        const laps = lapsToFlag(start, raceBalance);
        const safetyCar = callOf(laps)?.safetyCar;
        if (!safetyCar || safetyCar.calledOnLap < 12 || safetyCar.calledOnLap > 15) continue;
        for (const car of running(laps[safetyCar.calledOnLap + 1])) {
          weighed += 1;
          const last = car.stopsMade.at(-1);
          if (last && last.lap >= safetyCar.calledOnLap && !isWetCompound(last.compound)) {
            changed += 1;
          }
        }
      }
      expect(weighed).toBeGreaterThan(10);
      return changed / weighed;
    };

    it('has teams gamble on slicks for less of a gain than another stop takes', () => {
      /* No other stop is ever worth it here (see `withSafetyCar`). */
      expect(changedBehindIt(-1000)).toBe(1);
      expect(changedBehindIt(1000)).toBe(0);
    });
  });

  it('leaves the stops alone when no team gains enough', () => {
    for (const { laps } of racesWithOne(withSafetyCar())) {
      const finished = running(laps.at(-1));
      expect(finished.every((car) => car.stopsMade.every((stop) => stop.lap === 15))).toBe(true);
    }
  });

  it('comes out for a mechanical failure when the car stops, with crashes off too', () => {
    const failing = withSafetyCar({ chanceAfterCrash: 0, chanceAfterMechanicalFailure: 1 });
    const strategies = Object.fromEntries(
      gridOf(paces.length).map(({ driverId }) => [driverId, oneStop(15)]),
    );
    const setup = setupOf({
      paces,
      balance: failing,
      circuit: albertPark,
      strategies,
      reliability: 0.7,
    });
    const called = callOf(lapsToFlag(createRace({ ...setup, crashesEnabled: false }), failing));

    const failedAt = called?.cars
      .filter((car) => car.retiredOnLap === called.lapsCompleted)
      .map((car) => car.failedAtInSeconds);
    expect(called?.safetyCar).toBeDefined();
    expect(failedAt).toContain(called?.safetyCar?.calledAtInSeconds);
  });

  it('gives cars every field from the start, as adding one part way through slows the race down', () => {
    const fieldsOf = (race: RaceState | undefined) => race?.cars.map((car) => Object.keys(car));

    for (const { laps } of racesWithOne(withSafetyCar({ chanceAfterMechanicalFailure: 1 }), {
      reliability: 0.7,
    })) {
      expect(fieldsOf(laps.at(-1))).toEqual(fieldsOf(laps[0]));
    }
  });

  it('plays out the same for the same seed, lap by lap or straight to the flag', () => {
    const raceBalance = withSafetyCar({ leastGainToBoxInSeconds: 0, mostGainToBoxInSeconds: 20 });
    for (const { laps } of racesWithOne(raceBalance)) {
      expect(runToFlag(laps[0] as RaceState, raceBalance)).toEqual(laps.at(-1));
    }
  });
});
