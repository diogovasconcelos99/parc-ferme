/**
 * Penalties: time a driver must give up for causing contact. A car serves all it has at its next
 * stop, which takes that much longer, whether the safety car is out or not. What it has not served
 * by the flag is added to its race time there, for the result alone. Until then a penalty changes
 * nothing on track: it is never part of a car's race time.
 */
import type { PenaltyBalance } from '../balance';
import type { Incident, Penalty } from '../schema';

/** What a contact may get one of its drivers a penalty for. */
export interface ContactToJudge {
  /** The attacking car, then the one it was trying to pass. */
  readonly cars: Incident['cars'];
  readonly lap: number;
}

/**
 * The penalty for a contact, from a roll uniform in [0, 1): for the attacking driver, for the other
 * one, or for neither when it is a racing incident. It is bigger when the other car is out of the
 * race. Null for a racing incident, and when the car at fault is out itself.
 */
export function penaltyForContact(
  { cars: [attacker, defender], lap }: ContactToJudge,
  roll: number,
  balance: PenaltyBalance,
): Penalty | null {
  const { attackerAtFaultShare, defenderAtFaultShare } = balance;
  if (!attacker || !defender || roll >= attackerAtFaultShare + defenderAtFaultShare) return null;
  const isAttackerAtFault = roll < attackerAtFaultShare;
  const atFault = isAttackerAtFault ? attacker : defender;
  const other = isAttackerAtFault ? defender : attacker;
  if (atFault.retired) return null;
  return {
    driverId: atFault.driverId,
    givenOnLap: lap,
    sizeInSeconds: other.retired
      ? balance.retiringContactPenaltyInSeconds
      : balance.contactPenaltyInSeconds,
    servedOnLap: null,
  };
}

/** The time a driver still has to serve, all of their penalties together, in seconds. */
export function pendingPenaltyInSeconds(penalties: readonly Penalty[], driverId: string): number {
  let pendingInSeconds = 0;
  for (const penalty of penalties) {
    if (penalty.driverId === driverId && penalty.servedOnLap === null) {
      pendingInSeconds += penalty.sizeInSeconds;
    }
  }
  return pendingInSeconds;
}

/** The race's penalties after a driver's stop on `lap`, which serves all that they had pending. */
export function penaltiesAfterStop(
  penalties: readonly Penalty[],
  driverId: string,
  lap: number,
): readonly Penalty[] {
  if (pendingPenaltyInSeconds(penalties, driverId) === 0) return penalties;
  return penalties.map((penalty) =>
    penalty.driverId === driverId && penalty.servedOnLap === null
      ? { ...penalty, servedOnLap: lap }
      : penalty,
  );
}
