import { ageIn, isRookieIn, type World } from '../../../engine';

export interface DriverOption {
  readonly driverId: string;
  readonly driverName: string;
  readonly nationality: string;
  /** The driver's age in the season the career would start. */
  readonly age: number;
  /** True when that season is their first. */
  readonly rookie: boolean;
  readonly racePace: number;
  readonly qualifyingPace: number;
  /** The last season of the contract with this team. */
  readonly contractUntil: number;
}

export interface TeamOption {
  readonly teamId: string;
  readonly teamName: string;
  readonly carRating: number;
  readonly drivers: readonly DriverOption[];
}

/** The grid grouped by team, in the order the world lists its teams, for a career starting in `year`. */
export function teamOptions(world: World, year: number): TeamOption[] {
  return world.teams.map((team) => ({
    teamId: team.id,
    teamName: team.name,
    carRating: team.carRating,
    drivers: world.entries
      .filter((entry) => entry.teamId === team.id)
      .flatMap(({ driverId, contractUntil }) =>
        world.drivers
          .filter((driver) => driver.id === driverId)
          .map((driver) => ({ driver, contractUntil })),
      )
      .map(({ driver, contractUntil }) => ({
        driverId: driver.id,
        driverName: driver.name,
        nationality: driver.nationality,
        age: ageIn(driver, year),
        rookie: isRookieIn(driver, year),
        racePace: driver.racePace,
        qualifyingPace: driver.qualifyingPace,
        contractUntil,
      })),
  }));
}
