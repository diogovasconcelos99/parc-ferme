/** How independent seasons play out: how many drivers win, and how close the titles are. */
import { createRng, SEED_YEAR, simulateSeason, type World } from '../engine';
import { constructorStandings, driverStandings, type PointsSystem } from '../engine/racing';
import type { Season } from '../engine/season';
import { median } from './stats';

/** How one finished season played out. */
export interface SeasonShape {
  readonly raceWinners: number;
  readonly podiumFinishers: number;
  /** The drivers' champion's points ahead of the runner-up. */
  readonly driverTitleMargin: number;
  readonly teamTitleMargin: number;
  /**
   * The first round, 1-based, after which no other driver can reach the leader's points. A title
   * that could still be tied goes on to the next round.
   */
  readonly decidingRound: number;
}

export interface SeasonMetrics {
  readonly rounds: number;
  /** Averages over the seasons. */
  readonly raceWinners: number;
  readonly podiumFinishers: number;
  /** Medians over the seasons. */
  readonly driverTitleMargin: number;
  readonly teamTitleMargin: number;
  readonly decidingRound: number;
}

export function seasonShape(
  season: Pick<Season, 'entries' | 'results' | 'calendar'>,
  points: PointsSystem,
): SeasonShape {
  const margin = (table: readonly { readonly points: number }[]) =>
    (table[0]?.points ?? 0) - (table[1]?.points ?? 0);
  const mostPointsARace = Math.max(0, ...points.race);
  let decidingRound = season.calendar.length;
  for (let round = 1; round < season.calendar.length; round++) {
    const soFar = { entries: season.entries, results: season.results.slice(0, round) };
    const lead = margin(driverStandings(soFar, points));
    if (lead > mostPointsARace * (season.calendar.length - round)) {
      decidingRound = round;
      break;
    }
  }
  const finishers = (places: number) =>
    new Set(
      season.results.flatMap((result) =>
        result.classified.slice(0, places).map((car) => car.driverId),
      ),
    ).size;
  return {
    raceWinners: finishers(1),
    podiumFinishers: finishers(3),
    driverTitleMargin: margin(driverStandings(season, points)),
    teamTitleMargin: margin(constructorStandings(season, points)),
    decidingRound,
  };
}

/**
 * The metrics over `seasons` independent seed-year seasons, from seeds `firstSeed` on, the same
 * seasons `summarise` reads.
 */
export function seasonMetrics(world: World, seasons: number, firstSeed: number): SeasonMetrics {
  const shapes = Array.from({ length: seasons }, (_, index) => {
    const { season } = simulateSeason(world, SEED_YEAR, createRng((firstSeed + index) >>> 0));
    return seasonShape(season, world.points);
  });
  const values = (of: keyof SeasonShape) => shapes.map((shape) => shape[of]);
  const mean = (of: keyof SeasonShape) =>
    values(of).reduce((total, value) => total + value, 0) / shapes.length;
  return {
    rounds: world.circuits.length,
    raceWinners: mean('raceWinners'),
    podiumFinishers: mean('podiumFinishers'),
    driverTitleMargin: median(values('driverTitleMargin')),
    teamTitleMargin: median(values('teamTitleMargin')),
    decidingRound: median(values('decidingRound')),
  };
}
