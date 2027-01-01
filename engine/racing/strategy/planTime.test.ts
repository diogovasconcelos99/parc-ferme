import { describe, expect, it } from 'vitest';
import { MAX_RATING } from '../../shared';
import { fakeBalance } from '../../testing/fakeWorld';
import type { RaceBalance } from '../balance';
import { planTimeInSeconds, type PlanTimeInput } from './planTime';
import { safetyCarStopCostInSeconds } from '../on-track/safetyCar';
import type { CarDamage, Circuit } from '../schema';
import { circuitLapValues, lapTime, stopCostInSeconds } from './tyres';

const balance: RaceBalance = {
  ...fakeBalance,
  safetyCar: { ...fakeBalance.safetyCar, shortestStayInLaps: 3 },
};
const circuit: Circuit = {
  id: 'ring',
  name: 'Ring',
  country: 'Nowhere',
  laps: 20,
  pitLossInSeconds: 20,
  tyreStress: 3,
  rainChance: 0,
};
const forecastOf = (wetness: number) => ({
  showers: [],
  wetnessByLap: Array<number>(circuit.laps).fill(wetness),
});
const bentWing: CarDamage = {
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 4,
  blownTyreInSecondsPerLap: 0,
};
/* From lap 17, so four laps are left. */
const input: PlanTimeInput = {
  tyresOn: { compound: 'soft', tyreAge: 5 },
  fromLap: 17,
  stops: [],
  damage: null,
};
const timeOf = (changes: Partial<PlanTimeInput> = {}, wetness = 0, calledOnLap?: number) =>
  planTimeInSeconds(
    { ...input, ...changes },
    {
      forecast: forecastOf(wetness),
      safetyCar: calledOnLap === undefined ? undefined : { calledOnLap },
    },
    circuit,
    balance,
  );
const lapOn = (compound: 'soft' | 'hard' | 'intermediate', tyreAge: number, wetness = 0) =>
  lapTime(
    {
      pace: MAX_RATING,
      compound,
      tyreAge,
      wetness,
      ...circuitLapValues(circuit, balance.tyres),
      noise: 0,
    },
    balance.tyres,
  );
const stopCost = stopCostInSeconds(circuit, balance.tyres);

describe('planTimeInSeconds', () => {
  it('adds up the laps left on tyres that wear, and each stop', () => {
    expect(timeOf()).toBeCloseTo(
      lapOn('soft', 5) + lapOn('soft', 6) + lapOn('soft', 7) + lapOn('soft', 8),
    );
    expect(timeOf({ stops: [{ lap: 18, compound: 'hard' }] })).toBeCloseTo(
      lapOn('soft', 5) + lapOn('soft', 6) + stopCost + lapOn('hard', 0) + lapOn('hard', 1),
    );
  });

  it('counts how wet the track is for the tyres', () => {
    expect(timeOf({ stops: [{ lap: 17, compound: 'intermediate' }] }, 0.5)).toBeCloseTo(
      lapOn('soft', 5, 0.5) +
        stopCost +
        lapOn('intermediate', 0, 0.5) +
        lapOn('intermediate', 1, 0.5) +
        lapOn('intermediate', 2, 0.5),
    );
  });

  it('counts damage on every lap until a stop puts it right', () => {
    expect(timeOf({ damage: bentWing }) - timeOf()).toBeCloseTo(4 * 4);
    const stops = [{ lap: 17, compound: 'hard' as const }];
    expect(timeOf({ damage: bentWing, stops }) - timeOf({ stops })).toBeCloseTo(
      4 + balance.damage.frontWingChangeInSeconds,
    );
  });

  it('counts only the stops behind the safety car, at what they cost there', () => {
    /* Called on lap 17, teams expect to race again from lap 20. */
    expect(timeOf({}, 0, 17)).toBeCloseTo(lapOn('soft', 8));
    expect(timeOf({ stops: [{ lap: 17, compound: 'hard' }] }, 0, 17)).toBeCloseTo(
      safetyCarStopCostInSeconds(circuit, balance, { isOutLapRaced: false }) + lapOn('hard', 2),
    );
    expect(timeOf({ stops: [{ lap: 19, compound: 'hard' }] }, 0, 17)).toBeCloseTo(
      safetyCarStopCostInSeconds(circuit, balance, { isOutLapRaced: true }) + lapOn('hard', 0),
    );
  });
});
