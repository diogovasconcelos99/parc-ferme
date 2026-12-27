import { describe, expect, it } from 'vitest';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from './raceNoise';

describe('lapNoiseDeviationInSeconds', () => {
  it('is 0.167% of the reference lap', () => {
    expect(lapNoiseDeviationInSeconds(100)).toBeCloseTo(0.167, 10);
  });
});

describe('noisyFollowingGapInSeconds', () => {
  it('spreads the following gap a tenth either way', () => {
    expect(noisyFollowingGapInSeconds(0.35, 0)).toBeCloseTo(0.25, 10);
    expect(noisyFollowingGapInSeconds(0.35, 0.5)).toBeCloseTo(0.35, 10);
    expect(noisyFollowingGapInSeconds(0.35, 0.999999)).toBeCloseTo(0.45, 5);
  });

  it('never puts the car ahead of the one it follows', () => {
    expect(noisyFollowingGapInSeconds(0.05, 0)).toBe(0);
  });
});
