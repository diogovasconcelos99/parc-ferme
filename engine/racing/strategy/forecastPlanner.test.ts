import { describe, expect, it } from 'vitest';
import { MAX_RATING } from '../../shared';
import { fakeBalance } from '../../testing/fakeWorld';
import type { RaceBalance } from '../balance';
import { quickestForecastPlan, type ForecastPlanInput } from './forecastPlanner';
import {
  tyreCompoundSchema,
  type CarDamage,
  type Circuit,
  type PlannedStop,
  type TyreCompound,
} from '../schema';
import { circuitLapValues, lapTime, meetsCompoundRule, stopCostInSeconds } from './tyres';

const LAPS = 9;
const circuit: Circuit = {
  id: 'test-ring',
  name: 'Test Ring',
  country: 'Nowhere',
  laps: LAPS,
  pitLossInSeconds: 5,
  tyreStress: 4,
  rainChance: 0,
};
/* Tyres that wear fast and a cheap stop, so that short races have plans with two of them. */
const worn = { wearInSecondsPerLap: 1.5, cliffLap: 4, dropOffInSecondsPerLap: 2 };
const { compounds } = fakeBalance.tyres;
const balance: RaceBalance = {
  ...fakeBalance,
  tyres: {
    ...fakeBalance.tyres,
    compounds: {
      ...compounds,
      soft: { ...compounds.soft, ...worn },
      intermediate: { ...compounds.intermediate, ...worn },
    },
  },
};
const weathers: Readonly<Record<string, readonly number[]>> = {
  'rain on the way': [0, 0, 0, 0, 0.3, 0.5, 0.6, 0.6, 0.6],
  'a drying track': [0.9, 0.75, 0.6, 0.45, 0.3, 0.15, 0, 0, 0],
  'a shower in the middle': [0, 0, 0.3, 0.7, 0.8, 0.5, 0.2, 0, 0],
  'a damp track': [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
  'heavy rain throughout': [1, 1, 1, 1, 1, 1, 1, 1, 1],
};

const forecastOn = (wetnessByLap: readonly number[]) => ({ showers: [], wetnessByLap });
const plan = (
  input: Partial<ForecastPlanInput>,
  wetnessByLap: readonly number[],
  raceBalance = balance,
) =>
  quickestForecastPlan(
    {
      tyresOn: { compound: 'soft', tyreAge: 0 },
      fromLap: 1,
      usedCompounds: [],
      mostStops: 2,
      ...input,
    },
    forecastOn(wetnessByLap),
    circuit,
    raceBalance,
  );

/* A plan's time, added up lap by lap. */
function timeOf(
  on: { readonly compound: TyreCompound; readonly tyreAge: number },
  fromLap: number,
  stops: readonly PlannedStop[],
  wetnessByLap: readonly number[],
): number {
  let { compound, tyreAge } = on;
  let timeInSeconds = 0;
  for (let lap = fromLap; lap <= LAPS; lap++) {
    timeInSeconds += lapTime(
      {
        pace: MAX_RATING,
        compound,
        tyreAge,
        wetness: wetnessByLap[lap - 1] ?? 0,
        ...circuitLapValues(circuit, balance.tyres),
        noise: 0,
      },
      balance.tyres,
    );
    tyreAge += 1;
    const stop = stops.find((planned) => planned.lap === lap);
    if (!stop) continue;
    timeInSeconds += stopCostInSeconds(circuit, balance.tyres);
    compound = stop.compound;
    tyreAge = 0;
  }
  return timeInSeconds;
}

/* Every way to stop up to twice from a lap on. */
function everyPlanFrom(fromLap: number): PlannedStop[][] {
  const stopsFrom = (first: number) =>
    Array.from({ length: LAPS - first }, (_, index) => first + index).flatMap((lap) =>
      tyreCompoundSchema.options.map((compound): PlannedStop => ({ lap, compound })),
    );
  const oneStop = stopsFrom(fromLap).map((stop) => [stop]);
  return [
    [],
    ...oneStop,
    ...oneStop.flatMap(([first]) =>
      first ? stopsFrom(first.lap + 1).map((second) => [first, second]) : [],
    ),
  ];
}

describe('quickestForecastPlan', () => {
  it.each(Object.entries(weathers))(
    'is as quick as the quickest of every plan there is, in %s',
    (_, wetnessByLap) => {
      for (const compound of tyreCompoundSchema.options) {
        for (const fromLap of [1, 4, LAPS]) {
          const tyresOn = { compound, tyreAge: fromLap - 1 };
          const quickestInSeconds = Math.min(
            ...everyPlanFrom(fromLap)
              .filter((stops) =>
                meetsCompoundRule(
                  [compound, ...stops.map((stop) => stop.compound)],
                  balance.pitRules,
                ),
              )
              .map((stops) => timeOf(tyresOn, fromLap, stops, wetnessByLap)),
          );
          const planned = plan({ tyresOn, fromLap }, wetnessByLap);

          expect(planned?.timeInSeconds ?? Infinity).toBeCloseTo(quickestInSeconds);
          if (planned) {
            expect(timeOf(tyresOn, fromLap, planned.stops, wetnessByLap)).toBeCloseTo(
              planned.timeInSeconds,
            );
          }
        }
      }
    },
  );

  it('still makes a car use two dry compounds when it never needs a wet tyre', () => {
    const damp = weathers['a damp track'] ?? [];

    expect(plan({ tyresOn: { compound: 'hard', tyreAge: 0 } }, damp)?.stops).not.toEqual([]);
    expect(
      plan({ tyresOn: { compound: 'hard', tyreAge: 0 }, usedCompounds: ['intermediate'] }, damp)
        ?.stops,
    ).toEqual([]);
  });

  it('has no plan when the rules cannot be met any more, unless it may break them', () => {
    const damp = weathers['a damp track'] ?? [];

    expect(plan({ fromLap: LAPS }, damp)).toBeNull();
    expect(plan({ fromLap: LAPS, meetsRules: false }, damp)?.stops).toEqual([]);
  });

  it('makes no stop before the earliest lap', () => {
    const wetnessByLap = weathers['a drying track'] ?? [];
    const input = { tyresOn: { compound: 'wet', tyreAge: 0 } } as const;
    const lapOf = (earliestStopLap: number) =>
      plan({ ...input, earliestStopLap }, wetnessByLap)?.stops[0]?.lap;

    expect(lapOf(1)).toBeLessThan(6);
    expect(lapOf(6)).toBe(6);
  });

  it('makes no more stops than it may', () => {
    const wetnessByLap = weathers['a shower in the middle'] ?? [];

    expect(plan({ mostStops: 1 }, wetnessByLap)?.stops).toHaveLength(1);
    expect(plan({ mostStops: 2 }, wetnessByLap)?.stops).toHaveLength(2);
  });

  it('takes no time once there are no laps left to race', () => {
    const planned = plan(
      { fromLap: LAPS + 1, usedCompounds: ['medium'] },
      weathers['heavy rain throughout'] ?? [],
    );

    expect(planned).toEqual({ stops: [], timeInSeconds: 0, isRepairing: false });
  });

  describe('with a damaged car', () => {
    const damp = weathers['a damp track'] ?? [];
    const onHards = {
      tyresOn: { compound: 'hard', tyreAge: 0 },
      usedCompounds: ['medium'],
    } as const;
    const damageOf = (damage: Partial<CarDamage>): CarDamage => ({
      permanentInSecondsPerLap: 0,
      frontWingInSecondsPerLap: 0,
      blownTyreInSecondsPerLap: 0,
      ...damage,
    });

    it('stops at once for a blown tyre, which costs the lap to the pits', () => {
      const damage = damageOf({ blownTyreInSecondsPerLap: 30 });
      const planned = plan({ ...onHards, damage }, damp);

      expect(planned?.stops[0]?.lap).toBe(1);
      expect(planned?.isRepairing).toBe(true);
    });

    it('changes a front wing that costs more than the change, or counts it to the flag', () => {
      const undamaged = plan(onHards, damp);
      const bad = plan({ ...onHards, damage: damageOf({ frontWingInSecondsPerLap: 20 }) }, damp);
      const slight = plan(
        { ...onHards, damage: damageOf({ frontWingInSecondsPerLap: 0.1 }) },
        damp,
      );

      expect(bad?.stops[0]?.lap).toBe(1);
      expect(bad?.isRepairing).toBe(true);
      expect(slight?.stops).toEqual(undamaged?.stops);
      expect(slight?.isRepairing).toBe(false);
      expect((slight?.timeInSeconds ?? 0) - (undamaged?.timeInSeconds ?? 0)).toBeCloseTo(0.9);
    });
  });
});
