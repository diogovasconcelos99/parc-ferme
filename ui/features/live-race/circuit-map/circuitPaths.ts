/**
 * A circuit's outline as paths a car can be placed on, for the circuit map. The track and the pit
 * lane are drawn as straight segments through the outline's points, and a car is placed on those
 * same segments, so a dot never strays off the line it is drawn on. Distances are in grid units,
 * along the path from its first point.
 */
import type { CircuitOutline, OutlinePoint } from '../../../../engine';
import { between, clamp, distanceBetween, shareAlongSegment, type MapPoint } from './geometry';

/** Straight segments through a list of points, with how far along them each point is. */
export interface MapPath {
  readonly points: readonly MapPoint[];
  /** A closed path's last point joins back to its first, as the track does. */
  readonly closed: boolean;
  /**
   * How far along the path each point is: index i is point i. A closed path has one more entry,
   * its length, for the way back to the first point.
   */
  readonly distancesAlong: readonly number[];
  /** The whole path's length: a closed path's includes the way back to its first point. */
  readonly length: number;
}

/** A circuit's track and pit lane, with where they meet. */
export interface CircuitPaths {
  /** The track in racing order, from the start/finish line: a closed loop. */
  readonly track: MapPath;
  /** The pit lane, from where it leaves the track to where it rejoins it. */
  readonly pitLane: MapPath;
  /** How far round the lap, from the start/finish line, the pit lane leaves the track. */
  readonly pitEntryAlongTrack: number;
  /** How far round the lap, from the start/finish line, the pit lane rejoins the track. */
  readonly pitExitAlongTrack: number;
  /** How far along the pit lane its point beside the start/finish line is. */
  readonly lineAlongPitLane: number;
}

/*
 * Outlines never change once loaded, so a circuit's paths are worked out once, on first use, and
 * not again on every frame the map draws. An outline no longer referenced drops out with its paths.
 */
const cache = new WeakMap<CircuitOutline, CircuitPaths>();

/**
 * A circuit's track and pit lane as paths, with where the pit lane leaves and rejoins the track and
 * its point beside the start/finish line, each the nearest point to the pit lane's ends and to the
 * line. None of this assumes the pit lane's ends lie exactly on the track.
 */
export function circuitPathsOf(outline: CircuitOutline): CircuitPaths {
  const cached = cache.get(outline);
  if (cached) return cached;
  const track = mapPathOf(outline.track, true);
  const pitLane = mapPathOf(outline.pitLane, false);
  const paths: CircuitPaths = {
    track,
    pitLane,
    pitEntryAlongTrack: distanceAlong(track, endOf(pitLane, 'first')),
    pitExitAlongTrack: distanceAlong(track, endOf(pitLane, 'last')),
    lineAlongPitLane: distanceAlong(pitLane, endOf(track, 'first')),
  };
  cache.set(outline, paths);
  return paths;
}

/** Straight segments through `points`, joined back to the first when `closed`. Throws for none. */
export function mapPathOf(points: readonly (MapPoint | OutlinePoint)[], closed: boolean): MapPath {
  const [first] = points;
  if (!first) throw new RangeError('A path needs at least one point');
  const ends = closed ? [...points, first] : points;
  const distancesAlong = [0];
  let travelled = 0;
  for (let index = 1; index < ends.length; index++) {
    travelled += distanceBetween(pointOf(ends, index - 1), pointOf(ends, index));
    distancesAlong.push(travelled);
  }
  return { points, closed, distancesAlong, length: travelled };
}

/**
 * The point `distance` along the path. On a closed path the distance goes round as many times as
 * it needs, either way; on an open one it stops at either end.
 */
export function pointAtDistance(path: MapPath, distance: number): MapPoint {
  const { points, closed, distancesAlong, length } = path;
  if (length === 0) return pointOf(points, 0);
  const along = closed ? ((distance % length) + length) % length : clamp(distance, 0, length);
  const segment = segmentAt(distancesAlong, along);
  const start = pointOf(points, segment);
  const end = pointOf(points, (segment + 1) % points.length);
  const segmentStart = distancesAlong[segment] ?? 0;
  const segmentLength = (distancesAlong[segment + 1] ?? segmentStart) - segmentStart;
  return segmentLength === 0 ? start : between(start, end, (along - segmentStart) / segmentLength);
}

/**
 * The point `away` to one side of the path at `distance` along it, square to the way the path runs
 * there: outside a closed path, so that it is off a track and not across its infield.
 */
export function pointBesidePath(path: MapPath, distance: number, away: number): MapPoint {
  const [x, y] = pointAtDistance(path, distance);
  const before = pointAtDistance(path, distance - DIRECTION_STEP);
  const after = pointAtDistance(path, distance + DIRECTION_STEP);
  const [dx, dy] = [after[0] - before[0], after[1] - before[1]];
  const length = Math.hypot(dx, dy) || 1;
  const [acrossX, acrossY] = [(-dy / length) * away, (dx / length) * away];
  const side: MapPoint = [x + acrossX, y + acrossY];
  return path.closed && isInside(path.points, side) ? [x - acrossX, y - acrossY] : side;
}

/* How far either side of a point its direction is taken from, in grid units. */
const DIRECTION_STEP = 5;

/* Whether a point is inside a loop: a ray from it then crosses the loop an odd number of times. */
function isInside(loop: readonly MapPoint[], [x, y]: MapPoint): boolean {
  let inside = false;
  for (const [index, [startX, startY]] of loop.entries()) {
    const [endX, endY] = pointOf(loop, (index + 1) % loop.length);
    if (startY > y === endY > y) continue;
    if (x < startX + ((y - startY) / (endY - startY)) * (endX - startX)) inside = !inside;
  }
  return inside;
}

/**
 * How far along the path its nearest point to `point` is. When two segments are equally near, the
 * one earlier along the path wins.
 */
export function distanceAlong(path: MapPath, point: MapPoint): number {
  const { points, distancesAlong } = path;
  const segments = distancesAlong.length - 1;
  if (segments === 0) return 0;
  let nearest = { away: Infinity, along: 0 };
  for (let segment = 0; segment < segments; segment++) {
    const start = pointOf(points, segment);
    const end = pointOf(points, (segment + 1) % points.length);
    const share = shareAlongSegment(start, end, point);
    const away = distanceBetween(between(start, end, share), point);
    if (away < nearest.away) {
      const segmentStart = distancesAlong[segment] ?? 0;
      const segmentLength = (distancesAlong[segment + 1] ?? segmentStart) - segmentStart;
      nearest = { away, along: segmentStart + share * segmentLength };
    }
  }
  return nearest.along;
}

/*
 * The segment `along` falls on: the last one starting at or before it, found by halving the list.
 * The path's very end falls on its last segment.
 */
function segmentAt(distancesAlong: readonly number[], along: number): number {
  let low = 0;
  let high = distancesAlong.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >>> 1;
    if ((distancesAlong[middle] ?? Infinity) <= along) low = middle;
    else high = middle;
  }
  return low;
}

function endOf(path: MapPath, which: 'first' | 'last'): MapPoint {
  return pointOf(path.points, which === 'first' ? 0 : path.points.length - 1);
}

function pointOf(points: readonly MapPoint[], index: number): MapPoint {
  const point = points[index];
  if (!point) throw new RangeError(`A path has no point ${index}`);
  return point;
}
