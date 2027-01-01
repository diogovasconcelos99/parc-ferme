import { describe, expect, it } from 'vitest';
import { MAX_RATING } from '../../shared';
import { fakeBalance } from '../../testing/fakeWorld';
import type { TyreBalance } from '../balance';
import type { CarState } from '../schema';
import {
  compoundsUsed,
  lapTime,
  isWrongTyreForWet,
  lastLapBeforeCliff,
  meetsCompoundRule,
  stopCostInSeconds,
  wearMultiplier,
  circuitLapValues,
  tyreEstimates,
  wetTrackLossInSeconds,
  type LapInput,
  isChangeForWeather,
  wetTyreFor,
} from './tyres';

/*
 * Round tyre values set here, so retuning balance.json cannot break these tests and each expected
 * time can be worked out by hand.
 */
const tyres: TyreBalance = {
  referenceLapInSeconds: 90,
  pacePointInSeconds: 0.1,
  stressWearFactor: 2,
  lapTimeWearShare: 0,
  wetTrack: fakeBalance.tyres.wetTrack,
  compounds: {
    ...fakeBalance.tyres.compounds,
    soft: {
      paceOffsetInSeconds: 0,
      wearInSecondsPerLap: 0.1,
      cliffLap: 10,
      dropOffInSecondsPerLap: 1,
    },
    medium: {
      paceOffsetInSeconds: 0.5,
      wearInSecondsPerLap: 0.05,
      cliffLap: 20,
      dropOffInSecondsPerLap: 0.5,
    },
    hard: {
      paceOffsetInSeconds: 1,
      wearInSecondsPerLap: 0.02,
      cliffLap: 40,
      dropOffInSecondsPerLap: 0.25,
    },
  },
};

/** A fresh soft at a circuit of the reference stress (wear multiplier 1), on the top pace and with no noise. */
const lap = (overrides: Partial<LapInput> = {}) =>
  lapTime(
    {
      pace: MAX_RATING,
      compound: 'soft',
      tyreAge: 0,
      wetness: 0,
      referenceLapInSeconds: 90,
      circuitWearMultiplier: 1,
      noise: 0,
      ...overrides,
    },
    tyres,
  );

/** Lap times over a stint, from tyre age 0. */
const stint = (laps: number, overrides: Partial<LapInput> = {}) =>
  Array.from({ length: laps }, (_, tyreAge) => lap({ ...overrides, tyreAge }));

/** How much each lap is slower than the one before it. */
const lapToLap = (times: readonly number[]) =>
  times.slice(1).map((time, i) => time - (times[i] ?? 0));

describe('wetTrackLossInSeconds', () => {
  const lossOf = (compound: LapInput['compound'], wetness: number) =>
    wetTrackLossInSeconds(compound, wetness, tyres);

  it('is nothing for slicks on a dry track, and a lot for wet tyres', () => {
    expect(['soft', 'medium', 'hard'].map((c) => lossOf(c as LapInput['compound'], 0))).toEqual([
      0, 0, 0,
    ]);
    expect(lossOf('intermediate', 0)).toBeCloseTo(4.5);
    expect(lossOf('wet', 0)).toBeCloseTo(9.05);
  });

  it('has each tyre overtake the one before where the balance says', () => {
    expect(lossOf('intermediate', 0.25)).toBeCloseTo(lossOf('soft', 0.25));
    expect(lossOf('wet', 0.65)).toBeCloseTo(lossOf('intermediate', 0.65));
    const quickest = (wetness: number) =>
      (['soft', 'intermediate', 'wet'] as const).reduce((best, compound) =>
        lossOf(compound, wetness) < lossOf(best, wetness) ? compound : best,
      );
    expect([0, 0.24, 0.26, 0.64, 0.66, 1].map(quickest)).toEqual([
      'soft',
      'soft',
      'intermediate',
      'intermediate',
      'wet',
      'wet',
    ]);
  });

  it('adds the same to a lap whatever the age of the tyres', () => {
    for (const tyreAge of [0, 15]) {
      expect(lap({ tyreAge, wetness: 0.5 }) - lap({ tyreAge })).toBeCloseTo(13.5);
    }
  });
});

describe('isWrongTyreForWet', () => {
  it('is slicks from wet, and intermediates from very wet', () => {
    const isWrong = (compound: LapInput['compound']) =>
      [0, 0.24, 0.25, 0.64, 0.65, 1].map((wetness) => isWrongTyreForWet(compound, wetness, tyres));

    expect(isWrong('hard')).toEqual([false, false, true, true, true, true]);
    expect(isWrong('intermediate')).toEqual([false, false, false, false, true, true]);
    expect(isWrong('wet')).toEqual([false, false, false, false, false, false]);
  });
});

