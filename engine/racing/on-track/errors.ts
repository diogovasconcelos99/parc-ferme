/**
 * A driver's own errors, with no other car involved: a wide moment, which costs a little time, a
 * spin, which costs more, or a mistake that retires the car. All happen at an overtaking spot.
 */
import { wholeRoot } from '../../shared';
import type { ErrorBalance } from '../balance';
import type { IncidentOutcome } from './contact';
import { lostTimeInSecondsOf } from './lostTime';
import type { Incident } from '../schema';

/** The chances of each kind of error over a stretch of running: a lap or a whole race. */
export interface ErrorChances {
  /** Running wide, the car carrying on with little time lost. */
  readonly wideMoment: number;
  /** A spin, the car carrying on with more time lost. */
  readonly spin: number;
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
    wideMoment: perLap(errors.wideMomentChancePerRace),
    spin: perLap(errors.spinChancePerRace),
    retirement: perLap(errors.retirementChancePerRace),
  };
}

/** What makes a driver likelier to err on a lap. */
export interface ErrorConditions {
  readonly isPastCliff: boolean;
  /** Whether the track is wet enough for intermediates. */
  readonly isWet: boolean;
  /** Whether a wetter tyre than the one on the car is the quicker one. */
  readonly isOnWrongTyre: boolean;
}

/**
 * The most a car's chance of erring on a lap can be, whatever its tyres. A roll at or above it is no
 * error, which settles nearly every lap without a look at the tyres.
 */
export function highestErrorChanceOf(
  chances: ErrorChances,
  isWet: boolean,
  errors: ErrorBalance,
): number {
  const pastCliff = Math.max(
    1,
    errors.pastCliffTimeLossMultiplier,
    errors.pastCliffRetirementMultiplier,
  );
  const inTheWet = isWet
    ? Math.max(1, errors.wetTimeLossMultiplier, errors.wetRetirementMultiplier) *
      Math.max(1, errors.wrongTyreMultiplier)
    : 1;
  return (chances.retirement + chances.spin + chances.wideMoment) * pastCliff * inTheWet;
}

/** The rolls a car takes for its errors on a lap, each uniform in [0, 1). */
export interface ErrorRolls {
  /** Whether it errs, and how badly. */
  readonly outcome: number;
  /** Which of the circuit's spots it errs at. */
  readonly spot: number;
  readonly lostTime: number;
}

/** What a driver's error does to the car. A spin and an error that retires it are both an `error`. */
export interface DriverError extends IncidentOutcome {
  readonly kind: Exclude<Incident['kind'], 'contact'>;
}

/**
 * A car's error on a lap, or null when it makes none. Tyres past their cliff and a wet track each
 * multiply the chance of each kind by its own factor, and the wrong tyre for a wet track multiplies
 * them all again.
 */
export function errorOutcomeOf(
  { outcome, lostTime }: Pick<ErrorRolls, 'outcome' | 'lostTime'>,
  chances: ErrorChances,
  { isPastCliff, isWet, isOnWrongTyre }: ErrorConditions,
  errors: ErrorBalance,
): DriverError | null {
  const wrongTyreMultiplier = isOnWrongTyre ? errors.wrongTyreMultiplier : 1;
  const retirement =
    chances.retirement *
    (isPastCliff ? errors.pastCliffRetirementMultiplier : 1) *
    (isWet ? errors.wetRetirementMultiplier : 1) *
    wrongTyreMultiplier;
  if (outcome < retirement) return { kind: 'error', retired: true, lostTimeInSeconds: 0 };
  const timeLossMultiplier =
    (isPastCliff ? errors.pastCliffTimeLossMultiplier : 1) *
    (isWet ? errors.wetTimeLossMultiplier : 1) *
    wrongTyreMultiplier;
  const costingTime = (
    kind: DriverError['kind'],
    lostTimeRange: ErrorBalance['spinLostTime'],
  ): DriverError => ({
    kind,
    retired: false,
    lostTimeInSeconds: lostTimeInSecondsOf(lostTime, lostTimeRange),
  });
  const retirementOrSpin = retirement + chances.spin * timeLossMultiplier;
  if (outcome < retirementOrSpin) return costingTime('error', errors.spinLostTime);
  const anyError = retirementOrSpin + chances.wideMoment * timeLossMultiplier;
  if (outcome < anyError) return costingTime('wide-moment', errors.wideMomentLostTime);
  return null;
}
