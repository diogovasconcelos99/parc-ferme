import { loadSeedWorld, type World } from '../engine';

/** The seed world at two circuits, with every move between cars of like pace retiring one of them. */
export function worldOfCrashes(): World {
  const world = loadSeedWorld();
  const { crashes } = world.balance;
  return {
    ...world,
    circuits: world.circuits.slice(0, 2),
    balance: {
      ...world.balance,
      crashes: {
        ...crashes,
        contactChanceAtEqualPace: 1,
        oneRetiresShare: 1,
        bothRetireShare: 0,
      },
    },
  };
}
