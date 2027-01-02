import { describe, expect, it } from 'vitest';
import { balance, carOf, circuit, oneStop, setupOf, stepLaps } from '../../testing/fakeRace';
import { createRace } from '../createRace';
import type { Strategy } from '../schema';
import {
  compoundsRacedOn,
  restartOutlookOf,
  restartProblems,
  restartTimeBehindFastestInSeconds,
} from './restartOutlook';

/* Two cars after three laps: a on the mediums it started on, b on hards fitted as lap 3 ended. */
const race = stepLaps(
  createRace(setupOf({ paces: [82, 81], strategies: { a: oneStop(6), b: oneStop(3) } })),
  3,
);
const outlook = restartOutlookOf(race, 'a', balance);
const on = (startingCompound: Strategy['startingCompound'], stops: Strategy['stops'] = []) => ({
  startingCompound,
  stops,
});

describe('restartOutlookOf', () => {
  it('has the laps left, the compounds raced on and the tyres to restart on', () => {
    expect(outlook).toMatchObject({ circuit, fromLap: 4, usedCompounds: ['medium'] });
    expect(outlook.tyres.map(({ compound }) => compound)).toEqual(['soft', 'medium', 'hard']);
    expect(outlook.options[0]?.strategy).toEqual(on('soft'));
  });

  it('is only for a car of the race', () => {
    expect(() => restartOutlookOf(race, 'z', balance)).toThrow(RangeError);
  });
});

it('leaves out a set fitted as the last lap ended, which has run no lap', () => {
  expect(compoundsRacedOn(carOf(race, 'b'), 3)).toEqual(['medium']);
  expect(compoundsRacedOn(carOf(race, 'b'), 4)).toEqual(['medium', 'hard']);
});

describe('restartProblems', () => {
  it('counts the compounds already raced on for the compound rule', () => {
    expect(restartProblems(on('soft'), outlook, balance)).toEqual([]);
    expect(restartProblems(on('medium'), outlook, balance)).toHaveLength(1);
  });

  it('refuses a stop on a lap already raced, or on the last', () => {
    const stopOn = (lap: number) =>
      restartProblems(on('soft', [{ lap, compound: 'hard' }]), outlook, balance);

    expect(stopOn(3)).toEqual(['A stop on lap 3 is not between lap 4 and lap 9']);
    expect(stopOn(4)).toEqual([]);
    expect(stopOn(10)).toHaveLength(1);
  });
});

it('times a plan against the quickest over the laps left', () => {
  const behind = (plan: Strategy) => restartTimeBehindFastestInSeconds(plan, outlook, balance);

  expect(behind(on('soft'))).toBe(0);
  /* A second a lap, over the seven laps left. */
  expect(behind(on('hard'))).toBeCloseTo(7);
});
