import balance from '../data/balance.json';
import circuits from '../data/circuits.json';
import drivers from '../data/drivers.json';
import entries from '../data/entries.json';
import nationalities from '../data/names.json';
import points from '../data/points.json';
import teams from '../data/teams.json';
import { worldSchema, type World } from './world';

export const SEED_YEAR = 2026;

const SEED_DRIVER_IDS: ReadonlySet<string> = new Set(drivers.map((driver) => driver.id));

/**
 * True for a driver from the seed data, who exists in real life, and false for one the game
 * generated. Going by the id works on any save: a generated driver never takes an id in use.
 */
export function isSeedDriver(driverId: string): boolean {
  return SEED_DRIVER_IDS.has(driverId);
}

/** The default world, starting in SEED_YEAR. Ratings are subjective estimates. Throws if the JSON data is invalid. */
export function loadSeedWorld(): World {
  return worldSchema.parse({
    teams,
    drivers,
    circuits,
    entries,
    balance,
    points,
    nationalities,
  });
}
