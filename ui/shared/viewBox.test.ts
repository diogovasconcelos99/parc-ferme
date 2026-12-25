import { describe, expect, it } from 'vitest';
import { viewBoxAround } from './viewBox';

describe('viewBoxAround', () => {
  it('covers every point, with the margin on all sides', () => {
    const points = [
      [10, 40],
      [-20, 100],
      [50, 60],
    ] as const;

    expect(viewBoxAround(points, 5)).toBe('-25 35 80 70');
  });
});
