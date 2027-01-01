import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  balance,
  carOf,
  circuit,
  oneCompound,
  oneStop,
  order,
  setupOf,
  softLap,
  stepLaps,
  stepLapsToFlag,
} from '../testing/fakeRace';
import type { RaceBalance } from './balance';
import { createRace } from './createRace';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from './raceNoise';
import { isRaceFinished } from './finish';
import { lapsToFlag, runToFlag, stepLap } from './raceState';
import type { RaceState } from './schema';
import { currentCompound, lapTime } from './strategy/tyres';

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

  it("counts each car's own laps, up to the last one it completed", () => {
    const start = createRace(setupOf({ paces: [80, 80] }));
    expect(start.cars.map((car) => car.lapsCompleted)).toEqual([0, 0]);

    const afterLapTwo = stepLaps(start, 2);
    const breakingDown = {
      ...afterLapTwo,
      cars: afterLapTwo.cars.map((car) =>
        car.entry.driverId === 'b' ? { ...car, failureChancePerLap: 1 } : car,
      ),
    };
    const afterLapFour = stepLaps(breakingDown, 2);

    expect(carOf(afterLapFour, 'a').lapsCompleted).toBe(4);
    expect(carOf(afterLapFour, 'b')).toMatchObject({ lapsCompleted: 2, retiredOnLap: 3 });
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
