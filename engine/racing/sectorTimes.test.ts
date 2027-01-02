import { beforeEach, describe, expect, it, vi } from 'vitest';
import { overtakingSpotsOf } from './on-track/overtakingSpots';
import { lapNoiseDeviationInSeconds } from './raceNoise';
import {
  lapIncidentsOf,
  lapPassesOf,
  lapTimeLossesOf,
  lapTimingPointsOf,
  type SectorEnds,
} from './sectorTimes';
import type { CarState, RaceState } from './schema';

vi.mock('./on-track/overtakingSpots');
vi.mock('./raceNoise');
beforeEach(() => void vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0.15));
vi.mocked(overtakingSpotsOf).mockReturnValue([{ at: 0.4, strength: 2 }]);

const SECTOR_ENDS: SectorEnds = [0.3, 0.65];
const PIT_LOSS = 20;
const balance = {
  tyres: { outLapLossInSeconds: 0.7 },
} as Parameters<typeof lapTimingPointsOf>[3];

function car(driverId: string, gridSlot: number, raceTimeInSeconds: number): CarState {
  return {
    entry: { driverId, teamId: 'team' },
    gridSlot,
    raceTimeInSeconds,
    stopsMade: [],
    retiredOnLap: null,
  } as unknown as CarState;
}

/* The race after a lap, each car with the laps it has completed by then. */
function race(lapsCompleted: number, cars: CarState[], seed = 7): RaceState {
  return {
    seed,
    lapsCompleted,
    cars: cars.map((raceCar) => ({
      ...raceCar,
      lapsCompleted: raceCar.retiredOnLap === null ? lapsCompleted : raceCar.retiredOnLap - 1,
    })),
    redFlags: [],
    circuit: { laps: 50, pitLossInSeconds: PIT_LOSS, tyreStress: 3 },
  } as unknown as RaceState;
}

describe('lapTimingPointsOf', () => {
  it('ends every lap on the race time at the line, in increasing times', () => {
    const times = lapTimingPointsOf(
      race(0, [car('ann', 0, 0)]),
      race(1, [car('ann', 0, 90)]),
      SECTOR_ENDS,
      balance,
    )['ann'];

    expect(times).toHaveLength(6);
    expect(times?.at(-1)).toBe(90);
    expect(times).toEqual([...(times ?? [])].sort((a, b) => a - b));
  });

  it('swaps two cars once when they swap at the line, and never otherwise', () => {
    for (let seed = 0; seed < 200; seed++) {
      const times = lapTimingPointsOf(
        race(0, [car('ann', 0, 0), car('bob', 1, 0.35), car('cat', 2, 0.7)], seed),
        race(1, [car('bob', 1, 90), car('ann', 0, 90.35), car('cat', 2, 90.7)], seed),
        SECTOR_ENDS,
        balance,
      );
      const isAhead = (first: string, second: string) =>
        (times[first] ?? []).map((time, point) => time < (times[second]?.[point] ?? 0));
      const changes = (order: boolean[]) =>
        order.filter((ahead, point) => point > 0 && ahead !== order[point - 1]).length;

      expect(changes(isAhead('ann', 'bob'))).toBe(1);
      expect(isAhead('ann', 'cat')).not.toContain(false);
      expect(isAhead('bob', 'cat')).not.toContain(false);
    }
  });

  it('puts the pit loss in the third sector and the out-lap loss in the first', () => {
    const stopped = { ...car('ann', 0, 110), stopsMade: [{ lap: 1, compound: 'hard' as const }] };
    vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
    const inLap = lapTimingPointsOf(
      race(0, [car('ann', 0, 0)]),
      race(1, [stopped]),
      SECTOR_ENDS,
      balance,
    )['ann'];
    const outLap = lapTimingPointsOf(
      race(1, [stopped]),
      race(2, [{ ...stopped, raceTimeInSeconds: 200.7 }]),
      SECTOR_ENDS,
      balance,
    )['ann'];

    expect(inLap?.[3]).toBeCloseTo(90 * 0.65);
    expect(outLap?.[1]).toBeCloseTo(110 + 90 * 0.3 + 0.7);
  });

  it('has neither loss for a change of tyres in a race suspension', () => {
    const changed = {
      ...car('ann', 0, 110),
      stopsMade: [{ lap: 1, compound: 'hard' as const, duringSuspension: true as const }],
    };
    const redFlags = [{ stoppedAfterLap: 1 }] as unknown as RaceState['redFlags'];
    vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
    const pointsOf = (before: RaceState, after: RaceState) =>
      lapTimingPointsOf({ ...before, redFlags }, { ...after, redFlags }, SECTOR_ENDS, balance)[
        'ann'
      ];
    const lastLap = pointsOf(race(0, [car('ann', 0, 0)]), race(1, [changed]));
    const restartLap = pointsOf(
      race(1, [changed]),
      race(2, [{ ...changed, raceTimeInSeconds: 200 }]),
    );

    expect(lastLap?.[3]).toBeCloseTo(110 * 0.65);
    expect(restartLap?.[1]).toBeCloseTo(110 + 90 * 0.3);
  });

  it('has no out-lap loss on a whole lap behind the safety car', () => {
    vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
    const stopped = { ...car('ann', 0, 110), stopsMade: [{ lap: 1, compound: 'hard' as const }] };
    const outLap = {
      ...race(2, [{ ...stopped, raceTimeInSeconds: 230 }]),
      safetyCar: {
        calledOnLap: 1,
        calledAtInSeconds: 60,
        lastLap: 3,
        firstPitEntryLaps: {},
        joinsOnLap: 2,
      },
    };

    const times = lapTimingPointsOf(race(1, [stopped]), outLap, SECTOR_ENDS, balance)['ann'];

    expect(times?.[1]).toBeCloseTo(110 + 120 * 0.3);
  });

  it('gives no times to a car that has broken down', () => {
    const broken = { ...car('bob', 1, 0.35), retiredOnLap: 1 };

    const times = lapTimingPointsOf(
      race(0, [car('ann', 0, 0), car('bob', 1, 0.35)]),
      race(1, [car('ann', 0, 90), broken]),
      SECTOR_ENDS,
      balance,
    );

    expect(Object.keys(times)).toEqual(['ann']);
  });

  it('throws for states that are not a lap apart', () => {
    expect(() => lapTimingPointsOf(race(0, []), race(2, []), SECTOR_ENDS, balance)).toThrow(
      RangeError,
    );
  });
});

