import { describe, expect, it } from 'vitest';
import type { RaceResult } from '../engine/racing';
import { driverSeasonEffect, seasonEffect } from '../scripts/seasonCallEffect';
import { seasonShape } from '../scripts/seasonMetrics';
import { median } from '../scripts/stats';

const points = { race: [10, 6, 4] };
const entry = (driverId: string) => ({ driverId, teamId: `team-${driverId}` });
const entries = ['a', 'b', 'c'].map((driverId) => ({ ...entry(driverId), contractUntil: 2030 }));

/* A result with the drivers finishing in this order. */
const result = (...finishers: string[]): RaceResult => ({
  circuitId: 'test-ring',
  grid: finishers.map(entry),
  classified: finishers.map(entry),
  retired: [],
  qualifyingFailures: [],
});

describe('median', () => {
  it('takes the middle value, or the mean of the two middle ones', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});

describe('seasonShape', () => {
  it('counts winners and margins, and finds the round that decides the title', () => {
    const results = [result('a', 'b', 'c'), result('a', 'c', 'b'), result('b', 'a', 'c')];
    const calendar = ['one', 'two', 'three'];

    /* After round 2 the lead of 10 can still be tied by the last race's 10 points. */
    expect(seasonShape({ entries, results, calendar }, points)).toEqual({
      raceWinners: 2,
      podiumFinishers: 3,
      driverTitleMargin: 6,
      teamTitleMargin: 6,
      decidingRound: 3,
    });
  });
});

describe('driverSeasonEffect', () => {
  it('counts the championship again with the changed races', () => {
    const season = { entries, results: [result('a', 'b', 'c'), result('a', 'b', 'c')] };
    const called = new Map([[1, result('b', 'c', 'a')]]);

    expect(driverSeasonEffect(season, 'b', called, points)).toEqual({
      planPosition: 2,
      calledPosition: 1,
      gainInPoints: 4,
    });
  });
});

describe('seasonEffect', () => {
  it('adds up places and titles won and lost', () => {
    const effect = seasonEffect([
      { planPosition: 3, calledPosition: 1, gainInPoints: 20 },
      { planPosition: 1, calledPosition: 2, gainInPoints: -10 },
    ]);

    expect(effect).toMatchObject({
      driverSeasons: 2,
      gainInPoints: 5,
      gainInPlaces: 0.5,
      movedUpShare: 0.5,
      movedDownShare: 0.5,
      titlesWon: 1,
      titlesLost: 1,
      lowestTitleWinnerPosition: 3,
    });
  });
});
