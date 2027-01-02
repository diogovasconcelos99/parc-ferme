import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CarState } from '../../../../engine';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import { fakeRedFlagRaceLaps } from '../../../testing/fakeRedFlagRaceLaps';
import { damageAt, damageToAnswerAt } from '../timeline/damage';
import { raceTimelineOf } from '../timeline/raceTimeline';
import { isTeamsChoice, lapBeforePenalty, playerCarAt } from './teamStops';

vi.mock('../timeline/damage');

const timeline = raceTimelineOf(fakeSafetyCarRaceLaps);
const [ana, bea] = timeline.cars;
if (!ana || !bea) throw new Error('The fake race has two cars');

const racingAt = (raceTimeInSeconds: number) => ({ raceTimeInSeconds, started: true });

/* A car has the damage it last crossed the line with, unless a test does it more. */
beforeEach(() => {
  vi.mocked(damageToAnswerAt).mockReturnValue(undefined);
  vi.mocked(damageAt).mockImplementation(
    (_timeline, { car, lapsCompleted }) => car.lapStates[lapsCompleted]?.damage ?? null,
  );
});

describe('playerCarAt', () => {
  const stopsAt = (lapsCompleted: number, raceTimeInSeconds: number) =>
    playerCarAt(timeline, { car: bea, lapsCompleted }, racingAt(raceTimeInSeconds))?.plannedStops;

  it("has the team's stop as soon as the safety car is out, and the plan as it was before", () => {
    expect(stopsAt(1, 149)).toEqual([{ lap: 5, compound: 'hard' }]);
    expect(stopsAt(1, 150)).toEqual([{ lap: 2, compound: 'hard' }]);
  });

  it('keeps the plan for a car already on the next lap when the safety car is still to come out', () => {
    const [period] = timeline.safetyCarPeriods;
    if (!period) throw new Error('The fake race has a safety car');
    const planned = [{ lap: 5, compound: 'hard' }] as const;
    const answer = [{ lap: 3, compound: 'medium' }] as const;
    /* Called on lap 2, after Bea has started lap 3, the lap her team weighs a stop on. */
    const calledLate = {
      ...timeline,
      safetyCarPeriods: [
        { ...period, calledAtInSeconds: 235, firstPitEntryLaps: { ana: 3, bea: 3 } },
      ],
    };
    const lapStates = bea.lapStates.map((state, lap) => ({
      ...state,
      stopsMade: lap < 3 ? [] : answer,
      plannedStops: lap === 2 ? answer : lap < 2 ? planned : [],
      ...(lap === 2 && { stopsBeforeSafetyCar: planned }),
    }));
    const stopsWhen = (seconds: number) =>
      playerCarAt(calledLate, { car: { ...bea, lapStates }, lapsCompleted: 2 }, racingAt(seconds))
        ?.plannedStops;

    expect(stopsWhen(232)).toEqual(planned);
    expect(stopsWhen(235)).toEqual(answer);
  });

  it('has the plan from before the race on the grid, as the forecast is not out yet', () => {
    const onGrid = [{ lap: 4, compound: 'medium' }] as const;
    const withForecast = { ...timeline, forecastPlan: { onGrid, before: onGrid, after: [] } };
    const stopsWhen = (shown: typeof timeline, started: boolean) =>
      playerCarAt(shown, { car: bea, lapsCompleted: 0 }, { raceTimeInSeconds: 0, started })
        ?.plannedStops;

    expect(stopsWhen(withForecast, false)).toEqual(onGrid);
    expect(stopsWhen(withForecast, true)).toEqual([{ lap: 5, compound: 'hard' }]);
    expect(stopsWhen(timeline, false)).toEqual([{ lap: 5, compound: 'hard' }]);
  });

  it('has a stop the team makes on the next lap, for a car past the pit entry', () => {
    expect(stopsAt(0, 150)).toEqual([{ lap: 2, compound: 'hard' }]);
  });

  it('has a stop the team makes on the lap after one the car is already making', () => {
    const boxingNow = {
      ...bea,
      lapStates: bea.lapStates.map((state, lap) =>
        lap === 0 ? { ...state, plannedStops: [{ lap: 1, compound: 'medium' as const }] } : state,
      ),
    };

    expect(
      playerCarAt(timeline, { car: boxingNow, lapsCompleted: 0 }, racingAt(150))?.plannedStops,
    ).toEqual([
      { lap: 1, compound: 'medium' },
      { lap: 2, compound: 'hard' },
    ]);
  });

  it('takes out a stop planned for the lap that the player has called off', () => {
    const stayingOut = {
      ...bea,
      lapStates: bea.lapStates.map((state, lap) => ({
        ...state,
        stopsMade: [],
        plannedStops: [{ lap: lap < 2 ? 2 : 5, compound: 'hard' as const }],
      })),
    };

    expect(
      playerCarAt(timeline, { car: stayingOut, lapsCompleted: 1 }, racingAt(150))?.plannedStops,
    ).toEqual([{ lap: 5, compound: 'hard' }]);
  });

  it('leaves a car whose team keeps it out with its plan', () => {
    expect(playerCarAt(timeline, { car: ana, lapsCompleted: 1 }, racingAt(150))).toEqual(
      ana.lapStates[1],
    );
    expect(stopsAt(2, 240)).toEqual([]);
  });

  describe('with damage done on the lap', () => {
    const bentWing = {
      permanentInSecondsPerLap: 0,
      frontWingInSecondsPerLap: 0.6,
      blownTyreInSecondsPerLap: 0,
    };
    const later = { lap: 5, compound: 'medium' } as const;
    /* Bea on lap 1, which she planned no stop on, and what the race has of her after it. */
    const beaHitOnLap1 = (afterLap: Partial<CarState>, raceTimeInSeconds = 50) => {
      vi.mocked(damageAt).mockReturnValue(bentWing);
      const lapStates = bea.lapStates.map((state, lap) =>
        lap === 1 ? { ...state, ...afterLap } : state,
      );
      return { car: { ...bea, lapStates }, lapsCompleted: 0, raceTimeInSeconds };
    };

    it('has it, and the stop its team makes for it on the lap', () => {
      const { car, lapsCompleted, raceTimeInSeconds } = beaHitOnLap1({
        stopsMade: [{ lap: 1, compound: 'hard' }],
        plannedStops: [later],
      });

      expect(
        playerCarAt(timeline, { car, lapsCompleted }, racingAt(raceTimeInSeconds)),
      ).toMatchObject({
        damage: bentWing,
        stopsMade: [],
        plannedStops: [{ lap: 1, compound: 'hard' }, later],
      });
    });

    it('keeps the plan it had while the answer to a safety car still to come would show', () => {
      const { car, lapsCompleted } = beaHitOnLap1({ plannedStops: [later] });
      const [period] = timeline.safetyCarPeriods;
      if (!period) throw new Error('The fake race has a safety car');
      const calledOnLap1 = {
        ...timeline,
        safetyCarPeriods: [{ ...period, calledOnLap: 1, calledAtInSeconds: 60 }],
      };

      expect(playerCarAt(calledOnLap1, { car, lapsCompleted }, racingAt(50))).toMatchObject({
        damage: bentWing,
        plannedStops: bea.lapStates[0]?.plannedStops,
      });
    });

    it('keeps a stop brought forward for a penalty where it was, until the penalty is given', () => {
      const stopForPenalty = { lap: 3, plannedForLap: 5 };
      const { car, lapsCompleted } = beaHitOnLap1({
        plannedStops: [{ lap: 3, compound: 'medium' }],
        stopForPenalty,
      });

      const beaOnLap1 = playerCarAt(timeline, { car, lapsCompleted }, racingAt(50));
      expect(beaOnLap1?.plannedStops).toEqual([later]);
      expect(beaOnLap1?.stopForPenalty).toBeUndefined();
      /* Over the line the penalty is given, and the stop stays brought forward from then on. */
      const lapStates = car.lapStates.map((state, lap) =>
        lap === 2
          ? { ...state, stopsMade: [], plannedStops: [{ ...later, lap: 3 }], stopForPenalty }
          : state,
      );
      expect(
        playerCarAt(timeline, { car: { ...car, lapStates }, lapsCompleted: 1 }, racingAt(120))
          ?.plannedStops,
      ).toEqual([{ ...later, lap: 3 }]);
    });

    it('has only the damage on a lap the car does not complete', () => {
      const { car, lapsCompleted } = beaHitOnLap1({});
      const retiring = { ...car, lapStates: car.lapStates.slice(0, 1) };

      expect(playerCarAt(timeline, { car: retiring, lapsCompleted }, racingAt(50))).toEqual({
        ...bea.lapStates[0],
        damage: bentWing,
      });
    });
  });
});