describe('a lap with battles', () => {
  /* Bob starts 0.5 s behind Ann and is past her by the one spot, at 0.4 of the lap. */
  const before = race(0, [car('ann', 0, 0), car('bob', 1, 0.5)]);
  const after: RaceState = {
    ...race(1, [
      { ...car('bob', 1, 89), lastLapSpotTimesInSeconds: [35.8] },
      { ...car('ann', 0, 90), lastLapSpotTimesInSeconds: [36] },
    ]),
    lastLapMoves: [
      { at: 0.4, attackerDriverId: 'bob', defenderDriverId: 'ann', passed: true },
      { at: 0.4, attackerDriverId: 'ann', defenderDriverId: 'bob', passed: false },
    ],
  };

  it('keeps the old order at every timing point before the spot, and the new one after', () => {
    for (let seed = 0; seed < 200; seed++) {
      const times = lapTimingPointsOf(before, { ...after, seed }, SECTOR_ENDS, balance);
      const bobIsAhead = (times['bob'] ?? []).map(
        (time, point) => time < (times['ann']?.[point] ?? 0),
      );

      /* The points at 0.15 and 0.3 are before the spot. */
      expect(bobIsAhead).toEqual([false, false, true, true, true, true]);
      for (const own of Object.values(times)) {
        expect(own).toEqual([...own].sort((a, b) => a - b));
      }
    }
  });

  it('times each pass, leaving out the moves denied', () => {
    expect(lapPassesOf(after)).toEqual([
      {
        share: 0.4,
        attackerDriverId: 'bob',
        defenderDriverId: 'ann',
        attackerTimeInSeconds: 35.8,
        defenderTimeInSeconds: 36,
      },
    ]);
    expect(lapPassesOf(before)).toEqual([]);
  });

  it('times a pass made at the line from the race times there', () => {
    const atTheLine = { at: 1, attackerDriverId: 'bob', defenderDriverId: 'ann', passed: true };

    expect(lapPassesOf({ ...after, lastLapMoves: [atTheLine] })).toMatchObject([
      { share: 1, attackerTimeInSeconds: 89, defenderTimeInSeconds: 90 },
    ]);
  });

  it('refuses a pass by a car with no time there, as one that has broken down', () => {
    const cars = after.cars.map((ran) => ({
      ...ran,
      retiredOnLap: 1,
      lastLapSpotTimesInSeconds: undefined,
    }));

    expect(() => lapPassesOf({ ...after, cars })).toThrow(RangeError);
  });
});

