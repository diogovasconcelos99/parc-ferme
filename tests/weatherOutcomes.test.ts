import { describe, expect, it } from 'vitest';
import type { CarState, RaceState, TyreCompound } from '../engine/racing';
import { weatherOutcomesOf } from '../scripts/weatherOutcomes';

const WET_TRACK = {
  wetFrom: 0.25,
  veryWetFrom: 0.65,
  slickLossInSeconds: 27,
  intermediateLossInSeconds: 9,
  wetLossInSeconds: 2,
};

/* A car on a compound, with the stops it has made and the lap it retired on. */
const car = (startingCompound: TyreCompound, stops = 0, retiredOnLap: number | null = null) =>
  ({
    startingCompound,
    stopsMade: Array.from({ length: stops }, () => ({ lap: 1, compound: startingCompound })),
    retiredOnLap,
  }) as unknown as CarState;

/* The race on its grid and after each lap of this weather, with the same cars, by grid slot. */
const lapsOf = (wetnessByLap: number[], cars: CarState[]) =>
  Array.from(
    { length: wetnessByLap.length + 1 },
    (_, lapsCompleted) =>
      ({
        weather: { showers: [], wetnessByLap },
        cars: cars.map((raced, slot) => ({
          ...raced,
          entry: { driverId: `driver-${slot}` },
          lapsCompleted: Math.min(lapsCompleted, raced.lapsCompleted ?? Infinity),
        })),
      }) as unknown as RaceState,
  );

describe('weatherOutcomesOf', () => {
  it('tells a wet start from a race that is wet throughout', () => {
    const cars = [car('intermediate')];

    expect(weatherOutcomesOf(lapsOf([0.5, 0.25], cars), WET_TRACK)).toMatchObject({
      startsWet: true,
      isWetThroughout: true,
    });
    expect(weatherOutcomesOf(lapsOf([0.5, 0.24], cars), WET_TRACK)).toMatchObject({
      startsWet: true,
      isWetThroughout: false,
    });
    expect(weatherOutcomesOf(lapsOf([0.1, 0.5], cars), WET_TRACK)).toMatchObject({
      startsWet: false,
      isWetThroughout: false,
    });
  });

  it('counts the laps on tyres too dry and too wet for the track', () => {
    /* Dry, wet and very wet: each kind of tyre is right for one of them. */
    const onLaps = (compound: TyreCompound) => {
      const laps = lapsOf([0, 0.25, 0.65], [car(compound)]);
      const { tooDryCarLaps, tooWetCarLaps } = weatherOutcomesOf(laps, WET_TRACK);
      return [tooDryCarLaps, tooWetCarLaps];
    };

    expect(onLaps('medium')).toEqual([2, 0]);
    expect(onLaps('intermediate')).toEqual([1, 1]);
    expect(onLaps('wet')).toEqual([0, 2]);
  });

  it('leaves out the laps a lapped car does not run', () => {
    const lapped = { ...car('soft'), lapsCompleted: 2 };

    expect(weatherOutcomesOf(lapsOf([0.5, 0.5, 0.5], [lapped]), WET_TRACK).tooDryCarLaps).toBe(2);
  });

  it('leaves out the laps of a retired car, but counts its stops', () => {
    const laps = lapsOf([0.5], [car('soft', 2, 1), car('intermediate', 1)]);

    expect(weatherOutcomesOf(laps, WET_TRACK)).toMatchObject({ tooDryCarLaps: 0, stops: 3 });
  });
});