describe('lapBeforePenalty', () => {
  const lapOf = (changes: Partial<CarState>) => {
    const [grid] = bea.lapStates;
    if (!grid) throw new Error('The fake race has a grid');
    return lapBeforePenalty({ ...grid, plannedStops: [{ lap: 3, compound: 'hard' }], ...changes });
  };

  it('is the lap the next stop was brought forward from, while that is still the plan', () => {
    const stopForPenalty = { lap: 3, plannedForLap: 5 };

    expect(lapOf({ stopForPenalty })).toBe(5);
    expect(lapOf({})).toBeNull();
    expect(lapOf({ stopForPenalty, plannedStops: [{ lap: 4, compound: 'hard' }] })).toBeNull();
  });
});

describe('isTeamsChoice', () => {
  const isTeams = (
    lap: number,
    {
      calls = [],
      car = bea,
    }: { calls?: Parameters<typeof isTeamsChoice>[2]; car?: typeof bea } = {},
  ) => isTeamsChoice(timeline, car, calls, { lap, raceTimeInSeconds: 160 });

  it('is a stop, or none, on the lap the team weighs one on', () => {
    expect(isTeams(2)).toBe(true);
    expect(isTeams(3, { car: ana })).toBe(true);
    expect(isTeams(3)).toBe(false);
  });

  it('is none the player has made a call for, or had planned before', () => {
    const planned = {
      ...bea,
      lapStates: bea.lapStates.map((state) => ({
        ...state,
        plannedStops: [{ lap: 2, compound: 'hard' as const }],
      })),
    };

    expect(isTeams(2, { calls: [{ lap: 2, boxFor: 'medium', safetyCarCalledOnLap: 2 }] })).toBe(
      false,
    );
    expect(isTeams(2, { car: planned })).toBe(false);
  });

  it('is a stop, or none, on the lap contact damages the car', () => {
    vi.mocked(damageToAnswerAt).mockReturnValue({} as ReturnType<typeof damageToAnswerAt>);
    const isTeamsOnLap1 = (calls: Parameters<typeof isTeamsChoice>[2] = [], car = bea) =>
      isTeamsChoice(timeline, car, calls, { lap: 1, raceTimeInSeconds: 50 });
    const stoppingOnLap1 = {
      ...bea,
      lapStates: bea.lapStates.map((state) => ({
        ...state,
        plannedStops: [{ lap: 1, compound: 'hard' as const }],
      })),
    };

    expect(isTeamsOnLap1()).toBe(true);
    expect(damageToAnswerAt).toHaveBeenCalledWith(timeline, 'bea', 1, 50);
    expect(isTeamsOnLap1([{ lap: 1, boxFor: 'medium', safetyCarCalledOnLap: null }])).toBe(false);
    expect(isTeamsOnLap1([], stoppingOnLap1)).toBe(false);
  });

  it('is what it does on a lap it would box on for the weather, until the player makes a call', () => {
    const weatherCall = {
      lap: 1,
      from: 'soft',
      compound: 'intermediate',
      timeInSeconds: 2,
      isAsked: true,
    } as const;
    const isTeamsOn = (lap: number, calls: Parameters<typeof isTeamsChoice>[2] = []) =>
      isTeamsChoice({ ...timeline, weatherCalls: [weatherCall] }, bea, calls, {
        lap,
        raceTimeInSeconds: 50,
      });

    expect([isTeamsOn(1), isTeamsOn(2)]).toEqual([true, false]);
    expect(isTeamsOn(1, [{ lap: 1, boxFor: null, safetyCarCalledOnLap: null }])).toBe(false);
  });

  it('is none without a safety car', () => {
    expect(isTeamsChoice(timeline, bea, [], { lap: 2, raceTimeInSeconds: 140 })).toBe(false);
  });
});

