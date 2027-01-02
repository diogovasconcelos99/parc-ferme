/**
 * What race and pit call results should look like, as ranges the reports check the simulation
 * against. They guide tuning: nothing in the engine reads them, and no test fails on a miss. Dry
 * and wet races have their own, red flags a season are counted over both, and the pit call ones are
 * for dry races.
 */
import { decimal, NO_VALUE, percent } from '../ui/shared/format';
import type { CallMetrics } from './callMetrics';
import { CALL_POLICIES } from './callPolicies';
import { GAP_BANDS } from './pitstopBattles';
import type { RaceOutcomes, RaceOutcomesByWeather } from './raceOutcomes';
import { RETAKE_LAPS } from './retakes';
import type { Table } from './table';

/** A range with both ends included. A missing end is open. */
export interface TargetRange {
  readonly min?: number;
  readonly max?: number;
}

export interface TargetCheck {
  readonly label: string;
  /** Null when there was nothing to measure, which never meets a target. */
  readonly value: number | null;
  readonly range: TargetRange;
  /** How the value and the ends of the range are written. */
  readonly format: (value: number) => string;
}

export const TARGETS = {
  poleWinShare: { min: 0.4, max: 0.55 },
  frontRowWinShare: { min: 0.65, max: 0.75 },
  averagePlacesMoved: { min: 2.5, max: 3.3 },
  overtakesPerRace: { min: 25, max: 50 },
  redFlagRaceShare: { min: 0.08, max: 0.12 },
  retakeShare: { min: 0.85 },
  aiUndercutSuccessShare: { min: 0.4, max: 0.5 },
  closeUndercutSuccessShare: { min: 0.65, max: 0.75 },
  bestPolicyGainInPlaces: { min: 0.25, max: 0.5 },
  informedCallGainInPlaces: { min: 0.1, max: 0.33 },
  undercutTitlesPer100Seasons: { max: 50 },
} as const satisfies Record<string, TargetRange>;

/**
 * What wet races should look like: livelier than dry ones, without being a lottery. They have no
 * target for undercuts or for places taken back, as stops follow the weather and places change
 * hands because of tyres.
 */
export const WET_RACE_TARGETS = {
  poleWinShare: { min: 0.3, max: 0.45 },
  fastestCarWinShare: { min: 0.45 },
  averagePlacesMoved: { min: 3, max: 4 },
  overtakesPerRace: { min: 30, max: 60 },
  safetyCarRaceShare: { min: 0.4, max: 0.55 },
  redFlagRaceShare: { min: 0.12, max: 0.18 },
  errorRetirementsPerRace: { min: 0.4, max: 0.8 },
  wrongTyresShare: { max: 0.07 },
} as const satisfies Record<string, TargetRange>;

/** What a whole season should look like, its dry and wet races together. */
export const SEASON_TARGETS = {
  redFlagsPerSeason: { min: 2.5, max: 3.5 },
} as const satisfies Record<string, TargetRange>;

/** The undercut policy the close-gap target is read from: pitting two laps early. */
const CLOSE_UNDERCUT_LABEL = 'Undercut 2';

const share = (value: number) => percent(value, 1);
const twoDecimals = (value: number) => value.toFixed(2);

export function meetsTarget(value: number | null, { min, max }: TargetRange): boolean {
  if (value === null) return false;
  return (min === undefined || value >= min) && (max === undefined || value <= max);
}

/** The checks for dry races. */
export function raceTargetChecks(outcomes: RaceOutcomes): TargetCheck[] {
  const attempts = outcomes.undercuts.reduce((total, band) => total + band.attempts, 0);
  const successes = outcomes.undercuts.reduce(
    (total, band) => total + band.attempts * band.successShare,
    0,
  );
  return [
    {
      label: 'Won from pole',
      value: outcomes.poleWinShare,
      range: TARGETS.poleWinShare,
      format: share,
    },
    {
      label: 'Won from the front row',
      value: outcomes.frontRowWinShare,
      range: TARGETS.frontRowWinShare,
      format: share,
    },
    {
      label: 'Places moved per finisher',
      value: outcomes.averagePlacesMoved,
      range: TARGETS.averagePlacesMoved,
      format: twoDecimals,
    },
    {
      label: 'Overtakes a race, from lap 2',
      value: outcomes.overtakesPerRace,
      range: TARGETS.overtakesPerRace,
      format: decimal,
    },
    {
      label: 'Races with a red flag',
      value: outcomes.redFlagRaceShare,
      range: TARGETS.redFlagRaceShare,
      format: share,
    },
    {
      label: `Places retaken by the quicker car, within ${RETAKE_LAPS} laps`,
      value: outcomes.retakeShare,
      range: TARGETS.retakeShare,
      format: share,
    },
    {
      label: 'AI undercut success, all gaps',
      value: attempts === 0 ? null : successes / attempts,
      range: TARGETS.aiUndercutSuccessShare,
      format: share,
    },
  ];
}

