import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  balance,
  circuit,
  gridOf,
  oneCompound,
  oneStop,
  setupOf,
  type SetupOptions,
} from '../../testing/fakeRace';
import type { RaceBalance } from '../balance';
import { createRace } from '../createRace';
import { overtakingSpotsOf } from '../on-track/overtakingSpots';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from '../raceNoise';
import { raceResultOf } from '../raceResult';
import { lapsToFlag, runToFlag, stepLap } from '../raceState';
import type { Circuit, RaceState } from '../schema';
import { isWetCompound } from '../strategy/tyres';

vi.mock('../on-track/overtakingSpots', { spy: true });
vi.mock('../raceNoise');

/* No noise, unless a test asks for it: every lap and every held-up gap is exactly its value. */
beforeEach(() => {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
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

  it('spreads the gaps of the queue, and still goes in once it has closed', () => {
    vi.mocked(noisyFollowingGapInSeconds).mockImplementation((gap, roll) => gap + 0.2 * roll - 0.1);
    const spread = withSafetyCar();
    const { queueGapInSeconds } = spread.safetyCar;

    for (const { laps } of racesWithOne(spread)) {
      const [safetyCar] = laps.at(-1)?.safetyCars ?? [];
      if (!safetyCar) throw new Error('The race had a safety car');
      if (safetyCar.lastLap === albertPark.laps) continue;
      const cars = running(laps[safetyCar.lastLap]);
      const gaps = cars
        .slice(1)
        .map((car, index) => car.raceTimeInSeconds - (cars[index]?.raceTimeInSeconds ?? 0));
      for (const gap of gaps) expect(Math.abs(gap - queueGapInSeconds)).toBeLessThan(0.1 + 1e-6);
      expect(new Set(gaps.map((gap) => gap.toFixed(3))).size).toBeGreaterThan(1);
    }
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
    /* With every team boxing for it, on the lap after the call too. */
    const boxing = withSafetyCar({ leastGainToBoxInSeconds: -1000, mostGainToBoxInSeconds: -1000 });
    const races = racesWithOne(boxing);
    const answered = races.flatMap(({ laps }) =>
      laps.flatMap(({ cars }) => cars.filter((car) => car.stopsBeforeSafetyCar)),
    );
    expect(answered.length).toBeGreaterThan(0);
    for (const { laps } of races) expect(fieldsOf(laps.at(-1))).toEqual(fieldsOf(laps[0]));
  });

  it('plays out the same for the same seed, lap by lap or straight to the flag', () => {
    const raceBalance = withSafetyCar({ leastGainToBoxInSeconds: 0, mostGainToBoxInSeconds: 20 });
    for (const { laps } of racesWithOne(raceBalance)) {
      expect(runToFlag(laps[0] as RaceState, raceBalance)).toEqual(laps.at(-1));
    }
  });
});
