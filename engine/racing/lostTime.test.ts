import { describe, expect, it } from 'vitest';
import { lostTimeInSecondsOf } from './lostTime';

const range = { minimumLostTimeInSeconds: 2, maximumLostTimeInSeconds: 10 };

describe('lostTimeInSecondsOf', () => {
  it('starts at the least time and stays under the most', () => {
    expect(lostTimeInSecondsOf(0, range)).toBe(2);
    expect(lostTimeInSecondsOf(0.9999, range)).toBeGreaterThan(9.9);
    expect(lostTimeInSecondsOf(0.9999, range)).toBeLessThan(10);
  });

  it('gets less likely in a straight line the more time it is', () => {
    const rollCount = 10_000;
    const lostTimes = Array.from({ length: rollCount }, (_, index) =>
      lostTimeInSecondsOf((index + 0.5) / rollCount, range),
    );
    const shareBetween = (from: number, to: number) =>
      lostTimes.filter((seconds) => seconds >= from && seconds < to).length / rollCount;

    expect(shareBetween(2, 4)).toBeCloseTo(7 / 16);
    expect(shareBetween(4, 6)).toBeCloseTo(5 / 16);
    expect(shareBetween(6, 8)).toBeCloseTo(3 / 16);
    expect(shareBetween(8, 10)).toBeCloseTo(1 / 16);
  });

  it('always gives the same time when the least is the most', () => {
    const fixed = { minimumLostTimeInSeconds: 5, maximumLostTimeInSeconds: 5 };

    expect(lostTimeInSecondsOf(0.7, fixed)).toBe(5);
  });
});
