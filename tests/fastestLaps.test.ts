/*
 * The live race against the engine: the last fastest lap it shows is the one the race result keeps,
 * with a safety car slowing laps too.
 */
import { describe, expect, it } from 'vitest';
import { createRng, loadSeedWorld, SEED_YEAR } from '../engine';
import { aiStrategies, createRace, lapsToFlag, raceResultOf } from '../engine/racing';
import { createSeason } from '../engine/season';
import { fastestLapsOf } from '../ui/features/live-race/timeline/fastestLaps';
import { raceTimelineOf } from '../ui/features/live-race/timeline/raceTimeline';

const world = loadSeedWorld();
const { entries, form, ratings } = createSeason(world, SEED_YEAR, createRng(1)).season;
const safetyCarAtEveryIncident = {
  ...world.balance.safetyCar,
  chanceAfterCrash: 1,
  chanceAfterMechanicalFailure: 1,
};
const races = world.circuits.flatMap((circuit) => [
  { circuit, balance: world.balance, name: circuit.id },
  {
    circuit,
    balance: { ...world.balance, safetyCar: safetyCarAtEveryIncident },
    name: `${circuit.id}, with safety cars`,
  },
]);

describe("the live race's fastest lap", () => {
  it.each(races)("is the race result's at $name", ({ circuit, balance }) => {
    const strategies = aiStrategies({ seed: 5, circuit, grid: entries, balance });
    const setup = { seed: 5, circuit, grid: entries, strategies, balance, form, ratings };
    const laps = lapsToFlag(createRace(setup), balance);
    const atFlag = laps.at(-1);
    if (!atFlag) throw new Error('A race has at least its grid');

    const fastest = fastestLapsOf(raceTimelineOf(laps)).at(-1);

    expect(fastest).toBeDefined();
    expect(raceResultOf(atFlag, [], balance).details?.fastestLap).toEqual({
      driverId: fastest?.driverId,
      lap: fastest?.lap,
      lapTimeInSeconds: (fastest?.lapTimeInMilliseconds ?? 0) / 1000,
    });
  });
});