describe('playerCarAt with a red flag', () => {
  const stopped = raceTimelineOf(fakeRedFlagRaceLaps);
  const player = stopped.cars.find(({ entry }) => entry.driverId === 'bea');
  if (!player) throw new Error('Bea is in the fake race');
  const carAt = (lapsCompleted: number, raceTimeInSeconds: number) =>
    playerCarAt(stopped, { car: player, lapsCompleted }, racingAt(raceTimeInSeconds));

  it('tells nothing of the new tyres and plan until the restart', () => {
    const old = { stopsMade: [], plannedStops: [{ lap: 3, compound: 'hard' }] };

    expect(carAt(1, 160)).toMatchObject(old);
    expect(carAt(2, 229.9)).toMatchObject(old);
    expect(carAt(2, 230)).toMatchObject({
      stopsMade: [{ lap: 2, compound: 'medium' }],
      plannedStops: [],
    });
  });

  it('drops a stop the race stops before', () => {
    const lapStates = player.lapStates.map((state) => ({
      ...state,
      plannedStops: [{ lap: 2, compound: 'hard' as const }],
    }));
    const stopsAt = (seconds: number) =>
      playerCarAt(stopped, { car: { ...player, lapStates }, lapsCompleted: 1 }, racingAt(seconds))
        ?.plannedStops;

    expect(stopsAt(149)).toHaveLength(1);
    expect(stopsAt(150)).toEqual([]);
  });
});
