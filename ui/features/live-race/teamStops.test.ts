import { describe, expect, it } from 'vitest';
import { fakeSafetyCarRaceLaps } from '../../testing/fakeSafetyCarRaceLaps';
import { raceTimelineOf } from './raceTimeline';
import { isTeamStop, withTeamStop } from './teamStops';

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

  it('leaves a car whose team keeps it out as it was', () => {
    expect(withTeamStop(timeline, { car: ana, lapsCompleted: 1 }, 150)).toBe(ana.lapStates[1]);
    expect(stopsAt(2, 240)).toEqual([]);
  });
});

describe('isTeamStop', () => {
  const isTeams = (lap: number, calls: Parameters<typeof isTeamStop>[2] = []) =>
    isTeamStop(timeline, bea, calls, { lap, raceTimeInSeconds: 160 });

  it('is one neither planned before the safety car came out nor called by the player', () => {
    expect(isTeams(2)).toBe(true);
    expect(isTeams(5)).toBe(false);
    expect(isTeams(2, [{ lap: 2, boxFor: 'medium' }])).toBe(false);
  });

  it('is none without a safety car', () => {
    expect(isTeamStop(timeline, bea, [], { lap: 2, raceTimeInSeconds: 140 })).toBe(false);
  });
});
