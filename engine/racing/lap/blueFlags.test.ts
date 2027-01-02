import { beforeEach, describe, expect, it, vi } from 'vitest';
import { circuit, oneCompound, setupOf, workingCopyOf } from '../../testing/fakeRace';
import type { RaceBalance } from '../balance';
import { createRace } from '../createRace';
import { lapNoiseDeviationInSeconds } from '../raceNoise';
import type { BlueFlag, PlannedStop } from '../schema';
import { circuitLapValues } from '../strategy/tyres';
import { blueFlagsBeforeCall, waveBlueFlags } from './blueFlags';
import type { LapRun, WorkingRace } from './lapRun';

vi.mock('../raceNoise');

beforeEach(() => {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
});

const LAP = 6;
const longCircuit = { ...circuit, laps: 20 };
const withBlueFlags = (blueFlags: Partial<RaceBalance['blueFlags']> = {}): RaceBalance => ({
  ...oneCompound,
  blueFlags: {
    lappedCarLossInSeconds: 0.5,
    lappingCarLossInSeconds: 0.1,
    lossVariationInSeconds: 0,
    ...blueFlags,
  },
  overtaking: {
    ...oneCompound.overtaking,
    battles: {
      towInSeconds: 0,
      dirtyAirInSecondsPerLap: 0,
      fightLossInSeconds: 0,
      deniedMovesPerPass: 0,
      passAnywhereAdvantageInSeconds: 2.5,
    },
  },
});

interface LappedCar {
  /* How far behind a the car starts lap 6, and how long its lap takes. */
  readonly behindInSeconds: number;
  readonly lapInSeconds: number;
}

/*
 * Two cars about to run lap 6: a, 90 s a lap, starts it at 450 s, lap 7 at 540 s and lap 8 at 630 s.
 * b is well behind.
 */
function lapOf(
  { behindInSeconds, lapInSeconds }: LappedCar,
  {
    stops = [],
    blueFlags = [],
    laps = longCircuit.laps,
  }: {
    readonly stops?: readonly PlannedStop[];
    readonly blueFlags?: readonly BlueFlag[];
    readonly laps?: number;
  } = {},
): { race: WorkingRace; a: LapRun; b: LapRun } {
  const race: WorkingRace = {
    ...workingCopyOf(createRace(setupOf({ paces: [99, 99], circuit: { ...longCircuit, laps } }))),
    lapsCompleted: LAP - 1,
    blueFlags,
  };
  const runOf = (index: number, startInSeconds: number, ownLapInSeconds: number): LapRun => {
    const car = race.cars[index];
    if (!car) throw new Error(`No car ${index}`);
    Object.assign(car, { raceTimeInSeconds: startInSeconds, lapsCompleted: LAP - 1 });
    return {
      car,
      startInSeconds,
      cleanAirFinishInSeconds: startInSeconds + ownLapInSeconds,
      finishInSeconds: startInSeconds + ownLapInSeconds,
      lapWithoutNoiseInSeconds: ownLapInSeconds,
      pitting: false,
      outLapLossInSeconds: 0,
      pitLossInSeconds: 0,
      plannedStops: car.plannedStops,
      damage: null,
    };
  };
  if (race.cars[0]) race.cars[0].plannedStops = stops;
  return { race, a: runOf(0, 450, 90), b: runOf(1, 450 + behindInSeconds, lapInSeconds) };
}

const wave = ({ race, a, b }: ReturnType<typeof lapOf>, balance = withBlueFlags()) => {
  waveBlueFlags(race, LAP, [a, b], circuitLapValues(race.circuit, balance.tyres), balance);
  return { flags: race.blueFlags, lostByA: a.blueFlagLosses, lostByB: b.blueFlagLosses };
};

/* b lapped by a on its lap 5, which a met it on as it ran its own lap 6. */
const flagOnLap5: BlueFlag = {
  lappedDriverId: 'b',
  lappingDriverId: 'a',
  lap: 5,
  lapsAhead: 1,
  at: 0.4,
  timeInSeconds: 480,
  lappedCarLostTimeInSeconds: 0.5,
  lappingCarLostTimeInSeconds: 0.1,
};

/* a starts lap 7 5 s after b starts lap 6, and ends it 2 s before b ends its own. */
const aboutToBeLapped: LappedCar = { behindInSeconds: 85, lapInSeconds: 97 };
/* b starts lap 6 1 s after a starts lap 7, and would end it 1 s earlier. */
const quickerThanTheLeader: LappedCar = { behindInSeconds: 91, lapInSeconds: 88 };

