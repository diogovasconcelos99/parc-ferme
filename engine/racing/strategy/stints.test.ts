import { describe, expect, it } from 'vitest';
import type { Strategy } from '../schema';
import { pitStopsOf, stintsOf } from './stints';

const twoStops: Strategy = {
  startingCompound: 'soft',
  stops: [
    { lap: 18, compound: 'medium' },
    { lap: 40, compound: 'hard' },
  ],
};

describe('stintsOf', () => {
  it('runs each stint to its stop, counting the in-lap, and the last one to the laps completed', () => {
    expect(stintsOf(twoStops, 60)).toEqual([
      { compound: 'soft', laps: 18 },
      { compound: 'medium', laps: 22 },
      { compound: 'hard', laps: 20 },
    ]);
  });

  it('gives a car with no stops one stint, and one out on the lap after a stop a last stint of 0', () => {
    expect(stintsOf({ startingCompound: 'hard', stops: [] }, 7)).toEqual([
      { compound: 'hard', laps: 7 },
    ]);
    expect(stintsOf(twoStops, 40)).toEqual([
      { compound: 'soft', laps: 18 },
      { compound: 'medium', laps: 22 },
      { compound: 'hard', laps: 0 },
    ]);
  });

  it('refuses stops after the laps completed or out of order', () => {
    expect(() => stintsOf(twoStops, 39)).toThrow(RangeError);
    const outOfOrder: Strategy = { ...twoStops, stops: [...twoStops.stops].reverse() };
    expect(() => stintsOf(outOfOrder, 60)).toThrow(RangeError);
  });
});

describe('pitStopsOf', () => {
  it('leaves out a change of tyres while the race was suspended', () => {
    const [first, second] = twoStops.stops;
    if (!first || !second) throw new Error('The strategy has two stops');

    expect(pitStopsOf([first, { ...second, duringSuspension: true }])).toEqual([first]);
  });
});
