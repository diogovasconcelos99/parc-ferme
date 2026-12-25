import type { Career } from '../../engine';

/** The country each team races under, by team id. */
export const TEAM_COUNTRIES: Readonly<Record<string, string>> = {
  alpine: 'France',
  'aston-martin': 'United Kingdom',
  audi: 'Germany',
  cadillac: 'United States',
  ferrari: 'Italy',
  haas: 'United States',
  mclaren: 'United Kingdom',
  mercedes: 'Germany',
  'racing-bulls': 'Italy',
  'red-bull': 'Austria',
  williams: 'United Kingdom',
};

export type DriverCountryLookup = (driverId: string) => string | undefined;

export function driverCountriesOf(career: Career): DriverCountryLookup {
  const countries = new Map(career.world.drivers.map((driver) => [driver.id, driver.nationality]));
  return (driverId) => countries.get(driverId);
}
