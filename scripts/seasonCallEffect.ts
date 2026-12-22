/**
 * What a call policy is worth over a season: one driver follows it in every race, every other car
 * keeps to its plan, and the championship is counted again.
 */
import { driverStandings, type PointsSystem, type RaceResult } from '../engine/racing';
import type { Season } from '../engine/season';

/** One driver's season with a policy, against the same season on the team plan. */
export interface DriverSeasonEffect {
  /** The driver's championship position on the team plan: 1 for the champion. */
  readonly planPosition: number;
  readonly calledPosition: number;
  readonly gainInPoints: number;
}

/** What one policy did over every driver's season. */
export interface SeasonEffect {
  readonly driverSeasons: number;
  readonly gainInPoints: number;
  /** Championship places gained, on average. */
  readonly gainInPlaces: number;
  readonly movedUpShare: number;
  readonly movedDownShare: number;
  readonly titlesWon: number;
  readonly titlesLost: number;
  /** The lowest team-plan position a title was won from, or null when none was won. */
  readonly lowestTitleWinnerPosition: number | null;
}

/**
 * A driver's season with the races in `calledResults`, by their place in the season, in place of
 * the recorded ones. A race without one is as recorded.
 */
export function driverSeasonEffect(
  season: Pick<Season, 'entries' | 'results'>,
  driverId: string,
  calledResults: ReadonlyMap<number, RaceResult>,
  points: PointsSystem,
): DriverSeasonEffect {
  const standingOf = (results: Season['results']) => {
    const standing = driverStandings({ entries: season.entries, results }, points).find(
      (row) => row.id === driverId,
    );
    if (!standing) throw new RangeError(`${driverId} is not in the standings`);
    return standing;
  };
  const plan = standingOf(season.results);
  const called = standingOf(
    season.results.map((result, race) => calledResults.get(race) ?? result),
  );
  return {
    planPosition: plan.position,
    calledPosition: called.position,
    gainInPoints: called.points - plan.points,
  };
}

/** The effects added up. All 0 for none. */
export function seasonEffect(effects: readonly DriverSeasonEffect[]): SeasonEffect {
  const driverSeasons = effects.length;
  const perDriverSeason = (total: number) => (driverSeasons === 0 ? 0 : total / driverSeasons);
  const count = (matches: (effect: DriverSeasonEffect) => boolean) =>
    effects.filter(matches).length;
  const won = effects.filter((each) => each.planPosition > 1 && each.calledPosition === 1);
  return {
    driverSeasons,
    gainInPoints: perDriverSeason(effects.reduce((total, each) => total + each.gainInPoints, 0)),
    gainInPlaces: perDriverSeason(
      effects.reduce((total, each) => total + each.planPosition - each.calledPosition, 0),
    ),
    movedUpShare: perDriverSeason(count((each) => each.calledPosition < each.planPosition)),
    movedDownShare: perDriverSeason(count((each) => each.calledPosition > each.planPosition)),
    titlesWon: won.length,
    titlesLost: count((each) => each.planPosition === 1 && each.calledPosition > 1),
    lowestTitleWinnerPosition:
      won.length === 0 ? null : Math.max(...won.map((each) => each.planPosition)),
  };
}
