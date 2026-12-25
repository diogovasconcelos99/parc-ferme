/**
 * The `viewBox` of an SVG drawing of these points: their bounds, with a margin all round so that
 * nothing drawn on an edge is cut off.
 */
export function viewBoxAround(
  points: readonly (readonly [number, number])[],
  margin: number,
): string {
  const horizontals = points.map(([horizontal]) => horizontal);
  const verticals = points.map(([, vertical]) => vertical);
  const left = Math.min(...horizontals) - margin;
  const top = Math.min(...verticals) - margin;
  const width = Math.max(...horizontals) + margin - left;
  const height = Math.max(...verticals) + margin - top;
  return `${left} ${top} ${width} ${height}`;
}
