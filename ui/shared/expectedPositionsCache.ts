import { expectedPositions, type Career, type Season } from '../../engine';

/*
 * A season object never changes, and neither do the balance weights its expected positions come
 * from, so each season is ranked once however often a view is rendered. A season no longer
 * referenced drops out with its positions.
 */
const cache = new WeakMap<Season, ReturnType<typeof expectedPositions>>();

/** Where each driver and team would rank on pace alone in one season. */
export function expectedPositionsOf(world: Career['world'], season: Season) {
  let positions = cache.get(season);
  if (!positions) {
    positions = expectedPositions(world, season);
    cache.set(season, positions);
  }
  return positions;
}
