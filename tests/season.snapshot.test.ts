/**
 * Regression net for the simulation: any change to ratings, tuning or race logic shows up as a
 * readable diff. The title spread over many seasons is in season.balance.test.ts, which has them
 * simulated already. If the change is intended, update with `npx vitest run -u` and commit the result.
 */
import { describe, expect, it } from 'vitest';
import {
  constructorStandings,
  createRng,
  driverStandings,
  loadSeedWorld,
  simulateSeason,
  type Standing,
} from '../engine';

const world = loadSeedWorld();

const table = (rows: Standing[]) =>
  rows.map((row) => `${row.position}. ${row.id} ${row.points} pts, ${row.finishes[0] ?? 0} wins`);

describe('season snapshots', () => {
  const { season } = simulateSeason(world, 2026, createRng(2026));

  it('keeps every race of a seeded season', () => {
    const races = season.results.map((result) => {
      const podium = result.classified.slice(0, 3).map((car) => car.driverId);
      const out = result.retired.map((car) => car.driverId);
      const pole = result.grid[0]?.driverId ?? '-';
      return `${result.circuitId}: pole ${pole} | ${podium.join(', ')} | out: ${out.join(', ') || '-'}`;
    });

    expect(races).toMatchSnapshot();
  });

  it('keeps the final standings of that season', () => {
    expect({
      drivers: table(driverStandings(season, world.points)),
      constructors: table(constructorStandings(season, world.points)),
    }).toMatchSnapshot();
  });
});
