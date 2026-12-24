import type { Season } from '../../engine';
import { carRankIn } from './carRank';

/** A team's car in a season: its rating and where that ranks among the cars. */
export function seasonCarOf(season: Season | undefined, teamId: string) {
  const carRating = season?.ratings.cars[teamId]?.carRating ?? 0;
  return { carRating, carRank: carRankIn(season, carRating) };
}
