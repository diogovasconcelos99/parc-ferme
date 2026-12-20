import { describe, expect, it } from 'vitest';
import { fakeBalance } from '../testing/fakeWorld';
import type { RaceBalance } from './balance';
import { nextDecisionPoint, planAnswer, stopsAfterAnswer, type PlayerRace } from './decisionPoints';
import type { CarState, Circuit, PlannedStop, RaceState } from './schema';

/* Softs reach their cliff after 10 laps at this circuit, so their window is laps 8 to 11. */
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
const circuit: Circuit = {
  id: 'test-ring',
  name: 'Test Ring',
  country: 'Nowhere',
  laps: 30,
  pitLossInSeconds: 20,
  tyreStress: 3,
};

/* The player's car, alone in a race after `lapsCompleted` laps, on the softs it started on. */
const playerRaceAt = (
  lapsCompleted: number,
  playerStops: readonly PlannedStop[],
  car: Partial<CarState> = {},
): PlayerRace => {
  const player: CarState = {
    entry: { driverId: 'player', teamId: 'team' },
    gridSlot: 0,
    racePace: 80,
    failureChancePerLap: 0,
    raceTimeInSeconds: lapsCompleted * 90,
    startingCompound: 'soft',
    tyreAge: lapsCompleted,
    stopsMade: [],
    plannedStops: [],
    retiredOnLap: null,
    ...car,
  };
  const race: RaceState = { circuit, seed: 1, lapsCompleted, cars: [player] };
  return { race, playerDriverId: 'player', playerStops };
};

const toHard: PlannedStop = { lap: 14, compound: 'hard' };

describe('nextDecisionPoint', () => {
  it('stops when the pit window opens with the stop planned later', () => {
    const point = nextDecisionPoint(playerRaceAt(7, [toHard]), balance);
    expect(point).toEqual({
      kind: 'pitWindowOpens',
      lap: 8,
      stop: toHard,
      pitWindow: { opensOnLap: 8, closesOnLap: 11 },
      compound: 'soft',
      tyreAge: 7,
      answers: ['boxNow', 'stayOut'],
    });
  });

  it('stops on the lap the stop is planned for, inside its window or past its cliff', () => {
    expect(nextDecisionPoint(playerRaceAt(9, [{ lap: 10, compound: 'hard' }]), balance)?.kind).toBe(
      'plannedStop',
    );
    expect(nextDecisionPoint(playerRaceAt(13, [toHard]), balance)?.kind).toBe('plannedStop');
  });

  it('asks only once when the window opens on the planned lap', () => {
    const point = nextDecisionPoint(playerRaceAt(7, [{ lap: 8, compound: 'hard' }]), balance);
    expect(point?.kind).toBe('plannedStop');
  });

  it('runs on between the window opening and the planned lap', () => {
    expect(nextDecisionPoint(playerRaceAt(8, [toHard]), balance)).toBeNull();
    expect(nextDecisionPoint(playerRaceAt(12, [toHard]), balance)).toBeNull();
  });

  it('never stops before lap 2, once the car has retired, with no stop left or at the flag', () => {
    expect(nextDecisionPoint(playerRaceAt(0, [{ lap: 1, compound: 'hard' }]), balance)).toBeNull();
    expect(nextDecisionPoint(playerRaceAt(13, [toHard], { retiredOnLap: 12 }), balance)).toBeNull();
    expect(nextDecisionPoint(playerRaceAt(7, []), balance)).toBeNull();
    expect(nextDecisionPoint(playerRaceAt(30, [toHard]), balance)).toBeNull();
  });

  it('refuses to stay out onto the lap of the next planned stop', () => {
    const stops: PlannedStop[] = [toHard, { lap: 15, compound: 'medium' }];
    expect(nextDecisionPoint(playerRaceAt(13, stops), balance)?.answers).toEqual(['boxNow']);
  });

  it('refuses to stay out on the last lap a stop can be made when the stop is needed', () => {
    const lastChance = playerRaceAt(28, [{ lap: 29, compound: 'hard' }]);
    expect(nextDecisionPoint(lastChance, balance)?.answers).toEqual(['boxNow']);
  });

  it('lets the car stay out on that lap when the compounds already meet the pit rules', () => {
    const rulesMet = playerRaceAt(28, [{ lap: 29, compound: 'hard' }], {
      stopsMade: [{ lap: 10, compound: 'medium' }],
      tyreAge: 18,
    });
    expect(nextDecisionPoint(rulesMet, balance)?.answers).toEqual(['boxNow', 'stayOut']);
    const oneCompoundRules = { ...balance, pitRules: { minimumDryCompounds: 1 } };
    const lastChance = playerRaceAt(28, [{ lap: 29, compound: 'hard' }]);
    expect(nextDecisionPoint(lastChance, oneCompoundRules)?.answers).toEqual(['boxNow', 'stayOut']);
  });
});

describe('planAnswer', () => {
  it('boxes on the planned lap and stays out when the window opens', () => {
    expect(planAnswer({ kind: 'plannedStop' })).toBe('boxNow');
    expect(planAnswer({ kind: 'pitWindowOpens' })).toBe('stayOut');
  });
});

describe('stopsAfterAnswer', () => {
  const later: PlannedStop = { lap: 25, compound: 'medium' };
  const both = ['boxNow', 'stayOut'] as const;

  it('moves the next stop to this lap on its compound when boxing now, keeping later stops', () => {
    const point = { kind: 'pitWindowOpens', lap: 8, answers: both } as const;
    expect(stopsAfterAnswer(point, 'boxNow', [toHard, later], 30)).toEqual([
      { lap: 8, compound: 'hard' },
      later,
    ]);
  });

  it('changes nothing when staying out as the window opens', () => {
    const point = { kind: 'pitWindowOpens', lap: 8, answers: both } as const;
    expect(stopsAfterAnswer(point, 'stayOut', [toHard, later], 30)).toEqual([toHard, later]);
  });

  it('moves the stop a lap later when staying out on its lap, or drops it on the last lap', () => {
    const point = { kind: 'plannedStop', lap: 14, answers: both } as const;
    expect(stopsAfterAnswer(point, 'stayOut', [toHard, later], 30)).toEqual([
      { lap: 15, compound: 'hard' },
      later,
    ]);
    const lastLap = { kind: 'plannedStop', lap: 29, answers: both } as const;
    expect(stopsAfterAnswer(lastLap, 'stayOut', [{ lap: 29, compound: 'hard' }], 30)).toEqual([]);
  });

  it('refuses an answer the decision point does not allow', () => {
    const point = { kind: 'plannedStop', lap: 14, answers: ['boxNow'] } as const;
    expect(() => stopsAfterAnswer(point, 'stayOut', [toHard], 30)).toThrow(RangeError);
  });
});
