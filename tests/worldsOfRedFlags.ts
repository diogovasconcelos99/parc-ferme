import { loadSeedWorld, type World } from '../engine';

/** The seed world with every crash that retires a car stopping the race, when there is time to. */
export function worldOfRedFlags(): World {
  const world = loadSeedWorld();
  const redFlags = { chanceWhenOneCarRetires: 1, chanceWhenBothCarsRetire: 1 };
  return { ...world, balance: { ...world.balance, redFlags } };
}

/** The seed world with many crashes, which bring out the safety car, a red flag or neither. */
export function worldOfManyCrashes(): World {
  const world = loadSeedWorld();
  const { crashes, errors, safetyCar } = world.balance;
  return {
    ...world,
    balance: {
      ...world.balance,
      crashes: { ...crashes, contactChanceAtEqualPace: 0.5, oneRetiresShare: 0.5 },
      errors: { ...errors, retirementChancePerRace: 0.6 },
      safetyCar: { ...safetyCar, chanceAfterCrash: 0.4 },
      redFlags: { chanceWhenOneCarRetires: 0.15, chanceWhenBothCarsRetire: 0.5 },
    },
  };
}
