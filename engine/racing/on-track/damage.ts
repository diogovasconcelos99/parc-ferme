/**
 * Damage: what contact can leave a car that carries on with, how much slower it makes the car, and
 * what a stop puts right.
 *
 * There are three kinds. Floor damage is permanent: it stays to the flag. A damaged front wing stays
 * until a stop changes it, which the team does only when the laps left win back the time it takes. A
 * blown tyre is gone with the next set of tyres. A race suspension puts both right. Damage costs nothing behind the safety car, where
 * every car keeps to its pace.
 */
import type { DamageBalance } from '../balance';
import type { CarDamage } from '../schema';

/** The rolls a car takes for its damage from a contact, each uniform in [0, 1). */
export interface DamageRolls {
  /** Whether it is damaged, and which kind it is. */
  readonly kind: number;
  /** How bad it is, for a kind that varies. */
  readonly size: number;
}

const NO_LOSS: CarDamage = {
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 0,
  blownTyreInSecondsPerLap: 0,
};

/** The damage a contact does to a car that carries on, or null when it does none. */
export function damageFromContact(
  { kind, size }: DamageRolls,
  referenceLapInSeconds: number,
  balance: DamageBalance,
): CarDamage | null {
  const { permanentChance, frontWingChance, blownTyreChance } = balance;
  const between = (least: number, most: number) => least + size * (most - least);
  if (kind < permanentChance) {
    return {
      ...NO_LOSS,
      permanentInSecondsPerLap: between(
        balance.minimumPermanentLossInSecondsPerLap,
        balance.maximumPermanentLossInSecondsPerLap,
      ),
    };
  }
  if (kind < permanentChance + frontWingChance) {
    return {
      ...NO_LOSS,
      frontWingInSecondsPerLap: between(
        balance.minimumFrontWingLossInSecondsPerLap,
        balance.maximumFrontWingLossInSecondsPerLap,
      ),
    };
  }
  if (kind < permanentChance + frontWingChance + blownTyreChance) {
    return {
      ...NO_LOSS,
      blownTyreInSecondsPerLap: referenceLapInSeconds * (balance.blownTyreLapMultiplier - 1),
    };
  }
  return null;
}

/** A car's damage with more on top: different kinds add up, and of the same kind the worse counts. */
export function withDamage(damage: CarDamage | null, added: CarDamage): CarDamage {
  if (damage === null) return added;
  return {
    permanentInSecondsPerLap: Math.max(
      damage.permanentInSecondsPerLap,
      added.permanentInSecondsPerLap,
    ),
    frontWingInSecondsPerLap: Math.max(
      damage.frontWingInSecondsPerLap,
      added.frontWingInSecondsPerLap,
    ),
    blownTyreInSecondsPerLap: Math.max(
      damage.blownTyreInSecondsPerLap,
      added.blownTyreInSecondsPerLap,
    ),
  };
}

/** How much slower a lap a car's damage makes it, in seconds. */
export function damageLossInSecondsPerLap(damage: CarDamage | null): number {
  if (damage === null) return 0;
  return (
    damage.permanentInSecondsPerLap +
    damage.frontWingInSecondsPerLap +
    damage.blownTyreInSecondsPerLap
  );
}

/**
 * How much longer a stop takes for a new front wing, in seconds: 0 when the car needs none, or when
 * the `lapsAfterStop` would not win the time back.
 */
export function wingChangeInSeconds(
  damage: CarDamage | null,
  lapsAfterStop: number,
  { frontWingChangeInSeconds }: DamageBalance,
): number {
  if (damage === null) return 0;
  const isWorthIt = damage.frontWingInSecondsPerLap * lapsAfterStop > frontWingChangeInSeconds;
  return isWorthIt ? frontWingChangeInSeconds : 0;
}

/** What a stop leaves of a car's damage: null when it puts all of it right. */
export function damageAfterStop(
  damage: CarDamage | null,
  lapsAfterStop: number,
  balance: DamageBalance,
): CarDamage | null {
  if (damage === null) return null;
  const isWingChanged = wingChangeInSeconds(damage, lapsAfterStop, balance) > 0;
  const left: CarDamage = {
    permanentInSecondsPerLap: damage.permanentInSecondsPerLap,
    frontWingInSecondsPerLap: isWingChanged ? 0 : damage.frontWingInSecondsPerLap,
    blownTyreInSecondsPerLap: 0,
  };
  return damageLossInSecondsPerLap(left) > 0 ? left : null;
}

/** What a race suspension leaves of a car's damage: every wing and tyre is put right, the floor is not. */
export function damageAfterSuspension(damage: CarDamage | null): CarDamage | null {
  if (damage === null || damage.permanentInSecondsPerLap === 0) return null;
  return { ...NO_LOSS, permanentInSecondsPerLap: damage.permanentInSecondsPerLap };
}
