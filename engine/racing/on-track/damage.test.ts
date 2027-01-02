import { describe, expect, it } from 'vitest';
import type { DamageBalance } from '../balance';
import {
  damageAfterStop,
  damageAfterSuspension,
  damageFromContact,
  damageLossInSecondsPerLap,
  wingChangeInSeconds,
  withDamage,
} from './damage';
import type { CarDamage } from '../schema';

const balance: DamageBalance = {
  permanentChance: 0.2,
  frontWingChance: 0.5,
  blownTyreChance: 0.1,
  minimumPermanentLossInSecondsPerLap: 0.2,
  maximumPermanentLossInSecondsPerLap: 0.4,
  minimumFrontWingLossInSecondsPerLap: 0.5,
  maximumFrontWingLossInSecondsPerLap: 1.5,
  frontWingChangeInSeconds: 8,
  blownTyreLapMultiplier: 1.25,
};
const damageOf = (damage: Partial<CarDamage>): CarDamage => ({
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 0,
  blownTyreInSecondsPerLap: 0,
  ...damage,
});

describe('damageFromContact', () => {
  const from = (kind: number, size = 0.5) => damageFromContact({ kind, size }, 80, balance);

  it('gives each kind its own chance, and no damage for the rest', () => {
    expect(from(0.19)?.permanentInSecondsPerLap).toBeCloseTo(0.3);
    expect(from(0.21)).toEqual(damageOf({ frontWingInSecondsPerLap: 1 }));
    expect(from(0.75)).toEqual(damageOf({ blownTyreInSecondsPerLap: 20 }));
    expect(from(0.81)).toBeNull();
  });

  it('spreads how bad it is evenly between the least and the most', () => {
    expect(from(0.3, 0)?.frontWingInSecondsPerLap).toBe(0.5);
    expect(from(0.3, 0.25)?.frontWingInSecondsPerLap).toBe(0.75);
    expect(from(0.3, 1)?.frontWingInSecondsPerLap).toBe(1.5);
  });

  it('never damages a car with every chance at 0', () => {
    const none = { ...balance, permanentChance: 0, frontWingChance: 0, blownTyreChance: 0 };

    expect(damageFromContact({ kind: 0, size: 0 }, 80, none)).toBeNull();
  });
});

describe('withDamage', () => {
  it('adds up different kinds, and keeps the worse of two of the same', () => {
    const bentWing = damageOf({ frontWingInSecondsPerLap: 0.6 });
    const both = withDamage(bentWing, damageOf({ permanentInSecondsPerLap: 0.3 }));

    expect(withDamage(null, bentWing)).toEqual(bentWing);
    expect(damageLossInSecondsPerLap(both)).toBeCloseTo(0.9);
    expect(withDamage(both, damageOf({ frontWingInSecondsPerLap: 0.4 }))).toEqual(both);
    expect(
      withDamage(both, damageOf({ frontWingInSecondsPerLap: 1 })).frontWingInSecondsPerLap,
    ).toBe(1);
  });
});

describe('damageLossInSecondsPerLap', () => {
  it('is nothing for a car without damage', () => {
    expect(damageLossInSecondsPerLap(null)).toBe(0);
  });
});

describe('wingChangeInSeconds', () => {
  const bentWing = damageOf({ frontWingInSecondsPerLap: 1 });

  it('takes its time only when the laps left win more than that back', () => {
    expect(wingChangeInSeconds(bentWing, 9, balance)).toBe(8);
    expect(wingChangeInSeconds(bentWing, 8, balance)).toBe(0);
  });

  it('is nothing for a car whose wing is not damaged', () => {
    expect(wingChangeInSeconds(null, 50, balance)).toBe(0);
    expect(wingChangeInSeconds(damageOf({ blownTyreInSecondsPerLap: 20 }), 50, balance)).toBe(0);
  });
});

describe('damageAfterStop', () => {
  const everything = damageOf({
    permanentInSecondsPerLap: 0.3,
    frontWingInSecondsPerLap: 1,
    blownTyreInSecondsPerLap: 20,
  });

  it('puts the tyre and the wing right, and leaves floor damage', () => {
    expect(damageAfterStop(everything, 20, balance)).toEqual(
      damageOf({ permanentInSecondsPerLap: 0.3 }),
    );
  });

  it('leaves a wing that is not worth changing', () => {
    expect(damageAfterStop(everything, 5, balance)?.frontWingInSecondsPerLap).toBe(1);
  });

  it('is null once nothing is left', () => {
    expect(damageAfterStop(damageOf({ blownTyreInSecondsPerLap: 20 }), 5, balance)).toBeNull();
    expect(damageAfterStop(null, 5, balance)).toBeNull();
  });
});

describe('damageAfterSuspension', () => {
  it('leaves only the floor damage', () => {
    const all = damageOf({
      permanentInSecondsPerLap: 0.3,
      frontWingInSecondsPerLap: 1,
      blownTyreInSecondsPerLap: 20,
    });

    expect(damageAfterSuspension(all)).toEqual(damageOf({ permanentInSecondsPerLap: 0.3 }));
    expect(damageAfterSuspension(damageOf({ frontWingInSecondsPerLap: 1 }))).toBeNull();
    expect(damageAfterSuspension(null)).toBeNull();
  });
});
