/*
 * Races with battles on, round the seed world's circuits, and their overtaking spots against the
 * circuits' outlines.
 */
import { describe, expect, it } from 'vitest';
import { circuitOutlineOf, createRng, loadSeedWorld, SEED_YEAR } from '../engine';
import { aiStrategies, createRace, lapsToFlag, overtakingSpotsOf } from '../engine/racing';
import { createSeason } from '../engine/season';

const world = loadSeedWorld();
const { entries, form, ratings } = createSeason(world, SEED_YEAR, createRng(1)).season;
const balance = {
  ...world.balance,
  overtaking: {
    ...world.balance.overtaking,
    certainPassAdvantageInSeconds: 1.5,
    battles: {
      towInSeconds: 0.25,
      dirtyAirInSecondsPerLap: 0.2,
      fightLossInSeconds: 0.1,
      deniedMovesPerPass: 1,
      passAnywhereAdvantageInSeconds: 2.5,
    },
  },
};

type Point = readonly [number, number];

/* How far round the track, from 0 to 1, its closest point to `target` is. */
function shareClosestTo(track: readonly Point[], target: Point): number {
  const loop = [...track, track[0] as Point];
  let travelled = 0;
  let closest = { distance: Infinity, travelled: 0 };
  for (const [index, to] of loop.slice(1).entries()) {
    const from = loop[index] as Point;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    for (let step = 0; step <= 20; step++) {
      const along = step / 20;
      const distance = Math.hypot(
        from[0] + (to[0] - from[0]) * along - target[0],
        from[1] + (to[1] - from[1]) * along - target[1],
      );
      if (distance < closest.distance)
        closest = { distance, travelled: travelled + length * along };
    }
    travelled += length;
  }
  return closest.travelled / travelled;
}

describe('overtaking spots', () => {
  it.each(world.circuits.map((circuit) => circuit.id))(
    '%s has spots, all before its pit entry',
    (circuitId) => {
      const { track, pitLane } = circuitOutlineOf(circuitId);
      const pitEntry = shareClosestTo(track, pitLane[0] as Point);

      expect(overtakingSpotsOf(circuitId).length).toBeGreaterThan(0);
      for (const spot of overtakingSpotsOf(circuitId)) expect(spot.at).toBeLessThan(pitEntry);
    },
  );
});

describe('a race with battles', () => {
  const run = (raceBalance: typeof balance) => {
    const circuit = world.circuits[0];
    if (!circuit) throw new Error('No circuit');
    const strategies = aiStrategies({ seed: 5, circuit, grid: entries, balance: raceBalance });
    return lapsToFlag(
      createRace({
        seed: 5,
        circuit,
        grid: entries,
        strategies,
        balance: raceBalance,
        form,
        ratings,
      }),
      raceBalance,
    );
  };

  it('plays out the same for the same seed, and keeps running cars in time order', () => {
    const laps = run(balance);

    expect(run(balance)).toEqual(laps);
    for (const lap of laps) {
      const times = lap.cars
        .filter((car) => car.retiredOnLap === null)
        .map((car) => car.raceTimeInSeconds);
      expect(times).toEqual([...times].sort((a, b) => a - b));
    }
    expect(laps.some((lap) => lap.lastLapMoves?.some((move) => !move.passed))).toBe(true);
  });

  it('records nothing more with battles off', () => {
    const { battles, ...overtaking } = balance.overtaking;

    const laps = run({ ...balance, overtaking } as typeof balance);

    expect(battles).toBeDefined();
    expect(laps.at(-1)).not.toHaveProperty('lastLapMoves');
  });
});
