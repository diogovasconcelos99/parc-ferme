/**
 * The Milestone 1 balance target, asserted rather than only recorded in a snapshot, so updating
 * snapshots cannot skip it. It has a file of its own so that it runs beside the snapshots.
 */
import { describe, expect, it } from 'vitest';
import { loadSeedWorld } from '../engine';
import { BALANCE_TARGET, summarise } from '../scripts/stats';

const world = loadSeedWorld();
const SEASONS = 2000;
/* By far the longest test: it needs more room than the other long ones, above all on a CI runner. */
const BALANCE_TARGET_TIMEOUT_MS = 120_000;

describe('season balance', () => {
  it('meets the balance target', { timeout: BALANCE_TARGET_TIMEOUT_MS }, () => {
    const summary = summarise(world, SEASONS, 0);
    const champions = summary.drivers.filter((driver) => driver.titleShare > 0);
    const constructorChampions = summary.teams.filter((team) => team.titleShare > 0);

    expect(champions.length).toBeGreaterThanOrEqual(BALANCE_TARGET.minChampions);
    expect(champions[0]?.titleShare).toBeLessThanOrEqual(BALANCE_TARGET.maxTitleShare);
    expect(constructorChampions.length).toBeGreaterThanOrEqual(
      BALANCE_TARGET.minConstructorChampions,
    );
  });
});
