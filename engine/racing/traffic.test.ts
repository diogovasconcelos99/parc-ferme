import { describe, expect, it } from 'vitest';
import type { BattleBalance, OvertakingBalance } from './balance';
import {
  gapShareOf,
  outOfReachGapInSeconds,
  passChanceOf,
  settleTraffic,
  spotAdvantageInSeconds,
  type TrafficRun,
} from './traffic';

const overtaking: OvertakingBalance = {
  halfPassChanceGapInSeconds: 1,
  evenPassChanceDeltaInSeconds: 0.5,
  followingGapInSeconds: 0.4,
};

describe('gapShareOf', () => {
  it('keeps the whole pass chance up to the following gap, and half at the halving gap', () => {
    expect(gapShareOf(0.1, overtaking)).toBe(1);
    expect(gapShareOf(0.4, overtaking)).toBe(1);
    expect(gapShareOf(1, overtaking)).toBeCloseTo(0.5);
  });

  it('falls ever faster with the gap, and counts a negligible share as none', () => {
    expect(gapShareOf(1.6, overtaking)).toBeCloseTo(0.0625);
    expect(gapShareOf(2.4, overtaking)).toBeGreaterThan(0);
    expect(gapShareOf(2.4, overtaking)).toBeLessThan(0.001);
    expect(gapShareOf(3, overtaking)).toBe(0);
  });

  it('is all or nothing about the threshold in a save that has one', () => {
    const older = {
      ...overtaking,
      halfPassChanceGapInSeconds: undefined,
      gapThresholdInSeconds: 1,
    };

    expect(gapShareOf(1, older)).toBe(1);
    expect(gapShareOf(1.01, older)).toBeNull();
  });

  it('scales the chance the pace gives', () => {
    /* The even chance's advantage, at the gap that halves it. */
    expect(passChanceOf(1, 0.5, overtaking)).toBeCloseTo(0.25);
  });
});

const quiet: BattleBalance = {
  towInSeconds: 0,
  dirtyAirInSecondsPerLap: 0,
  fightLossInSeconds: 0,
  deniedMovesPerPass: 0,
};

describe('spotAdvantageInSeconds', () => {
  const battles = {
    ...quiet,
    towInSeconds: 0.3,
    fightBack: { advantageInSeconds: 0.5, laps: 3 },
  };
  const advantageAt = (
    paceAdvantageInSeconds: number,
    { strength = 3, isFightingBack = false } = {},
  ) =>
    spotAdvantageInSeconds({
      paceAdvantageInSeconds,
      spot: { at: 0.5, strength },
      battles,
      isFightingBack,
    });

  it('gives a car no quicker the whole tow, and a quicker one at least the tow', () => {
    expect(advantageAt(-0.1)).toBeCloseTo(0.2);
    expect(advantageAt(0)).toBeCloseTo(0.3);
    expect(advantageAt(0.1)).toBeCloseTo(0.3);
    expect(advantageAt(0.8)).toBeCloseTo(0.8);
  });

  it('gives a weaker spot its share of the tow', () => {
    expect(advantageAt(0, { strength: 1 })).toBeCloseTo(0.1);
  });

  it('adds the fight-back for a quicker car only', () => {
    expect(advantageAt(0.1, { isFightingBack: true })).toBeCloseTo(0.8);
    expect(advantageAt(-0.1, { isFightingBack: true })).toBeCloseTo(0.2);
  });
});

describe('outOfReachGapInSeconds', () => {
  it('is a gap with no share left, a little past where a share first counts as none', () => {
    const reach = outOfReachGapInSeconds(overtaking);

    expect(gapShareOf(reach, overtaking)).toBe(0);
    expect(gapShareOf(reach - 0.2, overtaking)).toBeGreaterThan(0);
  });

  it('is the threshold in a save that has one', () => {
    const older = {
      ...overtaking,
      halfPassChanceGapInSeconds: undefined,
      gapThresholdInSeconds: 1,
    };

    expect(outOfReachGapInSeconds(older)).toBe(1);
  });
});

/* A car that would end the stretch at `cleanAirFinishInSeconds` with nobody in its way. */
function runOf(driverId: string, cleanAirFinishInSeconds: number): TrafficRun {
  return {
    car: { entry: { driverId, teamId: 'team' }, gridSlot: 0 },
    startInSeconds: 0,
    cleanAirFinishInSeconds,
    finishInSeconds: cleanAirFinishInSeconds,
    lapWithoutNoiseInSeconds: 90,
  };
}

describe('settleTraffic', () => {
  const orderOf = (runs: readonly TrafficRun[]) => runs.map((run) => run.car.entry.driverId);

  it('holds a car that does not pass the following gap behind, leaving the list given as it was', () => {
    const runs = [runOf('ann', 10), runOf('bob', 9)];
    const settled = settleTraffic(runs, 0.5, () => false);

    expect(orderOf(settled)).toEqual(['ann', 'bob']);
    expect(settled[1]?.finishInSeconds).toBe(10.5);
    expect(orderOf(runs)).toEqual(['ann', 'bob']);
  });

  it('lets a car pass one car only, though a slow car can be passed by several', () => {
    const settled = settleTraffic(
      [runOf('ann', 12), runOf('bob', 11), runOf('cat', 10)],
      0.5,
      () => true,
    );

    /* bob passes ann, and cat, now behind ann, passes it too: neither passes the other. */
    expect(orderOf(settled)).toEqual(['bob', 'cat', 'ann']);
    expect(settled.map((run) => run.finishInSeconds)).toEqual([11, 11.5, 12]);
  });
});
