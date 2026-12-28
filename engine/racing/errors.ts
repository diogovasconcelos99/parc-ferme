/**
 * A driver's own errors, with no other car involved: a mistake that only costs time, or one that
 * retires the car. Both happen at an overtaking spot.
 */
import { wholeRoot } from '../shared';
import type { ErrorBalance } from './balance';
import type { IncidentOutcome } from './contact';

/** The chances of each kind of error over a stretch of running: a lap or a whole race. */
export interface ErrorChances {
  /** An error that costs time, the car carrying on. */
  readonly timeLoss: number;
  /** An error that retires the car. */
  readonly retirement: number;
}

/**
 * Each car's chances of erring on a lap, on tyres short of their cliff, from the balance's chances
 * over a whole race. The same for every driver.
 */
export function errorChancesPerLapOf(laps: number, errors: ErrorBalance): ErrorChances {
  const perLap = (chancePerRace: number) => 1 - wholeRoot(1 - chancePerRace, laps);
  return {
    timeLoss: perLap(errors.timeLossChancePerRace),
    retirement: perLap(errors.retirementChancePerRace),
  };
}

/**
 * The most a car's chance of erring on a lap can be, whatever its tyres. A roll at or above it is no
 * error, which settles nearly every lap without a look at the tyres.
 */
export function highestErrorChanceOf(chances: ErrorChances, errors: ErrorBalance): number {
  return (
    (chances.timeLoss + chances.retirement) *
    Math.max(1, errors.pastCliffTimeLossMultiplier, errors.pastCliffRetirementMultiplier)
  );
}

/** The rolls a car takes for its errors on a lap, each uniform in [0, 1). */
export interface ErrorRolls {
  /** Whether it errs, and how badly. */
  readonly outcome: number;
  /** Which of the circuit's spots it errs at. */
  readonly spot: number;
  readonly lostTime: number;
}

/**
 * What a car's error on a lap does to it, or null when it makes none. Tyres past their cliff
 * multiply each chance by its own factor.
 */
export function errorOutcomeOf(
  { outcome, lostTime }: Pick<ErrorRolls, 'outcome' | 'lostTime'>,
  chances: ErrorChances,
  isPastCliff: boolean,
  errors: ErrorBalance,
): IncidentOutcome | null {
  const retirement = chances.retirement * (isPastCliff ? errors.pastCliffRetirementMultiplier : 1);
  if (outcome < retirement) return { retired: true, lostTimeInSeconds: 0 };
  const timeLoss = chances.timeLoss * (isPastCliff ? errors.pastCliffTimeLossMultiplier : 1);
  if (outcome >= retirement + timeLoss) return null;
  const { minimumLostTimeInSeconds, maximumLostTimeInSeconds } = errors;
  return {
    retired: false,
    lostTimeInSeconds:
      minimumLostTimeInSeconds + lostTime * (maximumLostTimeInSeconds - minimumLostTimeInSeconds),
  };
}
