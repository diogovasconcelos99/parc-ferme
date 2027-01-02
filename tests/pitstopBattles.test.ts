import { describe, expect, it } from 'vitest';
import type { CarState, RaceState } from '../engine/racing';
import { heldUpCars, undercutsOf } from '../scripts/raceOutcomes';
import { aheadOnceBothStopped, gapBandOf } from '../scripts/pitstopBattles';

/* A car at a race time that has made this many stops. */
const car = (
  driverId: string,
  stops: number,
  raceTimeInSeconds = 0,
  retiredOnLap: number | null = null,
) =>
  ({
    entry: { driverId, teamId: driverId },
    stopsMade: Array.from({ length: stops }, (_, lap) => ({ lap, compound: 'hard' })),
    raceTimeInSeconds,
    retiredOnLap,
    damage: null,
  }) as unknown as CarState;

/* A race after a lap, its cars in running order. */
const lap = (...cars: CarState[]) =>
  ({ cars, redFlags: [], safetyCars: [], penalties: [] }) as unknown as RaceState;

const start = lap(car('rival', 0, 100), car('me', 0, 100.5));

describe('gapBandOf', () => {
  it('puts a gap of a second in the closer band', () => {
    expect(gapBandOf(1)).toBe('0-1s');
    expect(gapBandOf(1.1)).toBe('1-3s');
  });
});

describe('aheadOnceBothStopped', () => {
  it('judges the first lap by which both have stopped', () => {
    const laps = [
      start,
      lap(car('rival', 0), car('me', 1)),
      lap(car('me', 1), car('rival', 1)),
      lap(car('rival', 1), car('me', 1)),
    ];

    expect(aheadOnceBothStopped(laps, 1, 'me', 'rival')).toBe(true);
  });

  it('judges at the flag when the target never stops', () => {
    const laps = [start, lap(car('rival', 0), car('me', 1))];

    expect(aheadOnceBothStopped(laps, 1, 'me', 'rival')).toBe(false);
  });

  it('gives null when a car breaks down first', () => {
    const laps = [start, lap(car('me', 1), car('rival', 0, 0, 1))];

    expect(aheadOnceBothStopped(laps, 1, 'me', 'rival')).toBeNull();
  });
});

describe('undercutsOf', () => {
  const pitted = lap(car('rival', 0), car('me', 1));

  it('finds a car stopping before the car directly ahead', () => {
    expect(undercutsOf([start, pitted, lap(car('me', 1), car('rival', 1))])).toEqual([
      { gapInSeconds: 0.5, succeeded: true },
    ]);
  });

  it('leaves out a target that never stops, and one too far ahead', () => {
    expect(undercutsOf([start, pitted])).toEqual([]);
    const far = lap(car('rival', 0, 100), car('me', 0, 104));
    expect(undercutsOf([far, pitted, lap(car('me', 1), car('rival', 1))])).toEqual([]);
  });
});

describe('heldUpCars', () => {
  it('counts the cars exactly their following gap behind the car ahead', () => {
    const race = lap(car('a', 0, 100), car('b', 0, 100.3), car('c', 0, 101), car('d', 0, 101.3));

    expect(heldUpCars(race, () => 0.3)).toBe(2);
  });
});
