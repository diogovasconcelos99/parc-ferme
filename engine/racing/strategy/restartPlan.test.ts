import { describe, expect, it } from 'vitest';
import { balance as noWear, circuit } from '../../testing/fakeRace';
import { fakeBalance } from '../../testing/fakeWorld';
import type { RaceBalance } from '../balance';
import { restartOptions, restartPlanner } from './restartPlan';

/* Round figures of its own, with no wear: softs are the quickest, then mediums, then hards. */
const planning = (aiStrategy: Partial<RaceBalance['aiStrategy']>): RaceBalance => ({
  ...noWear,
  aiStrategy: {
    ...fakeBalance.aiStrategy,
    planWindowInSeconds: 0,
    maxStopLapShift: 0,
    maxWeatherStopLapShift: 0,
    ...aiStrategy,
  },
});
const quickest = planning({});
const dry = { showers: [], wetnessByLap: Array<number>(circuit.laps).fill(0) };
const wet = { showers: [], wetnessByLap: Array<number>(circuit.laps).fill(1) };
const setup = { circuit, seed: 7, forecast: dry, fromLap: 6 };

describe('restartPlanner', () => {
  it('restarts on the quickest tyre when it meets the compound rule for free', () => {
    expect(restartPlanner(setup, quickest)(['medium'], 0)).toEqual({
      startingCompound: 'soft',
      stops: [],
    });
  });

  it('restarts on another compound when a car has raced on the quickest only', () => {
    expect(restartPlanner(setup, quickest)(['soft'], 0).startingCompound).toBe('medium');
  });

  it('spreads teams over the tyres close to the quickest, the same for the same draw', () => {
    const planFor = restartPlanner(setup, planning({ planWindowInSeconds: 4 }));
    const tyres = Array.from(
      { length: 60 },
      (_, draw) => planFor(['medium', 'hard'], draw).startingCompound,
    );

    expect(planFor(['medium', 'hard'], 3).startingCompound).toBe(tyres[3]);
    expect(new Set(tyres)).toEqual(new Set(['soft', 'medium']));
    const timesOn = (compound: string) => tyres.filter((tyre) => tyre === compound).length;
    expect(timesOn('soft')).toBeGreaterThan(timesOn('medium'));
  });

  it('fits wet tyres for a wet track', () => {
    const planFor = restartPlanner({ ...setup, forecast: wet }, quickest);

    expect(planFor(['medium'], 0)).toEqual({ startingCompound: 'wet', stops: [] });
  });

  it('changes a car on one compound to another with only the last lap left', () => {
    const planFor = restartPlanner({ ...setup, fromLap: circuit.laps }, quickest);

    expect(planFor(['soft'], 0)).toEqual({ startingCompound: 'medium', stops: [] });
  });
});

describe('restartOptions', () => {
  it('has the quickest plan on each compound, fastest first', () => {
    const options = restartOptions(setup, ['medium', 'hard'], quickest);

    expect(options.map(({ strategy }) => strategy.startingCompound)).toEqual([
      'soft',
      'medium',
      'hard',
    ]);
    /* Half a second a lap between them, over the five laps left. */
    const behind = options.map(({ timeBehindFastestInSeconds }) => timeBehindFastestInSeconds);
    [0, 2.5, 5].forEach((seconds, index) => expect(behind[index]).toBeCloseTo(seconds));
  });

  it('has every compound when the track is wet', () => {
    const options = restartOptions({ ...setup, forecast: wet }, ['medium'], quickest);

    expect(options).toHaveLength(5);
    expect(options[0]?.strategy.startingCompound).toBe('wet');
  });
});
