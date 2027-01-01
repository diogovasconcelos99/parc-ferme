import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  stopCostInSeconds,
  strategyProblems,
  strategyTimeBehindFastestInSeconds,
  type Circuit,
  type Strategy,
  type UpcomingRaceWeekend,
} from '../../../engine';
import { namesOf } from '../../shared/names';
import { ana, bea, carl, dan, fakeCareer, fakeNames } from '../../testing/fakeCareer';
import {
  checkPlan,
  MOST_PLANNED_STOPS,
  canAddStop,
  raceStrategyView,
  strategySummary,
  withStartingCompound,
  withStopAdded,
  withStopChanged,
  withStopRemoved,
} from './raceStrategyView';

vi.mock('../../../engine');
vi.mock('../../shared/names');

const career = fakeCareer();
const circuit: Circuit = {
  id: 'east',
  name: 'East Bay',
  country: 'Estland',
  laps: 70,
  pitLossInSeconds: 18,
  tyreStress: 1,
  rainChance: 0,
};
const teamPlan: Strategy = { startingCompound: 'soft', stops: [{ lap: 30, compound: 'medium' }] };
const twoStops: Strategy = {
  startingCompound: 'medium',
  stops: [
    { lap: 20, compound: 'hard' },
    { lap: 45, compound: 'hard' },
  ],
};
/* Bea, the player, starts third; Dan set no time and starts last. */
const upcoming: UpcomingRaceWeekend = {
  round: 3,
  weekend: { seed: 7, circuit, grid: [carl, ana, bea, dan], qualifyingFailures: [dan] },
  playerGridSlot: 2,
  tyreEstimates: [
    {
      compound: 'soft',
      newTyreLapInSeconds: 96.8716,
      wearInSecondsPerLap: 0.12,
      lapsBeforeCliff: 22,
    },
    {
      compound: 'medium',
      newTyreLapInSeconds: 97.4216,
      wearInSecondsPerLap: 0.0285,
      lapsBeforeCliff: 69,
    },
    { compound: 'hard', newTyreLapInSeconds: 60, wearInSecondsPerLap: 0.0166, lapsBeforeCliff: 70 },
  ],
  teamStrategy: teamPlan,
  options: [
    { strategy: teamPlan, timeBehindFastestInSeconds: 0 },
    { strategy: twoStops, timeBehindFastestInSeconds: 4.5 },
  ],
  weather: { wetnessNow: 0, rainChance: 0 },
};

beforeEach(() => {
  vi.mocked(namesOf).mockReturnValue(fakeNames);
});

describe('raceStrategyView', () => {
  it('describes the round and its circuit, and where the player starts', () => {
    vi.mocked(stopCostInSeconds).mockReturnValue(18.75);

    expect(raceStrategyView(career, upcoming)).toMatchObject({
      year: 2027,
      round: 3,
      rounds: 3,
      circuitName: 'East Bay',
      country: 'Estland',
      laps: 70,
      stopCostInSeconds: 18.75,
      tyreStress: 1,
      driverName: 'Driver bea',
      gridPosition: 3,
    });
    expect(stopCostInSeconds).toHaveBeenCalledWith(circuit, career.world.balance.tyres);
  });

  it('says how wet the track is now', () => {
    const trackAt = (wetnessNow: number) =>
      raceStrategyView(career, { ...upcoming, weather: { wetnessNow, rainChance: 0 } }).trackNow;

    expect([0, 0.1, 0.25, 0.65].map(trackAt)).toEqual(['Dry', 'Damp', 'Wet', 'Very wet']);
  });

  it('gives the chance of rain from 40% up, to the nearest 5%', () => {
    const rainAt = (rainChance: number) =>
      raceStrategyView(career, { ...upcoming, weather: { wetnessNow: 0, rainChance } })
        .rainExpected;

    expect([0, 0.37, 0.38, 0.62, 1].map(rainAt)).toEqual([null, null, '40%', '60%', '100%']);
  });

  it('writes out what to expect of each compound, with no cliff for a set that lasts the race', () => {
    expect(raceStrategyView(career, upcoming).tyres).toEqual([
      { compound: 'soft', newTyreLap: '1:36.872', lossPerLap: '+0.120 s', cliffAfter: '22 laps' },
      { compound: 'medium', newTyreLap: '1:37.422', lossPerLap: '+0.029 s', cliffAfter: '69 laps' },
      { compound: 'hard', newTyreLap: '1:00.000', lossPerLap: '+0.017 s', cliffAfter: 'None' },
    ]);
  });

  describe('on a wet or damp track', () => {
    const wetStartAt = (wetnessNow: number) =>
      raceStrategyView(career, { ...upcoming, weather: { wetnessNow, rainChance: 1 } }).wetStart;

    it('has every tyre with how far it is off the quickest, and the one the team would pick', () => {
      expect(wetStartAt(0.4)?.tyres).toEqual([
        {
          compound: 'soft',
          newTyreLap: '1:36.872',
          lossPerLap: '+0.120 s',
          behindQuickest: '+36.9 s',
          isTeamsChoice: true,
        },
        {
          compound: 'medium',
          newTyreLap: '1:37.422',
          lossPerLap: '+0.029 s',
          behindQuickest: '+37.4 s',
          isTeamsChoice: false,
        },
        {
          compound: 'hard',
          newTyreLap: '1:00.000',
          lossPerLap: '+0.017 s',
          behindQuickest: null,
          isTeamsChoice: false,
        },
      ]);
    });

    it('has how wet the track is on a scale of the tyres that are the quickest', () => {
      const wetStart = wetStartAt(0.4);

      expect(wetStart?.nowPercent).toBe(40);
      expect(wetStart?.ranges.map(({ label, widthPercent }) => [label, widthPercent])).toEqual([
        ['Dry or damp', 25],
        ['Wet', 40],
        ['Very wet', 35],
      ]);
    });

    it('is a choice of its own only then, however likely the rain', () => {
      expect(wetStartAt(0.05)).not.toBeNull();
      expect(wetStartAt(0)).toBeNull();
    });
  });

  it('lists the grid in starting order, marking the player and the cars without a time', () => {
    const { grid } = raceStrategyView(career, upcoming);

    expect(grid.map((row) => [row.position, row.driverName, row.teamName])).toEqual([
      [1, 'Driver carl', 'Team beta'],
      [2, 'Driver ana', 'Team alpha'],
      [3, 'Driver bea', 'Team alpha'],
      [4, 'Driver dan', 'Team beta'],
    ]);
    expect(grid.map((row) => row.isPlayer)).toEqual([false, false, true, false]);
    expect(grid.map((row) => row.noQualifyingTime)).toEqual([false, false, false, true]);
  });

  it("offers the team's plan and every option, fastest first, in words", () => {
    const view = raceStrategyView(career, upcoming);

    expect(view.teamStrategy).toBe(teamPlan);
    expect(view.teamStrategySummary).toBe('start on Soft, box on lap 30 for Medium');
    expect(view.options).toEqual([
      {
        strategy: teamPlan,
        summary: 'start on Soft, box on lap 30 for Medium',
        stops: 1,
        timeBehindFastestInSeconds: 0,
      },
      {
        strategy: twoStops,
        summary: 'start on Medium, box on lap 20 for Hard, box on lap 45 for Hard',
        stops: 2,
        timeBehindFastestInSeconds: 4.5,
      },
    ]);
  });
});

