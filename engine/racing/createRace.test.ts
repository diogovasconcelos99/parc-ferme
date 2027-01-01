import { beforeEach, describe, expect, it, vi } from 'vitest';
import { integerPower } from '../shared';
import {
  balance,
  carOf,
  circuit,
  noStops,
  oneCompound,
  oneStop,
  order,
  setupOf,
} from '../testing/fakeRace';
import { createRace } from './createRace';
import { carAndDriverPace } from './pace';
import { applyRaceAction, strategyActions } from './raceActions';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from './raceNoise';
import type { RaceState, Strategy } from './schema';

vi.mock('./raceNoise');

/* No noise, unless a test asks for it: every lap and every held-up gap is exactly its value. */
beforeEach(() => {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
});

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
