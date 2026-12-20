/**
 * Plain geometry for the circuit map: points, the distance between them, and points along a
 * straight segment. Nothing here knows about circuits; `circuitPaths.ts` builds on it.
 *
 * Unlike the engine's math, none of this needs to compute the same bits on every JavaScript
 * engine: it only decides where a dot is drawn, never how a race ends.
 */

/** A point on the map, as [x, y] in grid units. Unlike an outline's points, it may fall between them. */
export type MapPoint = readonly [x: number, y: number];

/** `value` kept within `min` and `max`, both included. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** The point `share` of the way from `start` to `end`: 0 is `start`, 1 is `end`. */
export function between(start: MapPoint, end: MapPoint, share: number): MapPoint {
  return [start[0] + (end[0] - start[0]) * share, start[1] + (end[1] - start[1]) * share];
}

/** How far apart two points are, in a straight line. */
export function distanceBetween(a: MapPoint, b: MapPoint): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/**
 * How far along the segment from `start` to `end` its nearest point to `point` is, from 0 at its
 * start to 1 at its end. 0 for a segment with no length.
 */
export function shareAlongSegment(start: MapPoint, end: MapPoint, point: MapPoint): number {
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  const squaredLength = dx * dx + dy * dy;
  if (squaredLength === 0) return 0;
  return clamp(((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / squaredLength, 0, 1);
}
