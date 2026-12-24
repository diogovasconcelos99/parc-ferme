import { describe, expect, it, vi } from 'vitest';
import { expectedPositions, type Career, type Season } from '../../engine';
import { expectedPositionsOf } from './expectedPositionsCache';

vi.mock('../../engine');

describe('expectedPositionsOf', () => {
  it('ranks each season once', () => {
    vi.mocked(expectedPositions).mockImplementation(() => ({
      drivers: new Map(),
      teams: new Map(),
    }));
    const world = {} as Career['world'];
    const season = {} as Season;

    const first = expectedPositionsOf(world, season);

    expect(expectedPositionsOf(world, season)).toBe(first);
    expectedPositionsOf(world, {} as Season);
    expect(expectedPositions).toHaveBeenCalledTimes(2);
  });
});
