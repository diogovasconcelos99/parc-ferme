import { describe, expect, it } from 'vitest';
import { lapTimingPointsOf, type SectorEnds } from './sectorTimes';
import type { CarState, RaceState } from './schema';

const SECTOR_ENDS: SectorEnds = [0.3, 0.65];
const PIT_LOSS = 20;
const balance = {
  lapNoiseInSeconds: 0.15,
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
    circuit: { laps: 50, pitLossInSeconds: PIT_LOSS },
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

    expect(times).toHaveLength(12);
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
    const quiet = { ...balance, lapNoiseInSeconds: 0 };
    const inLap = lapTimingPointsOf(
      race(0, [car('ann', 0, 0)]),
      race(1, [stopped]),
      SECTOR_ENDS,
      quiet,
    )['ann'];
    const outLap = lapTimingPointsOf(
      race(1, [stopped]),
      race(2, [{ ...stopped, raceTimeInSeconds: 200.7 }]),
      SECTOR_ENDS,
      quiet,
    )['ann'];

    expect(inLap?.[7]).toBeCloseTo(90 * 0.65);
    expect(outLap?.[3]).toBeCloseTo(110 + 90 * 0.3 + 0.7);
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