describe('a lap with a car slow enough to pass anywhere', () => {
  /*
   * Ann is far slower. Bob and Cat, right behind her, are each past her as they catch her, long
   * before the spot at 0.4.
   */
  const pass = (attackerDriverId: string, at: number) => ({
    at,
    timeInSeconds: at * 110,
    attackerDriverId,
    defenderDriverId: 'ann',
    passed: true,
  });
  const before = race(0, [car('ann', 0, 0), car('bob', 1, 0.35), car('cat', 2, 0.7)]);
  const after: RaceState = {
    ...race(1, [
      { ...car('bob', 1, 90.35), lastLapSpotTimesInSeconds: [36.35] },
      { ...car('cat', 2, 90.7), lastLapSpotTimesInSeconds: [36.7] },
      { ...car('ann', 0, 110), lastLapSpotTimesInSeconds: [44] },
    ]),
    lastLapMoves: [pass('bob', 0.0175), pass('cat', 0.035)],
  };

  it('lets the cars behind go at their own pace from where they catch it', () => {
    vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);

    const times = lapTimingPointsOf(before, after, SECTOR_ENDS, balance);

    /* The points at 0.15 and 0.3, before the spot. */
    expect(times['ann']?.slice(0, 2)).toEqual([expect.closeTo(16.5), expect.closeTo(33)]);
    expect(times['bob']?.slice(0, 2)).toEqual([expect.closeTo(13.85), expect.closeTo(27.35)]);
    expect(times['cat']?.slice(0, 2)).toEqual([expect.closeTo(14.2), expect.closeTo(27.7)]);
  });

  it('keeps a car behind it at the points before it catches it', () => {
    const late = { ...after, lastLapMoves: [pass('bob', 0.0175), pass('cat', 0.2)] };

    const times = lapTimingPointsOf(before, late, SECTOR_ENDS, balance);

    expect(times['cat']?.[0]).toBeGreaterThan(times['ann']?.[0] ?? 0);
    expect(times['cat']?.[1]).toBeLessThan(times['ann']?.[1] ?? 0);
  });

  it('times the pass where the car caught the other', () => {
    expect(lapPassesOf(after)[0]).toEqual({
      share: 0.0175,
      attackerDriverId: 'bob',
      defenderDriverId: 'ann',
      attackerTimeInSeconds: 0.0175 * 110,
      defenderTimeInSeconds: 0.0175 * 110,
    });
  });
});