describe('waveBlueFlags', () => {
  it('has a lapped car lose time where the other reaches it', () => {
    const { flags, lostByA, lostByB } = wave(lapOf(aboutToBeLapped));

    expect(flags).toEqual([
      {
        lappedDriverId: 'b',
        lappingDriverId: 'a',
        lap: 6,
        lapsAhead: 1,
        at: expect.closeTo(5 / 7),
        timeInSeconds: expect.closeTo(535 + (97 * 5) / 7),
        lappedCarLostTimeInSeconds: 0.5,
        lappingCarLostTimeInSeconds: 0.1,
      },
    ]);
    expect(lostByB).toEqual([{ at: expect.closeTo(5 / 7), lostTimeInSeconds: 0.5 }]);
    expect(lostByA).toBeUndefined();
  });

  it('has the lapping car lose its time at the same point, on its own later lap', () => {
    const { lostByA } = wave(
      lapOf({ behindInSeconds: 95, lapInSeconds: 92 }, { blueFlags: [flagOnLap5] }),
    );

    expect(lostByA).toEqual([{ at: 0.4, lostTimeInSeconds: 0.1 }]);
  });

  it('counts the laps when a car is lapped again', () => {
    /* a starts lap 8 at 630 s, 5 s after b starts lap 6, and ends it at 720 s. */
    expect(wave(lapOf({ behindInSeconds: 175, lapInSeconds: 97 })).flags).toMatchObject([
      { lap: 6, lapsAhead: 2 },
    ]);
  });

  it('takes a car close behind at the end of the lap as having reached the other', () => {
    expect(wave(lapOf({ behindInSeconds: 85, lapInSeconds: 94.5 })).flags).toMatchObject([
      { at: 1 },
    ]);
    expect(wave(lapOf({ behindInSeconds: 85, lapInSeconds: 93 })).flags).toEqual([]);
  });

  it('does not depend on a stop of the lapped car at the end of the lap', () => {
    const lap = lapOf({ behindInSeconds: 85, lapInSeconds: 93 });
    Object.assign(lap.b, {
      pitting: true,
      pitLossInSeconds: 20,
      cleanAirFinishInSeconds: lap.b.cleanAirFinishInSeconds + 20,
    });

    expect(wave(lap).flags).toEqual([]);
  });

  it('has none for a lap the other car does not run', () => {
    expect(wave(lapOf(aboutToBeLapped, { laps: LAP })).flags).toEqual([]);
  });

  it('draws each loss within its variation, the same every time', () => {
    const balance = withBlueFlags({ lossVariationInSeconds: 0.05 });
    const [flag] = wave(lapOf(aboutToBeLapped), balance).flags;

    expect(Math.abs((flag?.lappedCarLostTimeInSeconds ?? 0) - 0.5)).toBeLessThanOrEqual(0.05);
    expect(Math.abs((flag?.lappingCarLostTimeInSeconds ?? 0) - 0.1)).toBeLessThanOrEqual(0.05);
    expect(flag?.lappedCarLostTimeInSeconds).not.toBe(0.5);
    expect(wave(lapOf(aboutToBeLapped), balance).flags).toEqual([flag]);
  });

  it('varies a loss of 0 too, but never has a car gain time', () => {
    const balance = withBlueFlags({ lappingCarLossInSeconds: 0, lossVariationInSeconds: 0.1 });
    const losses = Array.from({ length: 50 }, (_, seed) => {
      const lap = lapOf(aboutToBeLapped);
      return (
        wave({ ...lap, race: { ...lap.race, seed } }, balance).flags[0]
          ?.lappingCarLostTimeInSeconds ?? NaN
      );
    });

    expect(Math.min(...losses)).toBe(0);
    expect(Math.max(...losses)).toBeGreaterThan(0.05);
    expect(Math.max(...losses)).toBeLessThanOrEqual(0.1);
  });

  it('does nothing when a lapped car loses no time', () => {
    const { flags, lostByA, lostByB } = wave(
      lapOf(quickerThanTheLeader, { blueFlags: [flagOnLap5] }),
      withBlueFlags({ lappedCarLossInSeconds: 0 }),
    );

    expect(flags).toEqual([flagOnLap5]);
    expect([lostByA, lostByB]).toEqual([undefined, undefined]);
  });

  describe('for a car that has let the other by', () => {
    const letByBefore = { ...flagOnLap5, lap: 4 };

    it('has no second flag while the two are still close', () => {
      /* a starts lap 7 2 s after b starts lap 6. */
      const { flags, lostByB } = wave(
        lapOf({ behindInSeconds: 88, lapInSeconds: 97 }, { blueFlags: [letByBefore] }),
      );

      expect(flags).toEqual([letByBefore]);
      expect(lostByB).toBeUndefined();
    });

    it('has one again once it has been well back in front', () => {
      const { flags } = wave(lapOf(aboutToBeLapped, { blueFlags: [letByBefore] }));

      expect(flags).toMatchObject([{ lap: 6 }]);
    });
  });

  describe('for a car just behind the one that lapped it', () => {
    it('stays behind it', () => {
      /* a ends lap 7 at 630 s, so b cannot end lap 6 at 629 s. */
      const { flags, lostByB } = wave(lapOf(quickerThanTheLeader));

      expect(flags).toEqual([]);
      expect(lostByB).toEqual([
        { at: expect.closeTo(0.5), lostTimeInSeconds: expect.closeTo(1.3) },
      ]);
    });

    it('goes past when it is quick enough to pass anywhere', () => {
      expect(wave(lapOf({ behindInSeconds: 91, lapInSeconds: 87.5 })).lostByB).toBeUndefined();
    });

    it('goes past when the other stops', () => {
      const stops = [{ lap: LAP + 1, compound: 'hard' as const }];

      expect(wave(lapOf(quickerThanTheLeader, { stops })).lostByB).toBeUndefined();
    });
  });
});

describe('blueFlagsBeforeCall', () => {
  it('leaves out the flags of the lap that come after the call', () => {
    const before = { ...flagOnLap5, lap: 6, timeInSeconds: 600 };
    const after = { ...flagOnLap5, lap: 6, timeInSeconds: 610 };

    expect(blueFlagsBeforeCall([flagOnLap5, before, after], 6, 605)).toEqual([flagOnLap5, before]);
  });
});
