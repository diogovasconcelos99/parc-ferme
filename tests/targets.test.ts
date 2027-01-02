import { describe, expect, it } from 'vitest';
import type { CallMetrics } from '../scripts/callMetrics';
import type { RaceOutcomes } from '../scripts/raceOutcomes';
import {
  callTargetChecks,
  meetsTarget,
  raceTargetChecks,
  seasonTargetChecks,
  targetsTable,
  TARGETS,
  WET_RACE_TARGETS,
  wetRaceTargetChecks,
} from '../scripts/targets';

const outcomes = (overrides: Partial<RaceOutcomes> = {}) =>
  ({
    poleWinShare: 0.5,
    frontRowWinShare: 0.75,
    averagePlacesMoved: 2.8,
    overtakesPerRace: 30,
    retakeShare: 0.9,
    undercuts: [
      { gapBand: '0-1s', attempts: 30, successShare: 0.6 },
      { gapBand: '1-3s', attempts: 10, successShare: 0.2 },
    ],
    ...overrides,
  }) as RaceOutcomes;

const callMetricsWith = (titlesByLabel: Record<string, number>) =>
  ({
    all: { informedGainInPlaces: 0.3 },
    byPolicy: [{ gains: { gainInPlaces: -0.4 } }, { gains: { gainInPlaces: 0.5 } }],
    attempts: [
      { label: 'Undercut 2', gapBand: '1-3s', successShare: 0.4 },
      { label: 'Undercut 2', gapBand: '0-1s', successShare: 0.72 },
    ],
    bySeason: Object.entries(titlesByLabel).map(([label, titlesWon]) => ({
      label,
      effect: { titlesWon },
    })),
  }) as unknown as CallMetrics;

describe('targets', () => {
  it('includes both ends of a range, and leaves a missing end open', () => {
    expect(meetsTarget(1, { min: 1, max: 2 })).toBe(true);
    expect(meetsTarget(2, { min: 1, max: 2 })).toBe(true);
    expect(meetsTarget(2.01, { min: 1, max: 2 })).toBe(false);
    expect(meetsTarget(-5, { max: 2 })).toBe(true);
  });

  it('never counts a missing value as met', () => {
    expect(meetsTarget(null, {})).toBe(false);
  });

  it('checks the share of places the quicker car takes back', () => {
    const retaken = (retakeShare: number | null) =>
      raceTargetChecks(outcomes({ retakeShare })).find(({ label }) => label.includes('retaken'));

    expect(meetsTarget(retaken(0.9)?.value ?? null, TARGETS.retakeShare)).toBe(true);
    expect(meetsTarget(retaken(0.5)?.value ?? null, TARGETS.retakeShare)).toBe(false);
    expect(retaken(null)?.value).toBeNull();
  });

  it("weighs the AI's undercut success by the attempts in each gap band", () => {
    const undercut = raceTargetChecks(outcomes()).at(-1);

    expect(undercut?.value).toBeCloseTo(0.5);
  });

  it('has no undercut success without an attempt', () => {
    const undercut = raceTargetChecks(outcomes({ undercuts: [] })).at(-1);

    expect(undercut?.value).toBeNull();
  });

  it('checks wet races against their own ranges, adding up the laps on either wrong tyre', () => {
    const wet = outcomes({
      fastestCarWinShare: 0.5,
      safetyCarRaceShare: 0.5,
      redFlagRaceShare: 0.1,
      errorRetirementsPerRace: 0.6,
      weather: { tooDryTyresShare: 0.02, tooWetTyresShare: 0.03 } as RaceOutcomes['weather'],
    });
    const checks = wetRaceTargetChecks(wet);

    expect(checks.map(({ range }) => range)).toEqual(Object.values(WET_RACE_TARGETS));
    expect(checks.map(({ value }) => value)).toEqual([
      0.5,
      0.5,
      2.8,
      30,
      0.5,
      0.1,
      0.6,
      expect.closeTo(0.05),
    ]);
    /*
     * Half the wins from pole, 2.8 places moved and red flags in a tenth of the races are on target
     * in the dry, but not in the wet.
     */
    expect(checks.map(({ value, range }) => meetsTarget(value, range))).toEqual([
      false,
      true,
      false,
      true,
      true,
      false,
      true,
      true,
    ]);
  });

  it('adds up the red flags a season of dry and wet races', () => {
    const racesWith = (redFlagsPerRace: number, racesPerSeason: number) =>
      outcomes({ redFlagsPerRace, weather: { racesPerSeason } as RaceOutcomes['weather'] });
    const valueOf = (byWeather: Parameters<typeof seasonTargetChecks>[0]) =>
      seasonTargetChecks(byWeather)[0]?.value;
    const dry = racesWith(0.1, 18);
    const wet = racesWith(0.2, 5);

    expect(valueOf({ dry, wet })).toBeCloseTo(2.8);
    expect(valueOf({ dry, wet: null })).toBeCloseTo(1.8);
    expect(valueOf({ dry: null, wet: null })).toBeNull();
  });

  it('reads the close undercut, the best policy and the informed call', () => {
    const [closeUndercut, bestPolicy, informed] = callTargetChecks(callMetricsWith({}), 100);

    expect(closeUndercut?.value).toBe(0.72);
    expect(bestPolicy?.value).toBe(0.5);
    expect(informed?.value).toBe(0.3);
  });

  it('takes the titles of the best undercut policy alone, scaled to 100 seasons', () => {
    const titles = callTargetChecks(
      callMetricsWith({ 'Undercut 1': 4, 'Undercut 3': 9, Cover: 15 }),
      20,
    ).at(-1);

    expect(titles?.value).toBe(45);
  });

  it('writes each check as a row saying whether it is met', () => {
    const table = targetsTable([
      { label: 'Pole', value: 0.7, range: { min: 0.45, max: 0.6 }, format: String },
      { label: 'Titles', value: 10, range: { max: 30 }, format: String },
      { label: 'Nothing', value: null, range: { min: 1 }, format: String },
    ]);

    expect(table.rows.map((row) => row.cells)).toEqual([
      ['Pole', '0.7', '0.45 to 0.6', 'no'],
      ['Titles', '10', 'at most 30', 'yes'],
      ['Nothing', expect.any(String), 'at least 1', 'no'],
    ]);
  });
});
