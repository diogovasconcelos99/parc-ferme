import { describe, expect, it } from 'vitest';
import type { CrashBalance } from '../balance';
import { contactChanceOf, contactOutcomeOf, type ContactRolls } from './contact';

const crashes: CrashBalance = {
  contactChanceAtEqualPace: 0.02,
  noContactPaceGapInSeconds: 1,
  oneRetiresShare: 0.6,
  bothRetireShare: 0.1,
  minimumLostTimeInSeconds: 5,
  maximumLostTimeInSeconds: 15,
};
const rollsOf = (rolls: Partial<ContactRolls>): ContactRolls => ({
  outcome: 0,
  retiringCar: 0,
  attackerLostTime: 0,
  defenderLostTime: 0,
  ...rolls,
});

describe('contactChanceOf', () => {
  it('is highest for equal cars and falls along a square curve', () => {
    expect(contactChanceOf(0, crashes)).toBe(0.02);
    expect(contactChanceOf(0.5, crashes)).toBeCloseTo(0.005);
  });

  it('counts the gap whichever car is quicker', () => {
    expect(contactChanceOf(-0.5, crashes)).toBe(contactChanceOf(0.5, crashes));
  });

  it('is nothing from the gap with no contact on', () => {
    expect(contactChanceOf(1, crashes)).toBe(0);
    expect(contactChanceOf(3, crashes)).toBe(0);
  });
});

describe('contactOutcomeOf', () => {
  const retired = { retired: true, lostTimeInSeconds: 0 };
  const unharmed = { retired: false, lostTimeInSeconds: 0 };

  it('retires both cars in their share of contacts', () => {
    expect(contactOutcomeOf(rollsOf({ outcome: 0.05 }), crashes)).toEqual({
      attacker: retired,
      defender: retired,
    });
  });

  it('retires either car, leaving the other unharmed', () => {
    expect(contactOutcomeOf(rollsOf({ outcome: 0.3, retiringCar: 0.2 }), crashes)).toEqual({
      attacker: retired,
      defender: unharmed,
    });
    expect(contactOutcomeOf(rollsOf({ outcome: 0.3, retiringCar: 0.7 }), crashes)).toEqual({
      attacker: unharmed,
      defender: retired,
    });
  });

  it('otherwise costs each car its own time', () => {
    const rolls = rollsOf({ outcome: 0.9, attackerLostTime: 0, defenderLostTime: 0.75 });

    expect(contactOutcomeOf(rolls, crashes)).toEqual({
      attacker: { retired: false, lostTimeInSeconds: 5 },
      defender: { retired: false, lostTimeInSeconds: 10 },
    });
  });
});
