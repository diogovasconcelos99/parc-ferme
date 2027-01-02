import { describe, expect, it, vi } from 'vitest';
import {
  balance,
  carOf,
  circuit,
  oneStop,
  order,
  setupOf,
  stepLaps,
  workingCopyOf,
} from '../../testing/fakeRace';
import { createRace } from '../createRace';
import { stepLap } from '../raceState';
import type { CarState, RaceState, Strategy } from '../schema';
import { restartPlanner } from '../strategy/restartPlan';
import { redFlagCallOf, suspendIfStopping } from './redFlagLap';
import type { LapRun } from './lapRun';

/* The plan is tested on its own: here every team restarts on hards, to the flag. */
vi.mock('../strategy/restartPlan');
const ON_HARDS: Strategy = { startingCompound: 'hard', stops: [] };
const planWith = (plan: Strategy) => {
  const planner = vi.fn(() => plan);
  vi.mocked(restartPlanner).mockReturnValue(planner);
  return planner;
};

const gapInSeconds = balance.start.gapInSecondsPerGridSlot;
const damage = {
  permanentInSecondsPerLap: 0.3,
  frontWingInSecondsPerLap: 0.6,
  blownTyreInSecondsPerLap: 5,
};

/* Three cars after three laps, with a red flag called in the third as the leader was on it. */
const flaggedRace = (
  changes: Readonly<Record<string, Partial<CarState>>> = {},
  redFlag = { calledOnLap: 3, calledAtInSeconds: 200 },
): RaceState => {
  const strategies = { a: oneStop(6), b: oneStop(3) };
  const race = stepLaps(createRace(setupOf({ paces: [82, 81, 80], strategies })), 3);
  return {
    ...race,
    redFlag,
    cars: race.cars.map((car) => ({ ...car, ...changes[car.entry.driverId] })),
  };
};
const suspended = (race: RaceState): RaceState => {
  const copy = workingCopyOf(race);
  suspendIfStopping(copy, balance);
  return copy;
};

