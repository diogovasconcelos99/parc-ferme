import { describe, expect, it } from 'vitest';
import { MAX_RATING, closeGap, createRng, standardDeviation, type Rng } from '../shared';
import { fakeWorld } from '../testing/fakeWorld';
import type { World } from '../world';
import { developCars, isRegulationYear } from './development';

const world = fakeWorld;
const ratings = (w: World) => w.teams.map((t) => t.carRating);
const reliabilities = (w: World) => w.teams.map((t) => t.reliability);
const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Develops the fake world year after year, from 2027. */
function decades(seed: number, years: number) {
  let current = world;
  let rng: Rng = createRng(seed);
  const seasons: World[] = [];
  for (let year = 2027; year < 2027 + years; year++) {
    ({ world: current, rng } = developCars(current, year, rng));
    seasons.push(current);
  }
  return seasons;
}

describe('isRegulationYear', () => {
  it('is every fifth season from 2031', () => {
    const years = Array.from({ length: 15 }, (_, i) => 2026 + i).filter((y) =>
      isRegulationYear(world, y),
    );

    expect(years).toEqual([2031, 2036]);
  });
});

describe('developCars', () => {
  const { development } = world.balance;
  /** The fake world with no random changes, so only catching up moves the cars. */
  const withoutSwings: World = {
    ...world,
    balance: {
      ...world.balance,
      development: { ...development, yearlySwing: 0, regulationSwing: 0 },
    },
  };
  const spread = (w: World) => standardDeviation(ratings(w));

  it('is deterministic for a seed and changes only the cars', () => {
    const a = developCars(world, 2027, createRng(7));
    const b = developCars(world, 2027, createRng(7));

    expect(a).toEqual(b);
    expect(ratings(a.world)).not.toEqual(ratings(world));
    const withoutCar = (w: World) => w.teams.map((t) => ({ ...t, carRating: 0, reliability: 0 }));
    expect(withoutCar(a.world)).toEqual(withoutCar(world));
    expect(a.world.drivers).toBe(world.drivers);
  });

  it('keeps ratings within range, below a perfect car, with their decimals', () => {
    const seasons = decades(1, 50);
    expect(seasons.flatMap(ratings).some((rating) => !Number.isInteger(rating))).toBe(true);
    for (const season of seasons) {
      for (const rating of ratings(season)) {
        expect(rating).toBeGreaterThanOrEqual(development.minCarRating);
        expect(rating).toBeLessThanOrEqual(MAX_RATING);
      }
    }
  });

  it('starts every new set of regulations at or below its lower cap', () => {
    let resetsAtTheCap = 0;
    for (let seed = 0; seed < 100; seed++) {
      decades(seed, 15).forEach((season, index) => {
        if (!isRegulationYear(world, 2027 + index)) return;
        const best = Math.max(...ratings(season));
        expect(best).toBeLessThanOrEqual(development.newRegulationsMaxRating);
        if (best === development.newRegulationsMaxRating) resetsAtTheCap++;
      });
    }

    expect(resetsAtTheCap).toBeGreaterThan(0);
  });

  it('improves every car in an ordinary winter, worse cars the most', () => {
    const before = ratings(world);
    const after = ratings(developCars(withoutSwings, 2027, createRng(1)).world);

    expect(after).toEqual(
      before.map((rating) => closeGap(rating, MAX_RATING, development.catchUpRate)),
    );
    const gains = after.map((rating, index) => rating - (before[index] ?? 0));
    const fastestCarGain = gains[before.indexOf(Math.max(...before))] ?? 0;
    const slowestCarGain = gains[before.indexOf(Math.min(...before))] ?? 0;
    expect(fastestCarGain).toBeGreaterThan(0);
    expect(slowestCarGain).toBeGreaterThan(fastestCarGain * 2);
  });

  it('tightens the field by the catch-up rate every ordinary winter', () => {
    /* Every car's gap to the top shrinks by the same share, so the spread does too. */
    let developed = withoutSwings;
    for (let year = 2027; year <= 2030; year++) {
      developed = developCars(developed, year, createRng(1)).world;
    }
    const expectedSpread = spread(world) * (1 - development.catchUpRate) ** 4;

    expect(spread(developed)).toBeCloseTo(expectedSpread, 9);
  });

  it('resets the field to its configured average and spread under new regulations', () => {
    let resetsChecked = 0;
    for (let seed = 0; seed < 200; seed++) {
      const regulationYears = decades(seed, 15).filter((_, index) =>
        isRegulationYear(world, 2027 + index),
      );
      expect(regulationYears).toHaveLength(3);
      for (const season of regulationYears) {
        /* A car pushed past a rating limit is trimmed, which moves both; those resets are skipped. */
        const atLimit = ratings(season).some(
          (rating) =>
            rating === development.minCarRating || rating === development.newRegulationsMaxRating,
        );
        if (atLimit) continue;
        resetsChecked++;
        expect(mean(ratings(season))).toBeCloseTo(development.newRegulationsAverage, 9);
        expect(spread(season)).toBeCloseTo(development.newRegulationsSpread, 9);
      }
    }
    expect(resetsChecked).toBeGreaterThan(50);
  });

  it('shuffles the order much more before new regulations', () => {
    const pairsSwapped = (year: number) => {
      let swapped = 0;
      let pairs = 0;
      for (let seed = 0; seed < 100; seed++) {
        const before = ratings(world);
        const after = ratings(developCars(world, year, createRng(seed)).world);
        for (let a = 0; a < before.length; a++) {
          for (let b = a + 1; b < before.length; b++) {
            const orderBefore = Math.sign((before[a] ?? 0) - (before[b] ?? 0));
            const orderAfter = Math.sign((after[a] ?? 0) - (after[b] ?? 0));
            if (orderBefore !== 0 && orderAfter === -orderBefore) swapped++;
            pairs++;
          }
        }
      }
      return swapped / pairs;
    };

    expect(pairsSwapped(2031)).toBeGreaterThan(pairsSwapped(2027) * 2);
  });

  it('mostly keeps the order from one ordinary winter to the next', () => {
    const order = (w: World) =>
      [...w.teams].sort((a, b) => b.carRating - a.carRating).map((t) => t.id);
    let topFourKept = 0;
    for (let seed = 0; seed < 100; seed++) {
      const next = developCars(world, 2027, createRng(seed)).world;
      const before = new Set(order(world).slice(0, 4));
      topFourKept += order(next)
        .slice(0, 4)
        .filter((id) => before.has(id)).length;
    }

    expect(topFourKept / 400).toBeGreaterThan(0.8);
  });
});

