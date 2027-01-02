import { describe, expect, it } from 'vitest';
import { loadSeedWorld, type World } from '../engine';
import {
  aiStrategies,
  compoundsUsed,
  createRace,
  lapPassesOf,
  lapsToFlag,
  lapTimingPointsOf,
  meetsCompoundRule,
  playerRaceOf,
  playRace,
  raceResultOf,
  raceWithPlayerStops,
  type RaceState,
  runToFlag,
  stintsOf,
} from '../engine/racing';
import { seasonRaces } from '../scripts/seasonRaces';

/* The seed world with every crash that retires a car stopping the race, when there is time to. */
function worldOfRedFlags(): World {
  const world = loadSeedWorld();
  const redFlags = { chanceWhenOneCarRetires: 1, chanceWhenBothCarsRetire: 1 };
  return { ...world, balance: { ...world.balance, redFlags } };
}

/* The seed world with many crashes, which bring out the safety car, a red flag or neither. */
function worldOfManyCrashes(): World {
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

const racesOf = (world: World, seasons: number) =>
  [...seasonRaces(world, seasons, 1, { checkPlayerPlan: false })].map(({ raceInput }) => {
    const { balance } = raceInput;
    const grid = createRace({ ...raceInput, strategies: aiStrategies(raceInput) });
    const laps = lapsToFlag(grid, balance);
    const atFlag = laps.at(-1) ?? grid;
    return { balance, grid, laps, atFlag, redFlags: atFlag.redFlags };
  });
type Races = ReturnType<typeof racesOf>;
const suspensionsOf = (races: Races) =>
  races.flatMap(({ laps, redFlags, balance }) =>
    redFlags.map((redFlag) => {
      const { calledOnLap, stoppedAfterLap } = redFlag;
      const at = (lap: number) => laps[lap] as RaceState;
      return { redFlag, balance, called: at(calledOnLap), stopped: at(stoppedAfterLap), at };
    }),
  );
/* Those that take over from a safety car called on the same lap. */
const takeoversOf = (races: Races) =>
  suspensionsOf(races).flatMap((suspension) => {
    const { called, redFlag } = suspension;
    const safetyCar = called.safetyCars.find(
      ({ calledOnLap }) => calledOnLap === redFlag.calledOnLap,
    );
    return safetyCar ? [{ ...suspension, safetyCar }] : [];
  });
/* Enough seasons for a car to crash when the leader is already a lap on. */
const withRedFlags = racesOf(worldOfRedFlags(), 6);
const withManyCrashes = racesOf(worldOfManyCrashes(), 3);
const running = ({ cars }: RaceState) => cars.filter((car) => car.retiredOnLap === null);

describe.each([
  ['a red flag for every crash', withRedFlags],
  ['many crashes', withManyCrashes],
])('races in seeded seasons with %s', (_name, races) => {
  const suspensions = suspensionsOf(races);

  it('have some with one, some with more, and some stopped a lap after the crash', () => {
    expect(races.filter(({ redFlags }) => redFlags.length > 0).length).toBeGreaterThan(10);
    expect(races.some(({ redFlags }) => redFlags.length > 1)).toBe(true);
    expect(suspensions.some(({ redFlag }) => redFlag.stoppedAfterLap > redFlag.calledOnLap)).toBe(
      true,
    );
  });

  it('all reach the flag, over the full distance', () => {
    for (const { grid, atFlag } of races) {
      expect(atFlag.lapsCompleted).toBe(grid.circuit.laps);
      expect(atFlag.redFlag).toBeUndefined();
      const [winner] = atFlag.cars;
      expect(winner?.lapsCompleted).toBe(grid.circuit.laps);
    }
  });

  it('never take a car back in race time', () => {
    for (const { laps } of races) {
      for (const [index, after] of laps.entries()) {
        const before = laps[index - 1];
        if (!before) continue;
        const timesBefore = new Map(
          before.cars.map((car) => [car.entry.driverId, car.raceTimeInSeconds]),
        );
        for (const { entry, raceTimeInSeconds } of after.cars) {
          expect(raceTimeInSeconds).toBeGreaterThanOrEqual(timesBefore.get(entry.driverId) ?? 0);
        }
      }
    }
  });

  it('are the same race again from the same seed', () => {
    for (const { grid, balance, laps } of races) {
      expect(lapsToFlag(grid, balance)).toEqual(laps);
    }
  });

  it('are the same race as the quick simulation and as the player with no calls', () => {
    for (const { grid, balance, atFlag } of races) {
      expect(runToFlag(grid, balance)).toEqual(atFlag);
      for (const { entry } of [atFlag.cars[0], atFlag.cars[8]].flatMap((car) => car ?? [])) {
        const watched = playRace(playerRaceOf(grid, entry.driverId), balance, []);
        const last = watched.at(-1);
        expect(last && raceWithPlayerStops(last)).toEqual(atFlag);
      }
    }
  });

  it('stop only for a crash that retired a car, and never after a safety car of an earlier lap', () => {
    for (const { redFlag, called, at } of suspensions) {
      const crashed = (called.lastLapIncidents ?? [])
        .flatMap(({ cars }) => cars)
        .filter((car) => car.retired);
      expect(crashed.length).toBeGreaterThan(0);
      expect(at(redFlag.calledOnLap - 1).redFlag).toBeUndefined();
      for (const { calledOnLap, lastLap } of called.safetyCars) {
        expect(redFlag.calledOnLap > lastLap || redFlag.calledOnLap <= calledOnLap).toBe(true);
      }
    }
  });

  it('stop at the end of the lap the leader was on, with a lap or more to go', () => {
    for (const { redFlag, stopped, at } of suspensions) {
      const { calledAtInSeconds, stoppedAfterLap, calledOnLap } = redFlag;
      const arrivals = Object.values(redFlag.arrivalTimesInSeconds);
      expect(Math.min(...arrivals)).toBeGreaterThan(calledAtInSeconds);
      if (stoppedAfterLap > calledOnLap) {
        expect(running(at(stoppedAfterLap - 1))[0]?.raceTimeInSeconds).toBeLessThanOrEqual(
          calledAtInSeconds,
        );
      }
      expect(stoppedAfterLap).toBeLessThan(stopped.circuit.laps);
    }
  });

  it('start again in the order the cars arrived, every car on the lead lap', () => {
    for (const { redFlag, stopped, balance } of suspensions) {
      const cars = running(stopped);
      const arrivals = cars.map(
        ({ entry }) => redFlag.arrivalTimesInSeconds[entry.driverId] ?? Number.NaN,
      );
      expect(arrivals).toEqual([...arrivals].sort((a, b) => a - b));
      expect(redFlag.restartsAtInSeconds).toBe(arrivals.at(-1));
      cars.forEach((car, place) => {
        expect(car.lapsCompleted).toBe(redFlag.stoppedAfterLap);
        expect(car.raceTimeInSeconds).toBeCloseTo(
          redFlag.restartsAtInSeconds + place * balance.start.gapInSecondsPerGridSlot,
        );
        expect(car.damage?.frontWingInSecondsPerLap ?? 0).toBe(0);
        expect(car.damage?.blownTyreInSecondsPerLap ?? 0).toBe(0);
        expect(car.fightBack).toBeUndefined();
      });
      expect(stopped.blueFlags).toEqual([]);
    }
  });

  it('pass nobody from the crash to the restart', () => {
    for (const { redFlag, called, at } of suspensions) {
      for (const { attackerTimeInSeconds } of lapPassesOf(called)) {
        expect(attackerTimeInSeconds).toBeLessThanOrEqual(redFlag.calledAtInSeconds);
      }
      for (let lap = redFlag.calledOnLap + 1; lap <= redFlag.stoppedAfterLap; lap++) {
        expect(at(lap).lastLapMoves).toEqual([]);
        expect(at(lap).lastLapIncidents).toEqual([]);
      }
    }
  });

  it('leave cars with stints that add up, one stop a lap, that meet the compound rule', () => {
    for (const { atFlag, redFlags, balance } of races) {
      if (redFlags.length === 0) continue;
      for (const car of atFlag.cars) {
        const { startingCompound, stopsMade, retiredOnLap } = car;
        if (startingCompound === null) throw new Error('Every car starts on a tyre');
        const stints = stintsOf({ startingCompound, stops: stopsMade }, atFlag.circuit.laps);
        expect(stints).toHaveLength(stopsMade.length + 1);
        if (retiredOnLap === null) {
          expect(meetsCompoundRule(compoundsUsed(car), balance.pitRules)).toBe(true);
        }
      }
    }
  });

  it('give every car times at the timing points that never go back', () => {
    for (const { grid, laps, balance, redFlags } of races) {
      if (redFlags.length === 0) continue;
      const states = [grid, ...laps.slice(laps[0] === grid ? 1 : 0)];
      for (const [index, after] of states.entries()) {
        const before = states[index - 1];
        if (!before) continue;
        const points = lapTimingPointsOf(before, after, [0.3, 0.65], balance);
        for (const times of Object.values(points)) {
          times.forEach((time, point) => {
            if (point > 0) expect(time).toBeGreaterThanOrEqual(times[point - 1] ?? 0);
          });
        }
      }
    }
  });

  it('record their red flags in the result', () => {
    for (const { atFlag, redFlags, balance } of races) {
      expect(raceResultOf(atFlag, [], balance).details?.redFlags).toEqual(
        redFlags.map(({ calledOnLap, stoppedAfterLap }) => ({ calledOnLap, stoppedAfterLap })),
      );
    }
  });
});

describe('a red flag after a safety car on the same lap', () => {
  const takeovers = takeoversOf(withManyCrashes);
  it('takes over from it for a later crash, with every car at the yellow flag pace since', () => {
    expect(takeovers.length).toBeGreaterThan(5);
    for (const { redFlag, called, safetyCar } of takeovers) {
      expect(safetyCar.calledAtInSeconds).toBeLessThanOrEqual(redFlag.calledAtInSeconds);
      for (const { attackerTimeInSeconds } of lapPassesOf(called)) {
        expect(attackerTimeInSeconds).toBeLessThanOrEqual(safetyCar.calledAtInSeconds);
      }
    }
  });

  it('sends the safety car in as the race stops', () => {
    for (const { redFlag, stopped, at } of takeovers) {
      expect(stopped.safetyCars.at(-1)?.lastLap).toBe(redFlag.stoppedAfterLap);
      expect(at(redFlag.stoppedAfterLap + 1).safetyCar?.calledOnLap).not.toBe(redFlag.calledOnLap);
    }
  });
});

describe('a race with crashes off', () => {
  it('never has a red flag', () => {
    for (const { grid, balance } of withManyCrashes) {
      const withoutCrashes = { ...grid, crashesEnabled: false };
      expect(runToFlag(withoutCrashes, balance).redFlags).toEqual([]);
    }
  });
});