describe('meetsCompoundRule', () => {
  const two = { minimumDryCompounds: 2 };

  it('asks for two different dry compounds', () => {
    expect(meetsCompoundRule(['soft', 'soft'], two)).toBe(false);
    expect(meetsCompoundRule(['soft', 'hard'], two)).toBe(true);
  });

  it('exempts a car on intermediates or full wets, even for one stint', () => {
    expect(meetsCompoundRule(['intermediate'], two)).toBe(true);
    expect(meetsCompoundRule(['wet'], two)).toBe(true);
    expect(meetsCompoundRule(['soft', 'intermediate', 'soft'], { minimumDryCompounds: 3 })).toBe(
      true,
    );
  });
});

describe('stopCostInSeconds', () => {
  it('is the pit loss, plus the out-lap loss where the balance has one', () => {
    expect(stopCostInSeconds({ pitLossInSeconds: 20 }, tyres)).toBe(20);
    expect(stopCostInSeconds({ pitLossInSeconds: 20 }, { outLapLossInSeconds: 0.5 })).toBe(20.5);
  });
});

describe('lapTime', () => {
  it('builds on the reference lap it is given', () => {
    expect(lap({ referenceLapInSeconds: 75 }) - lap()).toBeCloseTo(-15);
  });

  it('is the reference lap for the top pace on fresh softs with no noise', () => {
    expect(lap()).toBe(90);
  });

  it('adds the pace point value for each point of pace below the top', () => {
    expect(lap({ pace: MAX_RATING - 10 })).toBeCloseTo(91);
    expect(lap({ pace: 80 }) - lap({ pace: 81 })).toBeCloseTo(0.1);
  });

  it('adds the compound pace offset on fresh tyres, so softer compounds start faster', () => {
    expect(lap({ compound: 'medium' })).toBeCloseTo(90.5);
    expect(lap({ compound: 'hard' })).toBeCloseTo(91);
  });

  it('adds the noise as it is', () => {
    expect(lap({ noise: -0.3 })).toBeCloseTo(89.7);
  });

  it('slows by the same wear every lap before the cliff', () => {
    for (const step of lapToLap(stint(11))) expect(step).toBeCloseTo(0.1);
  });

  it('slows by the wear plus the drop-off every lap past the cliff', () => {
    expect(lap({ tyreAge: 15 })).toBeCloseTo(90 + 0.1 * 15 + 1 * 5);
    for (const step of lapToLap(stint(20)).slice(10)) expect(step).toBeCloseTo(1.1);
  });

  it('never gets faster as the tyres age', () => {
    for (const compound of ['soft', 'medium', 'hard'] as const) {
      for (const step of lapToLap(stint(60, { compound }))) expect(step).toBeGreaterThanOrEqual(0);
    }
  });

  it('lets a harder compound overtake a softer one once both have worn', () => {
    expect(lap({ compound: 'soft', tyreAge: 15 })).toBeGreaterThan(
      lap({ compound: 'medium', tyreAge: 15 }),
    );
    expect(lap({ compound: 'medium', tyreAge: 30 })).toBeGreaterThan(
      lap({ compound: 'hard', tyreAge: 30 }),
    );
  });

  it('wears tyres faster and reaches the cliff sooner at a circuit harder on tyres', () => {
    /* At stress 4 the wear doubles, so the soft's cliff of 10 worn laps comes at tyre age 5. */
    const harsh = { circuitWearMultiplier: wearMultiplier({ tyreStress: 4 }, tyres) };
    expect(lap({ ...harsh, tyreAge: 4 })).toBeCloseTo(90 + 0.1 * 8);
    expect(lap({ ...harsh, tyreAge: 6 })).toBeCloseTo(90 + 0.1 * 12 + 1 * 2);
    expect(lap({ ...harsh, tyreAge: 6 })).toBeGreaterThan(lap({ tyreAge: 6 }));
  });
});

describe('wearMultiplier', () => {
  it('is 1 at the reference stress', () => {
    expect(wearMultiplier({ tyreStress: 3 }, tyres)).toBe(1);
  });

  it('multiplies by the factor for each step above it and divides for each step below', () => {
    expect([1, 2, 3, 4, 5].map((tyreStress) => wearMultiplier({ tyreStress }, tyres))).toEqual([
      0.25, 0.5, 1, 2, 4,
    ]);
  });

  it('leaves the lap time out at a share of 0', () => {
    expect(wearMultiplier({ tyreStress: 4, referenceLapInSeconds: 108 }, tyres)).toBe(2);
    expect(wearMultiplier({ tyreStress: 4, referenceLapInSeconds: 72 }, tyres)).toBe(2);
  });

  it('wears tyres more on a longer lap and less on a shorter one, by the share', () => {
    /* Against the reference lap of 90 s, 108 s is 20% longer and 72 s is 20% shorter. */
    const wearAt = (lapTimeWearShare: number, referenceLapInSeconds: number) =>
      wearMultiplier({ tyreStress: 4, referenceLapInSeconds }, { ...tyres, lapTimeWearShare });

    expect(wearAt(1, 108)).toBeCloseTo(2 * 1.2);
    expect(wearAt(1, 72)).toBeCloseTo(2 * 0.8);
    expect(wearAt(0.5, 108)).toBeCloseTo(2 * 1.1);
  });

  it('goes by the tyre stress alone on the reference lap, or at a circuit without one', () => {
    const fullShare = { ...tyres, lapTimeWearShare: 1 };
    expect(wearMultiplier({ tyreStress: 4, referenceLapInSeconds: 90 }, fullShare)).toBe(2);
    expect(wearMultiplier({ tyreStress: 4 }, fullShare)).toBe(2);
  });
});

