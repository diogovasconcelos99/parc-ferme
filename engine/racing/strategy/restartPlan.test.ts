import { describe, expect, it } from 'vitest';
import { balance as noWear, circuit } from '../../testing/fakeRace';
import { fakeBalance } from '../../testing/fakeWorld';
import type { RaceBalance } from '../balance';
import { restartPlanner } from './restartPlan';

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
const setup = { circuit, seed: 7, forecast: dry };
const usedMedium = { compound: 'medium', tyreAge: 5 } as const;

describe('restartPlanner', () => {
  it('fits the quickest tyre when the change meets the compound rule for free', () => {
    const planFor = restartPlanner(setup, 6, quickest);

    expect(planFor({ tyresOn: usedMedium, usedCompounds: ['medium'] }, 0)).toEqual({
      newCompound: 'soft',
      stops: [],
    });
  });

  it('keeps the set on the car when nothing is quicker', () => {
    const planFor = restartPlanner(setup, 6, quickest);
    const softs = { compound: 'soft', tyreAge: 3 } as const;

    expect(planFor({ tyresOn: softs, usedCompounds: ['medium', 'soft'] }, 0)).toEqual({
      newCompound: null,
      stops: [],
    });
  });

  it('does not count a set the car has not run a lap on for the compound rule', () => {
    const planFor = restartPlanner(setup, 6, quickest);
    const freshHards = { compound: 'hard', tyreAge: 0 } as const;
    const { newCompound, stops } = planFor({ tyresOn: freshHards, usedCompounds: ['soft'] }, 0);

    /* Softs again would leave it on one compound, so it needs mediums or the hards it has. */
    expect(newCompound).toBe('medium');
    expect(stops).toEqual([]);
  });

  it('spreads teams over the tyres close to the quickest, the same for the same draw', () => {
    const planFor = restartPlanner(setup, 6, planning({ planWindowInSeconds: 4 }));
    const car = { tyresOn: usedMedium, usedCompounds: ['medium', 'hard'] } as const;
    const tyres = Array.from({ length: 60 }, (_, draw) => planFor(car, draw).newCompound);

    expect(planFor(car, 3).newCompound).toBe(tyres[3]);
    expect(new Set(tyres)).toEqual(new Set(['soft', 'medium', null]));
    const timesOn = (compound: string | null) => tyres.filter((tyre) => tyre === compound).length;
    expect(timesOn('soft')).toBeGreaterThan(timesOn('medium'));
  });

  it('fits wet tyres for a wet track', () => {
    const planFor = restartPlanner({ ...setup, forecast: wet }, 6, quickest);

    expect(planFor({ tyresOn: usedMedium, usedCompounds: ['medium'] }, 0)).toEqual({
      newCompound: 'wet',
      stops: [],
    });
  });

  it('changes a car on one compound to another with only the last lap left', () => {
    const planFor = restartPlanner(setup, circuit.laps, quickest);
    const softs = { compound: 'soft', tyreAge: 9 } as const;

    expect(planFor({ tyresOn: softs, usedCompounds: ['soft'] }, 0)).toEqual({
      newCompound: 'medium',
      stops: [],
    });
  });
});