describe('suspendIfStopping', () => {
  it('lines the cars up in order of arrival, from when the last one was in', () => {
    planWith(ON_HARDS);
    const race = flaggedRace();
    const after = suspended(race);
    const lastInSeconds = race.cars.at(-1)?.raceTimeInSeconds ?? 0;

    expect(order(after)).toEqual(order(race));
    expect(after.cars.map((car) => car.raceTimeInSeconds)).toEqual(
      [0, 1, 2].map((place) => lastInSeconds + place * gapInSeconds),
    );
    expect(after.cars.map((car) => car.gridSlot)).toEqual(race.cars.map((car) => car.gridSlot));
    expect(after.redFlag).toBeUndefined();
    expect(after.redFlags).toEqual([
      {
        calledOnLap: 3,
        calledAtInSeconds: 200,
        stoppedAfterLap: 3,
        restartsAtInSeconds: lastInSeconds,
        arrivalTimesInSeconds: Object.fromEntries(
          race.cars.map((car) => [car.entry.driverId, car.raceTimeInSeconds]),
        ),
      },
    ]);
  });

  it('waits for the end of the lap the leader is on, when it had started one before the crash', () => {
    planWith(ON_HARDS);
    const race = flaggedRace({}, { calledOnLap: 3, calledAtInSeconds: 300 });
    expect(suspended(race)).toEqual(race);

    const next = stepLap(race, balance);
    expect(next.redFlags).toMatchObject([{ calledOnLap: 3, stoppedAfterLap: 4 }]);
    expect(next.lastLapMoves).toEqual([]);
    /* Slowed from the crash on, over what was left of the lap. */
    const leader = race.cars[0] as CarState;
    const atPaceInSeconds = 300 - leader.raceTimeInSeconds;
    const arrival = next.redFlags[0]?.arrivalTimesInSeconds[leader.entry.driverId];
    expect(arrival).toBeCloseTo(300 + (90 - atPaceInSeconds) * 1.3);
  });

  it('sends in a safety car it took over from, which slowed the cars from its own call', () => {
    planWith(ON_HARDS);
    const safetyCar = {
      calledOnLap: 3,
      calledAtInSeconds: 290,
      lastLap: 6,
      firstPitEntryLaps: { a: 4, b: 3, c: 5 },
      joinsOnLap: 6,
    };
    const race = {
      ...flaggedRace({}, { calledOnLap: 3, calledAtInSeconds: 300 }),
      safetyCar,
      safetyCars: [safetyCar],
    };
    const next = stepLap(race, balance);
    const sentIn = { ...safetyCar, lastLap: 4, firstPitEntryLaps: { a: 4, b: 3 } };
    const leader = race.cars[0] as CarState;
    const atPaceInSeconds = 290 - leader.raceTimeInSeconds;

    expect(next.safetyCar).toEqual(sentIn);
    expect(next.safetyCars).toEqual([sentIn]);
    expect(next.redFlags[0]?.arrivalTimesInSeconds[leader.entry.driverId]).toBeCloseTo(
      290 + (90 - atPaceInSeconds) * 1.3,
    );
    expect(stepLap(next, balance).safetyCar).toBeUndefined();
  });

  it('puts a front wing and a blown tyre right, and leaves the floor and a penalty', () => {
    planWith(ON_HARDS);
    const penalty = {
      driverId: 'a',
      givenOnLap: 3,
      sizeInSeconds: 5,
      servedOnLap: null,
    };
    const after = suspended({ ...flaggedRace({ a: { damage } }), penalties: [penalty] });

    expect(carOf(after, 'a').damage).toEqual({
      permanentInSecondsPerLap: 0.3,
      frontWingInSecondsPerLap: 0,
      blownTyreInSecondsPerLap: 0,
    });
    expect(after.penalties).toEqual([penalty]);
  });

  it('puts every car on its new plan, with a change of tyres that is no pit stop', () => {
    const stops = [{ lap: 8, compound: 'soft' as const }];
    const planner = planWith({ startingCompound: 'hard', stops });
    const after = suspended(flaggedRace());

    expect(carOf(after, 'a')).toMatchObject({
      tyreAge: 0,
      plannedStops: stops,
      stopsMade: [{ lap: 3, compound: 'hard', duringSuspension: true }],
    });
    expect(planner).toHaveBeenCalledWith(['medium'], expect.any(Number));
  });

  it('replaces the set of a stop made as the lap ended, which the car never raced on', () => {
    const planner = planWith({ startingCompound: 'soft', stops: [] });
    const race = flaggedRace();
    expect(carOf(race, 'b').stopsMade).toEqual([{ lap: 3, compound: 'hard' }]);

    expect(carOf(suspended(race), 'b').stopsMade).toEqual([{ lap: 3, compound: 'soft' }]);
    expect(planner).toHaveBeenCalledWith(['medium'], expect.any(Number));
  });

  it('puts a player who has chosen on their own plan, and no other car', () => {
    planWith(ON_HARDS);
    const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 7, compound: 'medium' }] };
    const choosing = (calledOnLap: number) => {
      const copy = workingCopyOf(flaggedRace());
      suspendIfStopping(copy, balance, { restartChoice: { driverId: 'a', calledOnLap, plan } });
      return copy;
    };

    const chosen = choosing(3);
    expect(carOf(chosen, 'a')).toMatchObject({
      tyreAge: 0,
      plannedStops: plan.stops,
      stopsMade: [{ lap: 3, compound: 'soft', duringSuspension: true }],
    });
    const byTeams = suspended(flaggedRace());
    expect(carOf(chosen, 'c')).toEqual(carOf(byTeams, 'c'));
    /* A choice made for a red flag called on another lap is not for this one. */
    expect(choosing(2)).toEqual(byTeams);
  });

  it('clears fight-backs, blue flags and stops brought forward, and leaves retired cars be', () => {
    planWith(ON_HARDS);
    const race = flaggedRace({
      a: { stopForPenalty: { lap: 4, plannedForLap: 6 } } as Partial<CarState>,
      c: { retiredOnLap: 3, lapsCompleted: 2 },
    });
    const after = suspended(race);

    expect(carOf(after, 'a').stopForPenalty).toBeUndefined();
    expect(after.blueFlags).toEqual([]);
    expect(carOf(after, 'c')).toEqual(carOf(race, 'c'));
    expect(Object.keys(after.redFlags[0]?.arrivalTimesInSeconds ?? {})).not.toContain('c');
  });

  it('costs no out-lap on the restart', () => {
    planWith({ startingCompound: 'soft', stops: [] });
    const lapAfterRestart = (outLapLossInSeconds: number) => {
      const tyres = { ...balance.tyres, outLapLossInSeconds };
      const next = stepLap(suspended(flaggedRace()), { ...balance, tyres });
      return next.cars.map((car) => car.raceTimeInSeconds);
    };

    expect(lapAfterRestart(3)).toEqual(lapAfterRestart(0));
  });

  it('does nothing without a red flag', () => {
    const race = { ...flaggedRace(), redFlag: undefined };

    expect(suspended(race)).toEqual(race);
  });
});

describe('redFlagCallOf', () => {
  const call = redFlagCallOf({ calledOnLap: 3, calledAtInSeconds: 200 }, 0.9, balance);
  const runAt = (reachedInSeconds: number) => {
    const run = {
      pitting: true,
      pitLossInSeconds: circuit.pitLossInSeconds,
      plannedStops: [
        { lap: 3, compound: 'hard' },
        { lap: 7, compound: 'soft' },
      ],
    } as unknown as LapRun;
    call.onPitEntry(run, reachedInSeconds);
    return run;
  };

  it('calls off the stop of a car that reaches the pit entry after the crash', () => {
    expect(runAt(201)).toEqual({
      pitting: false,
      pitLossInSeconds: 0,
      plannedStops: [{ lap: 7, compound: 'soft' }],
    });
  });

  it('leaves the stop of a car already there', () => {
    expect(runAt(200)).toMatchObject({ pitting: true, pitLossInSeconds: 20 });
  });
});