/** The checks for wet races. */
export function wetRaceTargetChecks(outcomes: RaceOutcomes): TargetCheck[] {
  const { tooDryTyresShare, tooWetTyresShare } = outcomes.weather;
  return [
    {
      label: 'Won from pole',
      value: outcomes.poleWinShare,
      range: WET_RACE_TARGETS.poleWinShare,
      format: share,
    },
    {
      label: 'Won by the fastest car',
      value: outcomes.fastestCarWinShare,
      range: WET_RACE_TARGETS.fastestCarWinShare,
      format: share,
    },
    {
      label: 'Places moved per finisher',
      value: outcomes.averagePlacesMoved,
      range: WET_RACE_TARGETS.averagePlacesMoved,
      format: twoDecimals,
    },
    {
      label: 'Overtakes a race, from lap 2',
      value: outcomes.overtakesPerRace,
      range: WET_RACE_TARGETS.overtakesPerRace,
      format: decimal,
    },
    {
      label: 'Races with a safety car',
      value: outcomes.safetyCarRaceShare,
      range: WET_RACE_TARGETS.safetyCarRaceShare,
      format: share,
    },
    {
      label: 'Races with a red flag',
      value: outcomes.redFlagRaceShare,
      range: WET_RACE_TARGETS.redFlagRaceShare,
      format: share,
    },
    {
      label: 'Cars retired by driver errors a race',
      value: outcomes.errorRetirementsPerRace,
      range: WET_RACE_TARGETS.errorRetirementsPerRace,
      format: twoDecimals,
    },
    {
      label: 'Car laps on tyres too dry or too wet for the track',
      value: tooDryTyresShare + tooWetTyresShare,
      range: WET_RACE_TARGETS.wrongTyresShare,
      format: share,
    },
  ];
}

/** The checks for whole seasons. */
export function seasonTargetChecks({ dry, wet }: RaceOutcomesByWeather): TargetCheck[] {
  const redFlagsPerSeason = [dry, wet]
    .filter((outcomes) => outcomes !== null)
    .map(({ redFlagsPerRace, weather }) => redFlagsPerRace * weather.racesPerSeason);
  return [
    {
      label: 'Red flags a season',
      value:
        redFlagsPerSeason.length === 0
          ? null
          : redFlagsPerSeason.reduce((total, redFlags) => total + redFlags, 0),
      range: SEASON_TARGETS.redFlagsPerSeason,
      format: twoDecimals,
    },
  ];
}

export function callTargetChecks(metrics: CallMetrics, seasons: number): TargetCheck[] {
  const closeBand = GAP_BANDS[0]?.label;
  const closeUndercut = metrics.attempts.find(
    (attempt) => attempt.label === CLOSE_UNDERCUT_LABEL && attempt.gapBand === closeBand,
  );
  const undercutLabels = new Set(
    CALL_POLICIES.filter((policy) => policy.kind === 'undercut').map((policy) => policy.label),
  );
  const undercutTitles = metrics.bySeason
    .filter(({ label }) => undercutLabels.has(label))
    .map(({ effect }) => (effect.titlesWon * 100) / seasons);
  const policyGains = metrics.byPolicy.map(({ gains }) => gains.gainInPlaces);
  return [
    {
      label: `${CLOSE_UNDERCUT_LABEL} success, ${closeBand} behind`,
      value: closeUndercut?.successShare ?? null,
      range: TARGETS.closeUndercutSuccessShare,
      format: share,
    },
    {
      label: 'Best policy, places gained when it calls',
      value: policyGains.length === 0 ? null : Math.max(...policyGains),
      range: TARGETS.bestPolicyGainInPlaces,
      format: twoDecimals,
    },
    {
      label: 'Informed call, places gained',
      value: metrics.all.informedGainInPlaces,
      range: TARGETS.informedCallGainInPlaces,
      format: twoDecimals,
    },
    {
      label: 'Titles won by one undercut policy, per 100 seasons',
      value: undercutTitles.length === 0 ? null : Math.max(...undercutTitles),
      range: TARGETS.undercutTitlesPer100Seasons,
      format: decimal,
    },
  ];
}

function rangeLabel({ min, max }: TargetRange, format: (value: number) => string): string {
  if (min === undefined) return max === undefined ? NO_VALUE : `at most ${format(max)}`;
  return max === undefined ? `at least ${format(min)}` : `${format(min)} to ${format(max)}`;
}

export function targetsTable(checks: readonly TargetCheck[]): Table {
  return {
    columns: [
      { header: 'Measure' },
      { header: 'Sim', align: 'right' },
      { header: 'Target', align: 'right' },
      { header: 'Met' },
    ],
    rows: checks.map(({ label, value, range, format }) => ({
      cells: [
        label,
        value === null ? NO_VALUE : format(value),
        rangeLabel(range, format),
        meetsTarget(value, range) ? 'yes' : 'no',
      ],
    })),
  };
}