describe('a lap with contact', () => {
  const crashedCar = (driverId: string): CarState => ({
    ...car(driverId, 1, 0),
    retiredOnLap: 1,
    lastLapSpotTimesInSeconds: [37],
  });
  const runningCar = (driverId: string, spotTimeInSeconds: number): CarState => ({
    ...car(driverId, 0, 90),
    lastLapSpotTimesInSeconds: [spotTimeInSeconds],
  });

  it('keeps the pass a car made before it crashed out on the same lap', () => {
    const after = {
      ...race(1, [runningCar('ann', 36), crashedCar('bob')]),
      circuit: { id: 'ring' },
      lastLapMoves: [{ at: 0.4, attackerDriverId: 'bob', defenderDriverId: 'ann', passed: true }],
    } as unknown as RaceState;

    expect(lapPassesOf(after)).toEqual([
      {
        share: 0.4,
        attackerDriverId: 'bob',
        defenderDriverId: 'ann',
        attackerTimeInSeconds: 37,
        defenderTimeInSeconds: 36,
      },
    ]);
  });

  describe('that costs a car time', () => {
    /* Ann gets to the spot in 36 s, loses 10 there and takes 54 more to the line. */
    const incident = {
      kind: 'error',
      at: 0.4,
      cars: [{ driverId: 'ann', retired: false, lostTimeInSeconds: 10 }],
    };
    const annDelayed = {
      ...race(1, [{ ...runningCar('ann', 46), raceTimeInSeconds: 100 }]),
      lastLapIncidents: [incident],
    } as RaceState;

    it('says where and when the car lost it', () => {
      expect(lapTimeLossesOf(annDelayed)).toEqual([
        { driverId: 'ann', share: 0.4, fromInSeconds: 36, toInSeconds: 46 },
      ]);
    });

    it('has the car at its own pace up to the spot, and the time lost only from there', () => {
      vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);

      const times = lapTimingPointsOf(
        race(0, [car('ann', 0, 0)]),
        annDelayed,
        SECTOR_ENDS,
        balance,
      )['ann'];

      /* The points at 0.15 and 0.3 are before the spot, the one at 0.475 after it. */
      expect(times?.[0]).toBeCloseTo(13.5);
      expect(times?.[1]).toBeCloseTo(27);
      expect(times?.[2]).toBeCloseTo(52.75);
      expect(times?.at(-1)).toBe(100);
    });

    it('does not hold up a car behind it before the spot', () => {
      vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
      const bob = { ...car('bob', 1, 92), lapsCompleted: 1, lastLapSpotTimesInSeconds: [38] };

      const times = lapTimingPointsOf(
        race(0, [car('ann', 0, 0), car('bob', 1, 2)]),
        { ...annDelayed, cars: [bob, ...annDelayed.cars] },
        SECTOR_ENDS,
        balance,
      );

      /* Bob is 2 s behind Ann all the way there, and ahead of her after it. */
      expect((times['bob']?.[1] ?? 0) - (times['ann']?.[1] ?? 0)).toBeCloseTo(2);
      expect(times['bob']?.[2]).toBeLessThan(times['ann']?.[2] ?? 0);
    });

    it('times a pass the car made there as it gets there, before it loses the time', () => {
      const passedBob = { at: 0.4, attackerDriverId: 'ann', defenderDriverId: 'bob', passed: true };
      const bob = { ...car('bob', 1, 92), lastLapSpotTimesInSeconds: [37] };

      expect(
        lapPassesOf({
          ...annDelayed,
          cars: [bob, ...annDelayed.cars],
          lastLapMoves: [passedBob],
        }),
      ).toMatchObject([{ attackerTimeInSeconds: 36, defenderTimeInSeconds: 37 }]);
    });
  });

  it('names a car an incident only damaged, with its damage', () => {
    const damage = { permanentInSecondsPerLap: 0.3 };
    const ann = { driverId: 'ann', retired: false, lostTimeInSeconds: 0, damage };
    const after = {
      ...race(1, [runningCar('ann', 46), crashedCar('bob')]),
      circuit: { id: 'ring' },
      lastLapIncidents: [
        {
          kind: 'contact',
          at: 0.4,
          cars: [{ driverId: 'bob', retired: true, lostTimeInSeconds: 0 }, ann],
        },
      ],
    } as unknown as RaceState;

    expect(lapIncidentsOf(after)[0]?.harmedCars[1]).toEqual(ann);
  });

  it('times each incident, without the time it cost, and names the cars it harmed', () => {
    const after = {
      ...race(1, [runningCar('ann', 46), crashedCar('bob')]),
      circuit: { id: 'ring' },
      lastLapIncidents: [
        {
          kind: 'contact',
          at: 0.4,
          cars: [
            { driverId: 'ann', retired: false, lostTimeInSeconds: 8 },
            { driverId: 'bob', retired: true, lostTimeInSeconds: 0 },
          ],
        },
        {
          kind: 'contact',
          at: 0.4,
          cars: [
            { driverId: 'bob', retired: true, lostTimeInSeconds: 0 },
            { driverId: 'ann', retired: false, lostTimeInSeconds: 0 },
          ],
        },
        {
          kind: 'error',
          at: 0.4,
          cars: [{ driverId: 'ann', retired: false, lostTimeInSeconds: 3 }],
        },
      ],
    } as unknown as RaceState;

    expect(lapIncidentsOf(after)).toEqual([
      {
        kind: 'contact',
        timeInSeconds: 38,
        share: 0.4,
        harmedCars: [
          { driverId: 'ann', retired: false, lostTimeInSeconds: 8 },
          { driverId: 'bob', retired: true, lostTimeInSeconds: 0 },
        ],
      },
      {
        kind: 'contact',
        timeInSeconds: 37,
        share: 0.4,
        harmedCars: [{ driverId: 'bob', retired: true, lostTimeInSeconds: 0 }],
      },
      {
        kind: 'error',
        timeInSeconds: 43,
        share: 0.4,
        harmedCars: [{ driverId: 'ann', retired: false, lostTimeInSeconds: 3 }],
      },
    ]);
  });
});
