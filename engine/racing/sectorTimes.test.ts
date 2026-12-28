import { beforeEach, describe, expect, it, vi } from 'vitest';
import { overtakingSpotsOf } from './overtakingSpots';
import { lapNoiseDeviationInSeconds } from './raceNoise';
import { lapIncidentsOf, lapPassesOf, lapTimingPointsOf, type SectorEnds } from './sectorTimes';
import type { CarState, RaceState } from './schema';

vi.mock('./overtakingSpots');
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

function race(lapsCompleted: number, cars: CarState[], seed = 7): RaceState {
  return {
    seed,
    lapsCompleted,
    cars,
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
        harmedCars: [
          { driverId: 'ann', retired: false },
          { driverId: 'bob', retired: true },
        ],
      },
      { kind: 'contact', timeInSeconds: 37, harmedCars: [{ driverId: 'bob', retired: true }] },
      { kind: 'error', timeInSeconds: 43, harmedCars: [{ driverId: 'ann', retired: false }] },
    ]);
  });
});
