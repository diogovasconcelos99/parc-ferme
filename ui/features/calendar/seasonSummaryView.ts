import {
  constructorStandings,
  driverStandings,
  teamOfDriver,
  type Career,
  type Season,
} from '../../../engine';
import { namesOf } from '../../shared/names';
import { statsOf } from '../../shared/statsCache';

export interface SeasonSummaryView {
  readonly champion: {
    readonly driverId: string;
    readonly name: string;
    readonly teamId: string;
    readonly teamName: string;
    readonly points: number;
  };
  readonly constructorsChampion: {
    readonly teamId: string;
    readonly name: string;
    readonly points: number;
  };
  /**
   * The last season of the player's contract. Null without a seat, and for a past season, since
   * only the contracts of the current grid are kept.
   */
  readonly contractUntil: number | null;
  /** The player's season. Null if they have no place in it: without a seat, or retired. */
  readonly player: {
    readonly position: number;
    readonly points: number;
    readonly wins: number;
    readonly poles: number;
    readonly podiums: number;
  } | null;
}

/** How a finished season of the career ended. Null for a season with nothing to sum up. */
export function seasonSummaryView(career: Career, season: Season): SeasonSummaryView | null {
  const { playerDriverId, world } = career;
  const names = namesOf({ world, season });
  const drivers = driverStandings(season, world.points);
  const [champion] = drivers;
  const [constructorsChampion] = constructorStandings(season, world.points);
  if (!champion || !constructorsChampion) return null;

  const player = drivers.find((row) => row.id === playerDriverId);
  const playerLine = statsOf(career)
    .drivers.get(playerDriverId)
    ?.bySeason.find((line) => line.year === season.year);

  const seat =
    season.year === career.season.year
      ? world.entries.find((entry) => entry.driverId === playerDriverId)
      : undefined;

  return {
    contractUntil: seat?.contractUntil ?? null,
    champion: {
      driverId: champion.id,
      name: names.driver(champion.id),
      teamId: teamOfDriver(season, champion.id) ?? '',
      teamName: names.teamOfDriver(champion.id),
      points: champion.points,
    },
    constructorsChampion: {
      teamId: constructorsChampion.id,
      name: names.team(constructorsChampion.id),
      points: constructorsChampion.points,
    },
    player: player
      ? {
          position: player.position,
          points: player.points,
          wins: player.finishes[0] ?? 0,
          poles: playerLine?.poles ?? 0,
          podiums: playerLine?.podiums ?? 0,
        }
      : null,
  };
}
