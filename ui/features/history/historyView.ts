import { byId, isActive, teamOfDriver, type Career } from '../../../engine';
import { originBadgesOf, type DriverBadgeFacts } from '../../shared/driverBadges';
import { namesOf } from '../../shared/names';
import { compareNames } from '../../shared/sorting';
import { statsOf } from '../../shared/statsCache';

export interface HistoryRow {
  readonly year: number;
  readonly driverId: string;
  readonly driverName: string;
  /** The champion's badges in that year, the title just won included. */
  readonly driverBadges: DriverBadgeFacts;
  readonly driverTeamId: string;
  readonly driverTeamName: string;
  readonly constructorId: string;
  readonly constructorName: string;
  /** The player won the drivers' title that year. */
  readonly isPlayer: boolean;
}

/** Champions of every completed season, newest first. */
export function historyView(career: Career): HistoryRow[] {
  const names = namesOf(career);
  const { champions } = statsOf(career);
  const drivers = new Map(career.world.drivers.map((driver) => [driver.id, driver]));
  return champions
    .map((c, index) => ({
      year: c.year,
      driverId: c.driverId,
      driverName: names.driver(c.driverId),
      driverBadges: {
        ...originBadgesOf(c.driverId, drivers.get(c.driverId), c.year),
        titles: champions.slice(0, index + 1).filter((other) => other.driverId === c.driverId)
          .length,
        /* Every row's driver had just won, so a crown would be on all of them. */
        defendingChampion: false,
      },
      driverTeamId: c.driverTeamId,
      driverTeamName: names.team(c.driverTeamId),
      constructorId: c.constructorId,
      constructorName: names.team(c.constructorId),
      isPlayer: c.driverId === career.playerDriverId,
    }))
    .reverse();
}

interface RecordRow {
  readonly id: string;
  readonly name: string;
  readonly value: number;
  /** The player's driver, or the team they race for now. No team while retired or seatless. */
  readonly isPlayer: boolean;
}

export interface RankedRecordRow extends RecordRow {
  /** Rows with the same value share a rank, and the next rank skips them: 1, 1, 3. */
  readonly rank: number;
}

export interface RecordTable {
  readonly title: string;
  /** Driver tables link to profiles; team tables do not. */
  readonly kind: 'driver' | 'team';
  /** Highest first, at most `RECORD_ROWS`, leaving out zeros. */
  readonly rows: readonly RankedRecordRow[];
}

export const RECORD_ROWS = 5;

export function recordsView(career: Career): RecordTable[] {
  const stats = statsOf(career);
  const names = namesOf(career);
  const player = byId(career.world.drivers, career.playerDriverId);
  const playerTeamId =
    player && isActive(player) ? teamOfDriver(career.season, career.playerDriverId) : undefined;

  const table = <T extends { readonly id: string }>(
    title: string,
    kind: 'driver' | 'team',
    items: Iterable<T>,
    value: (item: T) => number,
  ): RecordTable => ({
    title,
    kind,
    rows: [...items]
      .map((item) => ({
        id: item.id,
        name: kind === 'driver' ? names.driver(item.id) : names.team(item.id),
        value: value(item),
        isPlayer: item.id === (kind === 'driver' ? career.playerDriverId : playerTeamId),
      }))
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value || compareNames(a.name, b.name))
      .slice(0, RECORD_ROWS)
      .map((row, _, rows) => ({
        ...row,
        rank: rows.findIndex((other) => other.value === row.value) + 1,
      })),
  });

  const all = [...stats.drivers.values()];
  const teams = [...stats.teams.values()];
  return [
    table("Drivers' titles", 'driver', all, (d) => d.titles),
    table('Wins', 'driver', all, (d) => d.wins),
    table('Poles', 'driver', all, (d) => d.poles),
    table('Wins from pole', 'driver', all, (d) => d.winsFromPole),
    table('Podiums', 'driver', all, (d) => d.podiums),
    table('Points', 'driver', all, (d) => d.points),
    table('Consecutive wins', 'driver', all, (d) => d.longestWinStreak),
    table('Consecutive titles', 'driver', all, (d) => d.mostConsecutiveTitles),
    table("Constructors' titles", 'team', teams, (t) => t.titles),
    table('Team wins', 'team', teams, (t) => t.wins),
    table('Team poles', 'team', teams, (t) => t.poles),
    table('One-twos', 'team', teams, (t) => t.oneTwos),
  ];
}
