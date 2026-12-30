import { describe, expect, it } from 'vitest';
import { fakeSafetyCarRaceLaps } from '../../testing/fakeSafetyCarRaceLaps';
import { raceTimelineOf } from './raceTimeline';
import { isTeamsChoice, withTeamStop } from './teamStops';

const timeline = raceTimelineOf(fakeSafetyCarRaceLaps);
const [ana, bea] = timeline.cars;
if (!ana || !bea) throw new Error('The fake race has two cars');

describe('withTeamStop', () => {
  const stopsAt = (lapsCompleted: number, raceTimeInSeconds: number) =>
    withTeamStop(timeline, { car: bea, lapsCompleted }, raceTimeInSeconds)?.plannedStops;

  it("has the team's stop as soon as the safety car is out, and the plan as it was before", () => {
    expect(stopsAt(1, 149)).toEqual([{ lap: 5, compound: 'hard' }]);
    expect(stopsAt(1, 150)).toEqual([{ lap: 2, compound: 'hard' }]);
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

    expect(withTeamStop(timeline, { car: boxingNow, lapsCompleted: 0 }, 150)?.plannedStops).toEqual(
      [
        { lap: 1, compound: 'medium' },
        { lap: 2, compound: 'hard' },
      ],
    );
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
      withTeamStop(timeline, { car: stayingOut, lapsCompleted: 1 }, 150)?.plannedStops,
    ).toEqual([{ lap: 5, compound: 'hard' }]);
  });

  it('leaves a car whose team keeps it out with its plan', () => {
    expect(withTeamStop(timeline, { car: ana, lapsCompleted: 1 }, 150)).toEqual(ana.lapStates[1]);
    expect(stopsAt(2, 240)).toEqual([]);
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

  it('is none without a safety car', () => {
    expect(isTeamsChoice(timeline, bea, [], { lap: 2, raceTimeInSeconds: 140 })).toBe(false);
  });
});