/* Round values, so every cliff can be worked out by hand: softs reach theirs at 10 worn laps. */
const cliffTyres: TyreBalance = {
  ...fakeBalance.tyres,
  referenceLapInSeconds: 90,
  stressWearFactor: 2,
  lapTimeWearShare: 0,
  compounds: {
    ...fakeBalance.tyres.compounds,
    soft: { ...fakeBalance.tyres.compounds.soft, cliffLap: 10 },
    medium: { ...fakeBalance.tyres.compounds.medium, cliffLap: 20 },
    hard: { ...fakeBalance.tyres.compounds.hard, cliffLap: 30 },
  },
};
const cliffCircuit = { tyreStress: 3 };

type CliffCar = Pick<CarState, 'startingCompound' | 'stopsMade' | 'tyreAge' | 'retiredOnLap'>;
const onSofts = (tyreAge: number): CliffCar => ({
  startingCompound: 'soft',
  stopsMade: [],
  tyreAge,
  retiredOnLap: null,
});

describe('lastLapBeforeCliff', () => {
  it('is the last lap the set starts before its cliff, wherever the race is', () => {
    /* Age 10 at the start of lap 11 keeps that lap before the cliff; lap 12 starts past it. */
    expect(lastLapBeforeCliff(onSofts(0), 0, cliffCircuit, cliffTyres)).toBe(11);
    expect(lastLapBeforeCliff(onSofts(5), 5, cliffCircuit, cliffTyres)).toBe(11);
    expect(lastLapBeforeCliff(onSofts(14), 14, cliffCircuit, cliffTyres)).toBe(11);
  });

  it('counts from the lap the set went on, on the compound of the latest stop', () => {
    const car: CliffCar = {
      startingCompound: 'soft',
      stopsMade: [{ lap: 11, compound: 'medium' }],
      tyreAge: 3,
      retiredOnLap: null,
    };
    expect(lastLapBeforeCliff(car, 14, cliffCircuit, cliffTyres)).toBe(32);
  });

  it('brings the cliff sooner at a circuit harder on tyres, and later at a softer one', () => {
    expect(lastLapBeforeCliff(onSofts(0), 0, { tyreStress: 4 }, cliffTyres)).toBe(6);
    expect(lastLapBeforeCliff(onSofts(0), 0, { tyreStress: 2 }, cliffTyres)).toBe(21);
  });

  it('brings the cliff sooner on a longer lap once lap time counts', () => {
    /* A lap twice the reference one wears softs twice as fast: they reach 10 worn laps at age 5. */
    const longLap = { ...cliffCircuit, referenceLapInSeconds: 180 };
    const fullShare = { ...cliffTyres, lapTimeWearShare: 1 };
    expect(lastLapBeforeCliff(onSofts(0), 0, longLap, fullShare)).toBe(6);
    expect(lastLapBeforeCliff(onSofts(0), 0, longLap, cliffTyres)).toBe(11);
  });

  it('has no cliff for a car that has retired', () => {
    expect(
      lastLapBeforeCliff({ ...onSofts(3), retiredOnLap: 4 }, 3, cliffCircuit, cliffTyres),
    ).toBeNull();
  });
});

