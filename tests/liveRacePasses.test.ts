/*
 * The live race against the engine, in races with battles on: the order on screen is the race's
 * after every lap, and a car is ahead of the one it passed as soon as it has.
 */
import { describe, expect, it } from 'vitest';
import { circuitOutlineOf, createRng, loadSeedWorld, SEED_YEAR } from '../engine';
import { aiStrategies, createRace, lapsToFlag } from '../engine/racing';
import { createSeason } from '../engine/season';
import { raceAt, raceTimelineOf } from '../ui/features/live-race/timeline/raceTimeline';
import { withTimingPoints } from '../ui/features/live-race/timeline/timingPoints';

const world = loadSeedWorld();
const { entries, form, ratings } = createSeason(world, SEED_YEAR, createRng(1)).season;
const { balance } = world;

describe('the live race of a race with battles', () => {
  it.each(world.circuits.slice(0, 8))('agrees with the race at $id', (circuit) => {
    const strategies = aiStrategies({ seed: 5, circuit, grid: entries, balance });
    const grid = createRace({
      seed: 5,
      circuit,
      grid: entries,
      strategies,
      balance,
      form,
      ratings,
    });
    const laps = [grid, ...lapsToFlag(grid, balance).filter((state) => state.lapsCompleted > 0)];
    const timeline = withTimingPoints(
      raceTimelineOf(laps),
      circuitOutlineOf(circuit.id).sectorEnds,
      balance,
    );
    const orderAt = (raceTimeInSeconds: number) =>
      raceAt(timeline, raceTimeInSeconds).running.map(({ car }) => car.entry.driverId);
    const last = laps.at(-1);
    const finishers = last?.cars.filter((car) => car.retiredOnLap === null) ?? [];

    expect(orderAt(timeline.finishInSeconds)).toEqual(finishers.map((car) => car.entry.driverId));
    for (const { timingTimesInSeconds } of timeline.cars) {
      expect(timingTimesInSeconds).toEqual([...timingTimesInSeconds].sort((a, b) => a - b));
    }
    expect(timeline.passes.length).toBeGreaterThan(0);
    /* A car is short of the pass before it is passed, on a lap it stops on too. */
    expect(
      timeline.passes.filter(
        (pass) => pass.defenderApproachInSeconds >= pass.defenderTimeInSeconds,
      ),
    ).toEqual([]);
    const behindAfterPassing = timeline.passes.filter((pass) => {
      const order = orderAt(pass.attackerTimeInSeconds);
      return order.indexOf(pass.attackerDriverId) > order.indexOf(pass.defenderDriverId);
    });
    /* Only a car that has since been passed back, at the same spot, may be behind. */
    expect(
      behindAfterPassing.filter(
        (pass) =>
          !timeline.passes.some(
            (other) =>
              other.lap === pass.lap &&
              other.share === pass.share &&
              other.attackerDriverId !== pass.attackerDriverId,
          ),
      ),
    ).toEqual([]);
    /*
     * And a car not passing anyone on the way is still behind just before it gets there. One that
     * lost time earlier on the lap may be back past a car before the order ever showed it behind.
     */
    const aheadTooSoon = timeline.passes.filter((pass) => {
      const lostTimeBefore = timeline.timeLosses.some(
        (loss) =>
          loss.lap === pass.lap &&
          loss.driverId === pass.attackerDriverId &&
          loss.share < pass.share,
      );
      if (lostTimeBefore) return false;
      const order = orderAt(pass.attackerTimeInSeconds - 0.05);
      return order.indexOf(pass.attackerDriverId) < order.indexOf(pass.defenderDriverId);
    });
    expect(aheadTooSoon.length / timeline.passes.length).toBeLessThan(0.02);
  });
});
