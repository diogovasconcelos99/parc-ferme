/**
 * The Milestone 1 balance target, asserted rather than only recorded in a snapshot, so updating
 * snapshots cannot skip it. The title spread is a snapshot of some of the same seasons, so that none
 * is simulated twice.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { BALANCE_TARGET, type Summary } from '../scripts/stats';
import { summariseInParallel } from './utils/summariseInParallel';

/* 2000 seasons, in parts that run at the same time: as many as a CI runner has cores. */
const PARTS = 4;
const SEASONS_PER_PART = 500;
/* By far the most work of any test file: it needs more room than the other long ones, above all on CI. */
const SIMULATION_TIMEOUT_MS = 120_000;

describe('season balance', () => {
  let summaries: Summary[];
  beforeAll(async () => {
    summaries = await summariseInParallel(PARTS, SEASONS_PER_PART);
  }, SIMULATION_TIMEOUT_MS);

  it('meets the balance target', () => {
    const champions = titleSharesOf(summaries.map(({ drivers }) => drivers));
    const constructorChampions = titleSharesOf(summaries.map(({ teams }) => teams));

    expect(champions.length).toBeGreaterThanOrEqual(BALANCE_TARGET.minChampions);
    expect(Math.max(...champions)).toBeLessThanOrEqual(BALANCE_TARGET.maxTitleShare);
    expect(constructorChampions.length).toBeGreaterThanOrEqual(
      BALANCE_TARGET.minConstructorChampions,
    );
  });

  it('keeps the title spread over the first 500 seasons', () => {
    const spread = summaries[0]?.drivers
      .filter((driver) => driver.titleShare > 0)
      .map((driver) => `${driver.id} ${(driver.titleShare * 100).toFixed(1)}%`);

    expect(spread).toMatchSnapshot();
  });
});

/* The share of all the seasons' titles each champion won. The parts are equally long. */
function titleSharesOf(parts: readonly (Summary['drivers'] | Summary['teams'])[]): number[] {
  const shares = new Map<string, number>();
  for (const { id, titleShare } of parts.flat()) {
    if (titleShare > 0) shares.set(id, (shares.get(id) ?? 0) + titleShare / parts.length);
  }
  return [...shares.values()];
}