describe('tyreEstimates', () => {
  const circuit = { tyreStress: 3, referenceLapInSeconds: 75 };

  it("gives each compound's first lap at the car's pace, its wear and its cliff, softest first", () => {
    /* 10 points short of the top pace cost 1 s a lap. */
    const [soft, medium, hard, ...others] = tyreEstimates(MAX_RATING - 10, circuit, tyres, 0);

    expect(others).toEqual([]);
    expect([soft, medium, hard].map((estimate) => estimate?.compound)).toEqual([
      'soft',
      'medium',
      'hard',
    ]);
    expect(soft?.newTyreLapInSeconds).toBeCloseTo(76);
    expect(medium?.newTyreLapInSeconds).toBeCloseTo(76.5);
    expect(hard?.newTyreLapInSeconds).toBeCloseTo(77);
    expect([soft, medium, hard].map((estimate) => estimate?.wearInSecondsPerLap)).toEqual([
      0.1, 0.05, 0.02,
    ]);
    expect([soft, medium, hard].map((estimate) => estimate?.lapsBeforeCliff)).toEqual([11, 21, 41]);
  });

  it('wears faster and reaches the cliff sooner at a circuit harder on tyres', () => {
    const [soft] = tyreEstimates(MAX_RATING, { ...circuit, tyreStress: 4 }, tyres, 0);

    expect(soft?.newTyreLapInSeconds).toBeCloseTo(75);
    expect(soft?.wearInSecondsPerLap).toBeCloseTo(0.2);
    expect(soft?.lapsBeforeCliff).toBe(6);
  });

  it('has intermediates and full wets too on a track that is not dry, each slowed as it slows them', () => {
    const estimatesAt = (wetness: number) => tyreEstimates(MAX_RATING, circuit, tyres, wetness);
    const dry = estimatesAt(0);
    const wet = estimatesAt(0.5);

    expect(wet.map(({ compound }) => compound)).toEqual([
      'soft',
      'medium',
      'hard',
      'intermediate',
      'wet',
    ]);
    const [soft] = wet;
    expect((soft?.newTyreLapInSeconds ?? 0) - (dry[0]?.newTyreLapInSeconds ?? 0)).toBeCloseTo(
      wetTrackLossInSeconds('soft', 0.5, tyres),
    );
    expect(soft?.wearInSecondsPerLap).toBe(dry[0]?.wearInSecondsPerLap);
  });

  it('wears faster and reaches the cliff sooner on a longer lap once lap time counts', () => {
    const [soft] = tyreEstimates(
      MAX_RATING,
      { tyreStress: 3, referenceLapInSeconds: 180 },
      { ...tyres, lapTimeWearShare: 1 },
      0,
    );

    expect(soft?.newTyreLapInSeconds).toBeCloseTo(180);
    expect(soft?.wearInSecondsPerLap).toBeCloseTo(0.2);
    expect(soft?.lapsBeforeCliff).toBe(6);
  });

  it('matches the lap times of a stint: the same step every lap, until the laps before the cliff', () => {
    const [soft] = tyreEstimates(MAX_RATING, { tyreStress: 3 }, tyres, 0);
    if (!soft) throw new Error('No estimate for softs');
    const steps = lapToLap(stint(soft.lapsBeforeCliff + 1));

    expect(soft.newTyreLapInSeconds).toBe(lap());
    for (const step of steps.slice(0, -1)) expect(step).toBeCloseTo(soft.wearInSecondsPerLap);
    expect(steps.at(-1)).toBeGreaterThan(soft.wearInSecondsPerLap + 0.5);
  });
});

describe('circuitLapValues', () => {
  it("takes the circuit's own reference lap", () => {
    const circuit = { tyreStress: 3, referenceLapInSeconds: 75 };
    expect(circuitLapValues(circuit, tyres).referenceLapInSeconds).toBe(75);
  });

  it("falls back to the balance's one for a circuit without one", () => {
    expect(circuitLapValues({ tyreStress: 3 }, tyres).referenceLapInSeconds).toBe(90);
  });
});

describe('compoundsUsed', () => {
  it('lists the starting compound and each stop’s, once each', () => {
    expect(
      compoundsUsed({
        startingCompound: 'soft',
        stopsMade: [
          { lap: 10, compound: 'medium' },
          { lap: 20, compound: 'soft' },
        ],
      }),
    ).toEqual(['soft', 'medium']);
    expect(compoundsUsed({ startingCompound: null, stopsMade: [] })).toEqual([]);
  });
});

describe('wetTyreFor', () => {
  it('is none where slicks are quickest, then intermediates, then full wets', () => {
    const { wetFrom, veryWetFrom } = tyres.wetTrack;

    expect(wetTyreFor(0, tyres)).toBeNull();
    expect(wetTyreFor(wetFrom - 0.01, tyres)).toBeNull();
    expect(wetTyreFor(wetFrom, tyres)).toBe('intermediate');
    expect(wetTyreFor(veryWetFrom, tyres)).toBe('wet');
  });
});

describe('isChangeForWeather', () => {
  it('is any change to or from a wet tyre, but not one between slicks or for the same tyre', () => {
    expect(isChangeForWeather('soft', 'intermediate')).toBe(true);
    expect(isChangeForWeather('wet', 'intermediate')).toBe(true);
    expect(isChangeForWeather('intermediate', 'hard')).toBe(true);
    expect(isChangeForWeather('soft', 'hard')).toBe(false);
    expect(isChangeForWeather('intermediate', 'intermediate')).toBe(false);
  });
});