describe('developCars reliability', () => {
  const { development } = world.balance;
  const { reliability } = development;
  /** The fake world with its reliability tuning changed. */
  const withReliability = (changes: Partial<typeof reliability>): World => ({
    ...world,
    balance: {
      ...world.balance,
      development: { ...development, reliability: { ...reliability, ...changes } },
    },
  });

  it('closes the same share of every gap to the top in an ordinary winter', () => {
    const steadyWorld = withReliability({ yearlySwing: 0 });

    const after = developCars(steadyWorld, 2027, createRng(1)).world;

    expect(reliabilities(after)).toEqual(
      reliabilities(world).map((before) =>
        closeGap(before, reliability.maxReliability, reliability.catchUpRate),
      ),
    );
  });

  it('stays within its floor and ceiling', () => {
    for (let seed = 0; seed < 20; seed++) {
      for (const value of decades(seed, 30).flatMap(reliabilities)) {
        expect(value).toBeGreaterThanOrEqual(reliability.minReliability);
        expect(value).toBeLessThanOrEqual(reliability.maxReliability);
      }
    }
  });

  it('draws it afresh under new regulations, whatever it was before', () => {
    const allFragile: World = {
      ...world,
      teams: world.teams.map((team) => ({ ...team, reliability: 0.5 })),
    };

    const fromFragile = developCars(allFragile, 2031, createRng(3)).world;
    const fromSeed = developCars(world, 2031, createRng(3)).world;

    expect(reliabilities(fromFragile)).toEqual(reliabilities(fromSeed));
  });

  it('centres new regulations on the typical failure rate', () => {
    const noSpread = withReliability({ newRegulationsFailureSpread: 0 });

    const after = developCars(noSpread, 2031, createRng(1)).world;

    for (const value of reliabilities(after)) {
      expect(value).toBeCloseTo(1 - reliability.newRegulationsTypicalFailureRate, 9);
    }
  });

  it('makes very fragile cars rare under new regulations', () => {
    const values = Array.from({ length: 2000 }, (_, seed) =>
      reliabilities(developCars(world, 2031, createRng(seed)).world),
    ).flat();
    const shareAtOrBelow = (limit: number) =>
      values.filter((value) => value <= limit).length / values.length;

    expect(shareAtOrBelow(0.67)).toBeGreaterThan(0.005);
    expect(shareAtOrBelow(0.67)).toBeLessThan(0.025);
    expect(shareAtOrBelow(0.52)).toBeLessThan(0.005);
  });

  it('rolls separately from the car rating', () => {
    const steadyWorld = withReliability({ yearlySwing: 0, newRegulationsFailureSpread: 0 });

    const steady = developCars(steadyWorld, 2027, createRng(5));
    const swinging = developCars(world, 2027, createRng(5));

    expect(ratings(swinging.world)).toEqual(ratings(steady.world));
    expect(swinging.rng).toEqual(steady.rng);
  });
});
