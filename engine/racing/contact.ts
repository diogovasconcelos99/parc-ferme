/**
 * Contact between two cars in a move at an overtaking spot: how likely it is, and what it does to
 * them. A contact takes the place of the pass or the denial.
 */
import { square } from '../shared';
import type { CrashBalance } from './balance';

/**
 * The chance that a move ends in contact, from how much quicker a lap the attacking car is on pace
 * and tyres alone (negative when slower). Highest for two equal cars, it falls along a curve to
 * nothing at `noContactPaceGapInSeconds`, whichever of the two is the quicker.
 */
export function contactChanceOf(paceAdvantageInSeconds: number, crashes: CrashBalance): number {
  const { contactChanceAtEqualPace, noContactPaceGapInSeconds } = crashes;
  const gapInSeconds = Math.abs(paceAdvantageInSeconds);
  if (gapInSeconds >= noContactPaceGapInSeconds) return 0;
  return contactChanceAtEqualPace * square(1 - gapInSeconds / noContactPaceGapInSeconds);
}

/** What contact or a driver error does to a car: it retires, loses time, or carries on unharmed. */
export interface IncidentOutcome {
  readonly retired: boolean;
  readonly lostTimeInSeconds: number;
}

/** The rolls a contact takes, each uniform in [0, 1). */
export interface ContactRolls {
  readonly outcome: number;
  readonly retiringCar: number;
  readonly attackerLostTime: number;
  readonly defenderLostTime: number;
}

/**
 * What a contact does: both cars retire, or one of them does, either as likely, and the other
 * carries on unharmed, or both lose time.
 */
export function contactOutcomeOf(
  rolls: ContactRolls,
  crashes: CrashBalance,
): { readonly attacker: IncidentOutcome; readonly defender: IncidentOutcome } {
  const { bothRetireShare, oneRetiresShare, minimumLostTimeInSeconds, maximumLostTimeInSeconds } =
    crashes;
  const retired: IncidentOutcome = { retired: true, lostTimeInSeconds: 0 };
  const unharmed: IncidentOutcome = { retired: false, lostTimeInSeconds: 0 };
  if (rolls.outcome < bothRetireShare) return { attacker: retired, defender: retired };
  if (rolls.outcome < bothRetireShare + oneRetiresShare) {
    return rolls.retiringCar < 0.5
      ? { attacker: retired, defender: unharmed }
      : { attacker: unharmed, defender: retired };
  }
  const delayedBy = (roll: number): IncidentOutcome => ({
    retired: false,
    lostTimeInSeconds:
      minimumLostTimeInSeconds + roll * (maximumLostTimeInSeconds - minimumLostTimeInSeconds),
  });
  return {
    attacker: delayedBy(rolls.attackerLostTime),
    defender: delayedBy(rolls.defenderLostTime),
  };
}
