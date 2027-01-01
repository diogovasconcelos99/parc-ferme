import { describe, expect, it } from 'vitest';
import { circuitOutlineOf, loadSeedWorld, pitEntryAtOf } from '../../../../engine';
import { fakeCircuitOutline } from '../../../testing/fakeCircuitOutline';
import {
  circuitPathsOf,
  distanceAlong,
  mapPathOf,
  pointBesidePath,
  pointAtDistance,
} from './circuitPaths';

/* A 100 by 100 square, closed: 400 round. */
const square = mapPathOf(
  [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ],
  true,
);
/* An L, open: 100 right then 50 down, 150 long. */
const corner = mapPathOf(
  [
    [0, 0],
    [100, 0],
    [100, 50],
  ],
  false,
);

describe('mapPathOf', () => {
  it('measures a closed path back to its first point', () => {
    expect(square.distancesAlong).toEqual([0, 100, 200, 300, 400]);
    expect(square.length).toBe(400);
  });

  it('measures an open path only between its ends', () => {
    expect(corner.distancesAlong).toEqual([0, 100, 150]);
    expect(corner.length).toBe(150);
  });

  it('throws for no points', () => {
    expect(() => mapPathOf([], true)).toThrow(RangeError);
  });
});

describe('pointAtDistance', () => {
  it('runs along each segment at an even pace by distance', () => {
    expect(pointAtDistance(square, 0)).toEqual([0, 0]);
    expect(pointAtDistance(square, 50)).toEqual([50, 0]);
    expect(pointAtDistance(square, 150)).toEqual([100, 50]);
    expect(pointAtDistance(square, 350)).toEqual([0, 50]);
  });

  it('goes round a closed path as many times as it needs, either way', () => {
    expect(pointAtDistance(square, 400)).toEqual([0, 0]);
    expect(pointAtDistance(square, 450)).toEqual([50, 0]);
    expect(pointAtDistance(square, -50)).toEqual([0, 50]);
  });

  it('stops at the ends of an open path', () => {
    expect(pointAtDistance(corner, 125)).toEqual([100, 25]);
    expect(pointAtDistance(corner, 150)).toEqual([100, 50]);
    expect(pointAtDistance(corner, 500)).toEqual([100, 50]);
    expect(pointAtDistance(corner, -10)).toEqual([0, 0]);
  });

  it('passes over a repeated point', () => {
    const repeated = mapPathOf(
      [
        [0, 0],
        [100, 0],
        [100, 0],
        [100, 100],
      ],
      false,
    );
    expect(pointAtDistance(repeated, 100)).toEqual([100, 0]);
    expect(pointAtDistance(repeated, 150)).toEqual([100, 50]);
  });

  it('stays on the only point of a path with no length', () => {
    expect(pointAtDistance(mapPathOf([[7, 7]], true), 30)).toEqual([7, 7]);
  });
});

describe('distanceAlong', () => {
  it('finds the nearest point on the path, off it or on it', () => {
    expect(distanceAlong(corner, [50, 10])).toBe(50);
    expect(distanceAlong(corner, [120, 25])).toBe(125);
    expect(distanceAlong(corner, [100, 0])).toBe(100);
  });

  it('includes the way back to the first point on a closed path', () => {
    expect(distanceAlong(square, [-5, 50])).toBe(350);
  });

  it('stops at the ends of an open path', () => {
    expect(distanceAlong(corner, [-20, -20])).toBe(0);
    expect(distanceAlong(corner, [100, 90])).toBe(150);
  });
});

describe('circuitPathsOf', () => {
  const paths = circuitPathsOf(fakeCircuitOutline);

  it('lays out the track from the start/finish line and the pit lane from its entry', () => {
    expect(paths.track.length).toBe(3200);
    expect(paths.pitLane.length).toBeCloseTo(50 + 520 + 50);
  });

  it('finds where the pit lane leaves and rejoins the track, round the lap from the line', () => {
    expect(paths.pitEntryAlongTrack).toBe(2900);
    expect(paths.pitExitAlongTrack).toBe(300);
  });

  it('has the pit entry where the race has it, at every circuit', () => {
    for (const { id } of loadSeedWorld().circuits) {
      const { pitEntryAlongTrack, track } = circuitPathsOf(circuitOutlineOf(id));

      expect(pitEntryAlongTrack / track.length, id).toBeCloseTo(pitEntryAtOf(id), 3);
    }
  });

  it("finds the pit lane's point beside the start/finish line", () => {
    expect(paths.lineAlongPitLane).toBeCloseTo(50 + 260);
    expect(pointAtDistance(paths.pitLane, paths.lineAlongPitLane)).toEqual([500, 130]);
  });

  it('works an outline out once', () => {
    expect(circuitPathsOf(fakeCircuitOutline)).toBe(paths);
  });
});

describe('pointBesidePath', () => {
  const corners = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ] as const;

  it('is square to a closed path and outside it, whichever way round it runs', () => {
    for (const loop of [mapPathOf(corners, true), mapPathOf([...corners].reverse(), true)]) {
      /* The point half way along the first side, wherever the loop starts. */
      const distance = distanceAlong(loop, [50, 0]);
      expect(pointBesidePath(loop, distance, 10)).toEqual([50, -10]);
    }
  });

  it('keeps to one side of an open path', () => {
    expect(pointBesidePath(mapPathOf(corners.slice(0, 2), false), 50, 10)).toEqual([50, 10]);
  });
});