describe('checkPlan', () => {
  it("times a plan that keeps to the pit rules of the weekend's circuit", () => {
    vi.mocked(strategyProblems).mockReturnValue([]);
    vi.mocked(strategyTimeBehindFastestInSeconds).mockReturnValue(1.5);

    expect(checkPlan(career, upcoming, twoStops)).toEqual({
      problems: [],
      timeBehindFastestInSeconds: 1.5,
    });
    expect(strategyProblems).toHaveBeenCalledWith(
      twoStops,
      circuit,
      career.world.balance.pitRules,
      { isWetStart: false },
    );
    expect(strategyTimeBehindFastestInSeconds).toHaveBeenCalledWith(
      twoStops,
      circuit,
      career.world.balance,
    );
  });

  it('gives the problems of a plan that breaks them, without timing it', () => {
    vi.mocked(strategyProblems).mockReturnValue([
      'A stop on lap 80 is not between lap 1 and lap 69',
    ]);

    expect(checkPlan(career, upcoming, twoStops)).toEqual({
      problems: ['A stop on lap 80 is not between lap 1 and lap 69'],
      timeBehindFastestInSeconds: null,
    });
    expect(strategyTimeBehindFastestInSeconds).not.toHaveBeenCalled();
  });
});

describe('editing a plan', () => {
  it('says a plan without stops has none', () => {
    expect(strategySummary({ startingCompound: 'hard', stops: [] })).toBe(
      'start on Hard, no stops',
    );
  });

  it('changes the starting compound, or one stop, leaving the rest', () => {
    expect(withStartingCompound(twoStops, 'soft')).toEqual({
      ...twoStops,
      startingCompound: 'soft',
    });
    expect(withStopChanged(twoStops, 1, { lap: 50 }).stops).toEqual([
      { lap: 20, compound: 'hard' },
      { lap: 50, compound: 'hard' },
    ]);
    expect(withStopChanged(twoStops, 0, { compound: 'soft' }).stops).toEqual([
      { lap: 20, compound: 'soft' },
      { lap: 45, compound: 'hard' },
    ]);
  });

  it('adds a stop halfway from the last one to the flag, on the compound the car is on', () => {
    expect(withStopAdded(twoStops, 70).stops[2]).toEqual({ lap: 57, compound: 'hard' });
    expect(withStopAdded({ startingCompound: 'soft', stops: [] }, 70).stops).toEqual([
      { lap: 35, compound: 'soft' },
    ]);
  });

  it(`adds no stop past ${MOST_PLANNED_STOPS}`, () => {
    const full = withStopAdded(twoStops, 70);

    expect(full.stops).toHaveLength(MOST_PLANNED_STOPS);
    expect(withStopAdded(full, 70)).toBe(full);
  });

  it.each([
    ['one lap short of the flag', 69],
    ['past the flag', 99],
    ['not typed yet', Number.NaN],
  ])('adds no stop after one that is %s', (_, lap) => {
    const plan: Strategy = { startingCompound: 'soft', stops: [{ lap, compound: 'medium' }] };

    expect(canAddStop(plan, 70)).toBe(false);
    expect(withStopAdded(plan, 70)).toBe(plan);
  });

  it('adds a stop on the last lap that can have one', () => {
    const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 68, compound: 'medium' }] };

    expect(withStopAdded(plan, 70).stops[1]?.lap).toBe(69);
  });

  it('removes one stop by its index', () => {
    expect(withStopRemoved(twoStops, 0).stops).toEqual([{ lap: 45, compound: 'hard' }]);
  });
});
