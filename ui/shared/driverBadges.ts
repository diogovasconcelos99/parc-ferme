import { isRookieIn, isSeasonComplete, isSeedDriver, type Career, type Driver } from '../../engine';
import { statsOf } from './statsCache';

/** What the icons after a driver's name say about them. */
export interface DriverBadgeFacts {
  /** A driver from real life, not one the game generated. */
  readonly real: boolean;
  /** True in the driver's first season. */
  readonly rookie: boolean;
  /** Titles won in the career by the season on view. */
  readonly titles: number;
  /** Holds the latest title decided by the season on view. */
  readonly defendingChampion: boolean;
}

export type DriverBadgesLookup = (driverId: string) => DriverBadgeFacts;

/** The badges that do not depend on titles: whether the driver is real, and a rookie that year. */
export function originBadgesOf(
  driverId: string,
  driver: Driver | undefined,
  year: number,
): Pick<DriverBadgeFacts, 'real' | 'rookie'> {
  return {
    real: isSeedDriver(driverId),
    rookie: driver !== undefined && isRookieIn(driver, year),
  };
}

/**
 * The badges of every driver as of a season of the career. A past season shows them as they were
 * during it. The current season, once every race is run, counts its own title: its winner is the
 * champion from then on.
 */
export function driverBadgesOf(career: Career, year: number): DriverBadgesLookup {
  const { champions } = statsOf(career);
  const decided = year === career.season.year && isSeasonComplete(career.season);
  const lastTitleYear = decided ? year : year - 1;
  const drivers = new Map(career.world.drivers.map((driver) => [driver.id, driver]));
  return (driverId) => {
    const driver = drivers.get(driverId);
    const titles = champions.filter(
      (champion) => champion.driverId === driverId && champion.year <= lastTitleYear,
    );
    return {
      ...originBadgesOf(driverId, driver, year),
      titles: titles.length,
      defendingChampion: titles.some((champion) => champion.year === lastTitleYear),
    };
  };
}
