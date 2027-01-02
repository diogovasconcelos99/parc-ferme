import { describe, expect, it } from 'vitest';
import type { Strategy } from '../../engine';
import {
  canAddStop,
  isDrivable,
  isSamePlan,
  MOST_PLANNED_STOPS,
  shortPlan,
  strategySummary,
  withStartingCompound,
  withStopAdded,
  withStopChanged,
  withStopRemoved,
} from './plans';

const twoStops: Strategy = {
  startingCompound: 'medium',
  stops: [
    { lap: 20, compound: 'hard' },
    { lap: 45, compound: 'hard' },
  ],
};
describe('editing a plan', () => {
  it('says a plan without stops has none', () => {
    expect(strategySummary({ startingCompound: 'hard', stops: [] })).toBe(
      'start on Hard, no stops',
    );
  });

  it('changes the starting compound, or one stop, leaving the rest', () => {
    expect(withStartingCompound(twoStops, 'soft')).toEqual({
      ...twoStops,
      startingCompound: 'soft',
    });
    expect(withStopChanged(twoStops, 1, { lap: 50 }).stops).toEqual([
      { lap: 20, compound: 'hard' },
      { lap: 50, compound: 'hard' },
    ]);
    expect(withStopChanged(twoStops, 0, { compound: 'soft' }).stops).toEqual([
      { lap: 20, compound: 'soft' },
      { lap: 45, compound: 'hard' },
    ]);
  });

  it('adds a stop halfway from the last one to the flag, on the compound the car is on', () => {
    expect(withStopAdded(twoStops, 70).stops[2]).toEqual({ lap: 57, compound: 'hard' });
    expect(withStopAdded({ startingCompound: 'soft', stops: [] }, 70).stops).toEqual([
      { lap: 35, compound: 'soft' },
    ]);
  });

  it(`adds no stop past ${MOST_PLANNED_STOPS}`, () => {
    const full = withStopAdded(twoStops, 70);

    expect(full.stops).toHaveLength(MOST_PLANNED_STOPS);
    expect(withStopAdded(full, 70)).toBe(full);
  });

  it.each([
    ['one lap short of the flag', 69],
    ['past the flag', 99],
    ['not typed yet', Number.NaN],
  ])('adds no stop after one that is %s', (_, lap) => {
    const plan: Strategy = { startingCompound: 'soft', stops: [{ lap, compound: 'medium' }] };

    expect(canAddStop(plan, 70)).toBe(false);
    expect(withStopAdded(plan, 70)).toBe(plan);
  });

  it('adds a stop on the last lap that can have one', () => {
    const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 68, compound: 'medium' }] };

    expect(withStopAdded(plan, 70).stops[1]?.lap).toBe(69);
  });

  it('removes one stop by its index', () => {
    expect(withStopRemoved(twoStops, 0).stops).toEqual([{ lap: 45, compound: 'hard' }]);
  });
});

describe('isDrivable', () => {
  const plan = (...laps: readonly number[]): Strategy => ({
    startingCompound: 'soft',
    stops: laps.map((lap) => ({ lap, compound: 'hard' })),
  });

  it('takes stops in order, before the last lap of the race', () => {
    expect([plan(), plan(1), plan(20, 69)].every((each) => isDrivable(each, 70))).toBe(true);
    expect(
      [plan(0), plan(70), plan(20, 20), plan(30, 20), plan(Number.NaN)].some((each) =>
        isDrivable(each, 70),
      ),
    ).toBe(false);
  });
});

it('compares plans by their tyres and laps', () => {
  expect(isSamePlan(twoStops, { ...twoStops, stops: [...twoStops.stops] })).toBe(true);
  expect(isSamePlan(twoStops, withStartingCompound(twoStops, 'soft'))).toBe(false);
  expect(isSamePlan(twoStops, withStopChanged(twoStops, 1, { lap: 46 }))).toBe(false);
  expect(isSamePlan(twoStops, withStopRemoved(twoStops, 1))).toBe(false);
});

it('writes a plan short, by the letters of its tyres', () => {
  const oneStop = withStopRemoved(twoStops, 1);

  expect([twoStops, oneStop, withStopRemoved(oneStop, 0)].map(shortPlan)).toEqual([
    'M-H-H · box laps 20, 45',
    'M-H · box lap 20',
    'M · no stops',
  ]);
});
