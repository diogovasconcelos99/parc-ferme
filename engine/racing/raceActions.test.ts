import { describe, expect, it } from 'vitest';
import {
  carOf,
  circuit,
  noStops,
  oneCompound,
  oneStop,
  setupOf,
  stepLaps,
} from '../testing/fakeRace';
import { createRace } from './createRace';
import { applyRaceAction, strategyActions, strategyProblems } from './raceActions';
import { stepLap } from './raceState';
import type { Strategy } from './schema';

describe('strategyProblems', () => {
  const problems = (strategy: Strategy, minimumDryCompounds = 2, isWetStart = false) =>
    strategyProblems(strategy, circuit, { minimumDryCompounds }, { isWetStart });

  it('finds nothing wrong with stops in lap order on two compounds', () => {
    expect(problems(oneStop(5))).toEqual([]);
    expect(
      problems({
        startingCompound: 'soft',
        stops: [
          { lap: 3, compound: 'soft' },
          { lap: 6, compound: 'medium' },
        ],
      }),
    ).toEqual([]);
  });

  it('asks for a missing lap once, however many stops have none', () => {
    const empty = { lap: Number.NaN, compound: 'medium' } as const;

    expect(problems({ startingCompound: 'soft', stops: [empty, empty] })).toEqual([
      `A stop has no lap: choose one between lap 1 and lap ${circuit.laps - 1}`,
    ]);
  });

  it('enforces the two-compound rule, which a ruleset can lift', () => {
    expect(problems(noStops)).toHaveLength(1);
    expect(
      problems({ startingCompound: 'hard', stops: [{ lap: 5, compound: 'hard' }] }),
    ).toHaveLength(1);
    expect(problems(noStops, 1)).toEqual([]);
  });

  it('lets a car that races on wet tyres off the two-compound rule', () => {
    expect(problems({ startingCompound: 'intermediate', stops: [] })).toEqual([]);
    expect(problems({ startingCompound: 'soft', stops: [{ lap: 5, compound: 'wet' }] })).toEqual(
      [],
    );
  });

  it('leaves the two-compound rule to the team on a wet start, as it plans the stops on lap 1', () => {
    expect(problems(noStops, 2, true)).toEqual([]);
    expect(problems(oneStop(0), 2, true)).toHaveLength(1);
  });

  it('refuses stops outside the race, on the last lap or out of lap order', () => {
    expect(problems(oneStop(0))).toHaveLength(1);
    expect(problems(oneStop(circuit.laps))).toHaveLength(1);
    expect(problems(oneStop(circuit.laps - 1))).toEqual([]);
    expect(
      problems({
        startingCompound: 'soft',
        stops: [
          { lap: 6, compound: 'medium' },
          { lap: 6, compound: 'hard' },
        ],
      }),
    ).toHaveLength(1);
  });
});

describe('strategyProblems after a restart', () => {
  const pitRules = { minimumDryCompounds: 2 };
  const problemsOf = (plan: Strategy, fromLap: number) =>
    strategyProblems(plan, { laps: 10 }, pitRules, {
      isWetStart: false,
      fromLap,
      usedCompounds: ['medium'],
    });
  const stoppingOn = (lap: number): Strategy => ({
    startingCompound: 'soft',
    stops: [{ lap, compound: 'hard' }],
  });

  it('takes stops from the restart lap on only', () => {
    expect(problemsOf(stoppingOn(6), 6)).toEqual([]);
    expect(problemsOf(stoppingOn(5), 6)).toEqual([
      'A stop on lap 5 is not between lap 6 and lap 9',
    ]);
    expect(problemsOf(stoppingOn(Number.NaN), 6)).toEqual([
      'A stop has no lap: choose one between lap 6 and lap 9',
    ]);
  });

  it('takes no stop with one lap left', () => {
    expect(problemsOf(stoppingOn(10), 10)).toEqual([
      'A stop on lap 10 is not possible with one lap left',
    ]);
  });

  it('counts the compounds already raced on', () => {
    expect(problemsOf({ startingCompound: 'soft', stops: [] }, 6)).toEqual([]);
    expect(problemsOf({ startingCompound: 'medium', stops: [] }, 6)).toHaveLength(1);
  });
});

describe('strategyActions', () => {
  it('is the starting tyre, then a pit for each stop', () => {
    expect(strategyActions('a', oneStop(4))).toEqual([
      { type: 'chooseStartingTyre', driverId: 'a', compound: 'medium' },
      { type: 'pit', driverId: 'a', lap: 4, compound: 'hard' },
    ]);
  });
});

describe('applyRaceAction', () => {
  const race = createRace(setupOf());

  it('keeps planned stops in lap order and leaves the state it was given unchanged', () => {
    const later = applyRaceAction(race, { type: 'pit', driverId: 'a', lap: 7, compound: 'hard' });
    const both = applyRaceAction(later, { type: 'pit', driverId: 'a', lap: 3, compound: 'medium' });

    expect(carOf(both, 'a').plannedStops.map((stop) => stop.lap)).toEqual([3, 7]);
    expect(carOf(race, 'a').plannedStops).toEqual([]);
  });

  it('changes the starting tyre only before the start', () => {
    const changed = applyRaceAction(race, {
      type: 'chooseStartingTyre',
      driverId: 'b',
      compound: 'hard',
    });
    expect(carOf(changed, 'b').startingCompound).toBe('hard');

    const started = stepLap(race, oneCompound);
    expect(() =>
      applyRaceAction(started, { type: 'chooseStartingTyre', driverId: 'b', compound: 'hard' }),
    ).toThrow(RangeError);
  });

  it('refuses a stop on a lap already run, on the last lap, or twice on one lap', () => {
    const started = stepLaps(race, 3);
    const pit = (lap: number) => ({ type: 'pit', driverId: 'a', lap, compound: 'hard' }) as const;

    expect(() => applyRaceAction(started, pit(3))).toThrow(RangeError);
    expect(() => applyRaceAction(started, pit(circuit.laps))).toThrow(RangeError);
    expect(() => applyRaceAction(applyRaceAction(started, pit(5)), pit(5))).toThrow(RangeError);
    expect(carOf(applyRaceAction(started, pit(4)), 'a').plannedStops).toEqual([
      { lap: 4, compound: 'hard' },
    ]);
  });

  it('refuses a car that is not in the race, or one that has retired', () => {
    expect(() =>
      applyRaceAction(race, { type: 'pit', driverId: 'nobody', lap: 4, compound: 'hard' }),
    ).toThrow(/nobody is not in this race/);

    const broken = stepLap(createRace(setupOf({ reliability: 0 })), oneCompound);
    expect(() =>
      applyRaceAction(broken, { type: 'pit', driverId: 'a', lap: 4, compound: 'hard' }),
    ).toThrow(/a has retired/);
  });
});
