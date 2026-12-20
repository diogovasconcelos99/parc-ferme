import { describe, expect, it } from 'vitest';
import { between, clamp, distanceBetween, shareAlongSegment } from './geometry';

describe('clamp', () => {
  it('keeps a value within its bounds, both included', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
    expect(clamp(10, 0, 10)).toBe(10);
  });
});

describe('between', () => {
  it('runs from the start at 0 to the end at 1', () => {
    expect(between([0, 0], [100, 50], 0)).toEqual([0, 0]);
    expect(between([0, 0], [100, 50], 0.5)).toEqual([50, 25]);
    expect(between([0, 0], [100, 50], 1)).toEqual([100, 50]);
  });
});

describe('distanceBetween', () => {
  it('measures a straight line, either way round', () => {
    expect(distanceBetween([0, 0], [30, 40])).toBe(50);
    expect(distanceBetween([30, 40], [0, 0])).toBe(50);
    expect(distanceBetween([7, 7], [7, 7])).toBe(0);
  });
});

describe('shareAlongSegment', () => {
  it("finds the nearest point's share of the way along the segment", () => {
    expect(shareAlongSegment([0, 0], [100, 0], [25, 10])).toBe(0.25);
    expect(shareAlongSegment([0, 0], [100, 0], [100, -5])).toBe(1);
  });

  it('stops at either end of the segment', () => {
    expect(shareAlongSegment([0, 0], [100, 0], [-30, 0])).toBe(0);
    expect(shareAlongSegment([0, 0], [100, 0], [150, 20])).toBe(1);
  });

  it('is 0 for a segment with no length', () => {
    expect(shareAlongSegment([7, 7], [7, 7], [20, 20])).toBe(0);
  });
});
