import { describe, expect, it } from 'vitest';
import {
  circuitOutlineOf,
  circuitOutlineSchema,
  circuitOutlinesSchema,
  OUTLINE_GRID_SIZE,
} from './circuitOutlines';
import outlines from '../data/circuitOutlines.json';
import { loadSeedWorld } from './seed';

const square = {
  circuitId: 'square',
  track: [
    [0, 0],
    [1000, 0],
    [1000, 1000],
    [0, 1000],
  ],
  sectorEnds: [0.3, 0.65],
  pitLane: [
    [100, 20],
    [900, 20],
  ],
};

describe('circuitOutlineSchema', () => {
  it('accepts an outline on the grid', () => {
    expect(circuitOutlineSchema.parse(square)).toEqual(square);
  });

  it('rejects a point off the grid or between whole coordinates', () => {
    for (const point of [
      [-1, 0],
      [0, OUTLINE_GRID_SIZE + 1],
      [10.5, 0],
    ]) {
      const outline = { ...square, track: [...square.track, point] };
      expect(circuitOutlineSchema.safeParse(outline).success).toBe(false);
    }
  });

  it('rejects a track of fewer than 3 points and a pit lane of fewer than 2', () => {
    expect(
      circuitOutlineSchema.safeParse({ ...square, track: square.track.slice(0, 2) }).success,
    ).toBe(false);
    expect(
      circuitOutlineSchema.safeParse({ ...square, pitLane: square.pitLane.slice(0, 1) }).success,
    ).toBe(false);
  });

  it('rejects a sector 1 that ends after sector 2', () => {
    expect(circuitOutlineSchema.safeParse({ ...square, sectorEnds: [0.7, 0.4] }).success).toBe(
      false,
    );
  });
});

describe('circuitOutlinesSchema', () => {
  it('rejects two outlines for one circuit', () => {
    expect(circuitOutlinesSchema.safeParse([square, square]).success).toBe(false);
  });
});

describe('outline data', () => {
  it('holds one valid outline for every circuit of the seed world, and none for any other', () => {
    const outlineIds = circuitOutlinesSchema.parse(outlines).map((outline) => outline.circuitId);
    const circuitIds = loadSeedWorld().circuits.map((circuit) => circuit.id);
    expect([...outlineIds].sort()).toEqual([...circuitIds].sort());
  });
});

describe('circuitOutlineOf', () => {
  it("gives a circuit's outline by its id", () => {
    expect(circuitOutlineOf('monza').circuitId).toBe('monza');
  });

  it('throws for a circuit with no outline', () => {
    expect(() => circuitOutlineOf('nowhere')).toThrow(RangeError);
  });
});
