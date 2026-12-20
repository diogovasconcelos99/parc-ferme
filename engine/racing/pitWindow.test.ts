import { describe, expect, it } from 'vitest';
import { fakeBalance } from '../testing/fakeWorld';
import type { RaceBalance } from './balance';
import { DEFAULT_PIT_WINDOW_LAPS, pitWindowOf } from './pitWindow';
import type { CarState } from './schema';

/* Round values, so every window can be worked out by hand: softs reach their cliff at 10 worn laps. */
const balance: Pick<RaceBalance, 'tyres' | 'pitRules'> = {
  tyres: {
    ...fakeBalance.tyres,
    stressWearFactor: 2,
    compounds: {
      soft: { ...fakeBalance.tyres.compounds.soft, cliffLap: 10 },
      medium: { ...fakeBalance.tyres.compounds.medium, cliffLap: 20 },
      hard: { ...fakeBalance.tyres.compounds.hard, cliffLap: 30 },
    },
  },
  pitRules: { minimumDryCompounds: 2, pitWindowLaps: 4 },
};
const circuit = { laps: 50, tyreStress: 3 };

type WindowCar = Pick<CarState, 'startingCompound' | 'stopsMade' | 'tyreAge' | 'retiredOnLap'>;
const onSofts = (tyreAge: number): WindowCar => ({
  startingCompound: 'soft',
  stopsMade: [],
  tyreAge,
  retiredOnLap: null,
});

describe('pitWindowOf', () => {
  it('closes on the last lap the set starts before its cliff and opens the window length before', () => {
    /* Age 10 at the start of lap 11 keeps that lap before the cliff; lap 12 starts past it. */
    expect(pitWindowOf(onSofts(0), 0, circuit, balance)).toEqual({
      opensOnLap: 8,
      closesOnLap: 11,
    });
    expect(pitWindowOf(onSofts(5), 5, circuit, balance)).toEqual({
      opensOnLap: 8,
      closesOnLap: 11,
    });
  });

  it('counts from the lap the set went on, on the compound of the latest stop', () => {
    const car: WindowCar = {
      startingCompound: 'soft',
      stopsMade: [{ lap: 11, compound: 'medium' }],
      tyreAge: 3,
      retiredOnLap: null,
    };
    expect(pitWindowOf(car, 14, circuit, balance)).toEqual({ opensOnLap: 29, closesOnLap: 32 });
  });

  it('brings the cliff sooner at a circuit harder on tyres, and later at a softer one', () => {
    expect(pitWindowOf(onSofts(0), 0, { laps: 50, tyreStress: 4 }, balance)).toEqual({
      opensOnLap: 3,
      closesOnLap: 6,
    });
    expect(pitWindowOf(onSofts(0), 0, { laps: 50, tyreStress: 2 }, balance)).toEqual({
      opensOnLap: 18,
      closesOnLap: 21,
    });
  });

  it('never closes after the last lap a stop can be made, nor opens before lap 2', () => {
    expect(pitWindowOf(onSofts(0), 0, { laps: 9, tyreStress: 3 }, balance)).toEqual({
      opensOnLap: 5,
      closesOnLap: 8,
    });
    expect(pitWindowOf(onSofts(0), 0, { laps: 50, tyreStress: 5 }, balance)).toEqual({
      opensOnLap: 2,
      closesOnLap: 3,
    });
  });

  it('has no window for a car that has retired, or once the cliff comes too late to stop', () => {
    expect(pitWindowOf({ ...onSofts(3), retiredOnLap: 4 }, 3, circuit, balance)).toBeNull();
    const lateSet: WindowCar = {
      startingCompound: 'medium',
      stopsMade: [{ lap: 48, compound: 'hard' }],
      tyreAge: 1,
      retiredOnLap: null,
    };
    expect(pitWindowOf(lateSet, 49, circuit, balance)).toBeNull();
  });

  it(`lasts ${DEFAULT_PIT_WINDOW_LAPS} laps when the balance gives no length, as in older saves`, () => {
    const olderBalance = { ...balance, pitRules: { minimumDryCompounds: 2 } };
    const window = pitWindowOf(onSofts(0), 0, circuit, olderBalance);
    expect(window && window.closesOnLap - window.opensOnLap + 1).toBe(DEFAULT_PIT_WINDOW_LAPS);
  });
});
