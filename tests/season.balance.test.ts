/**
 * The Milestone 1 balance target, asserted rather than only recorded in a snapshot, so updating
 * snapshots cannot skip it. It has a file of its own so that it runs beside the snapshots.
 */
import { describe, expect, it } from 'vitest';
import { BALANCE_TARGET, type Summary } from '../scripts/stats';
import { summariseInParallel } from './summariseInParallel';

/* 2000 seasons, in parts that run at the same time: as many as a CI runner has cores. */
const PARTS = 4;
const SEASONS_PER_PART = 500;
/* By far the most work of any test: it needs more room than the other long ones, above all on CI. */
const BALANCE_TARGET_TIMEOUT_MS = 120_000;

describe('season balance', () => {
  it('meets the balance target', { timeout: BALANCE_TARGET_TIMEOUT_MS }, async () => {
    const summaries = await summariseInParallel(PARTS, SEASONS_PER_PART);
    const champions = titleSharesOf(summaries.map(({ drivers }) => drivers));
    const constructorChampions = titleSharesOf(summaries.map(({ teams }) => teams));

    expect(champions.length).toBeGreaterThanOrEqual(BALANCE_TARGET.minChampions);
    expect(Math.max(...champions)).toBeLessThanOrEqual(BALANCE_TARGET.maxTitleShare);
    expect(constructorChampions.length).toBeGreaterThanOrEqual(
      BALANCE_TARGET.minConstructorChampions,
    );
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
