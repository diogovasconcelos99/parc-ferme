import { describe, expect, it } from 'vitest';
import { loadSeedWorld } from '../engine';
import {
  attemptSuccesses,
  callMetrics,
  policyGains,
  type CallAttempt,
  type CallOutcome,
  type CallSample,
} from '../scripts/callMetrics';
import { CALL_POLICIES } from '../scripts/callPolicies';
import { LONG_TEST_TIMEOUT_MS } from './timeouts';
import { worldOfCrashes } from './worldOfCrashes';

const points = { race: [25, 18, 15, 12] };

/* A car race from its team-plan finish and one policy's outcome. */
const sample = (teamPlanFinish: number, outcome: Partial<CallOutcome>): CallSample => {
  const outcomes = [
    {
      finish: teamPlanFinish,
      points: points.race[teamPlanFinish] ?? 0,
      called: true,
      disqualified: false,
      ...outcome,
    },
  ];
  return {
    seasonIndex: 0,
    circuitId: 'test-ring',
    gridSlot: 0,
    teamPlanFinish,
    optionFinishes: outcomes.map((each) => each.finish),
    outcomes,
  };
};

describe('policyGains', () => {
  it('counts places, points, wins and podiums over the car races with a call', () => {
    const gains = policyGains(
      [
        sample(3, { finish: 0, points: 25 }),
        sample(0, { finish: 3, points: 12 }),
        sample(1, { called: false }),
      ],
      0,
      points,
    );

    expect(gains).toMatchObject({
      carRaces: 3,
      calledCarRaces: 2,
      gainInPlaces: 0,
      gainInPoints: 0,
      gainedShare: 1 / 2,
      lostShare: 1 / 2,
      placesLostWhenLosing: 3,
      winsGained: 1,
      winsLost: 1,
      podiumsGained: 1,
      podiumsLost: 1,
    });
  });

  it('gives zeros for a policy that never called', () => {
    expect(policyGains([sample(1, { called: false })], 0, points)).toMatchObject({
      calledCarRaces: 0,
      gainInPlaces: 0,
      placesLostWhenLosing: 0,
    });
  });
});

describe('attemptSuccesses', () => {
  it('gives the share with and without the call by policy and gap', () => {
    const attempt = (gapInSeconds: number, ahead: boolean): CallAttempt => ({
      kind: 'undercut',
      label: 'Undercut 1',
      gapInSeconds,
      aheadWithCall: ahead,
      aheadWithoutCall: false,
    });

    expect(attemptSuccesses([attempt(0.5, true), attempt(1, false), attempt(2, true)])).toEqual([
      { label: 'Undercut 1', gapBand: '0-1s', attempts: 2, successShare: 0.5, controlShare: 0 },
      { label: 'Undercut 1', gapBand: '1-3s', attempts: 1, successShare: 1, controlShare: 0 },
    ]);
  });
});

describe('callMetrics', () => {
  it(
    'races every classified car with every policy, the same way every time',
    { timeout: LONG_TEST_TIMEOUT_MS },
    () => {
      const seedWorld = loadSeedWorld();
      const world = { ...seedWorld, circuits: seedWorld.circuits.slice(0, 2) };
      const metrics = callMetrics(world, 2, 1);

      expect(metrics.races).toBe(4);
      expect(metrics.byPolicy.map(({ label }) => label)).toEqual(
        CALL_POLICIES.map(({ label }) => label),
      );
      expect(metrics.byPolicy[0]?.gains.calledCarRaces).toBe(0);
      expect(metrics.byCircuit.map(({ circuitId }) => circuitId)).toEqual(
        world.circuits.map(({ id }) => id),
      );
      expect(metrics.bySeason[0]?.effect).toMatchObject({
        driverSeasons: 2 * world.entries.length,
        gainInPoints: 0,
        gainInPlaces: 0,
        titlesWon: 0,
        titlesLost: 0,
      });
      expect(callMetrics(world, 2, 1)).toEqual(metrics);
    },
  );

  it(
    'leaves out a car that retires with one of the policies',
    { timeout: LONG_TEST_TIMEOUT_MS },
    () => {
      const metrics = callMetrics(worldOfCrashes(), 2, 1);

      expect(metrics.carRacesLeftOut).toBeGreaterThan(0);
      expect(metrics.byPolicy[0]?.gains.carRaces).toBe(metrics.all.carRaces);
    },
  );
});
