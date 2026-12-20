import { describe, expect, it } from 'vitest';
import type { Season } from '../season';
import { floatAtDraw } from '../shared';
import { fakeBalance } from '../testing/fakeWorld';
import type { RaceBalance } from './balance';
import type { DecisionAnswer, PlayerRace, RaceCall } from './decisionPoints';
import {
  answerDecisionPoint,
  playerRaceOf,
  raceWithPlayerStops,
  runDecisionLap,
  runRace,
  runToDecisionPoint,
} from './raceInPieces';
import { createRace, raceResultOf, runToFlag } from './raceState';
import type { Circuit, Entry, RaceState, Strategy } from './schema';

/* A noisy race with breakdowns, so traffic, stops and failures all play their part. */
const balance: RaceBalance = {
  ...fakeBalance,
  pitRules: { minimumDryCompounds: 2, pitWindowLaps: 5 },
};
const circuit: Circuit = {
  id: 'test-ring',
  name: 'Test Ring',
  country: 'Nowhere',
  laps: 40,
  pitLossInSeconds: 21,
  tyreStress: 4,
};
const CAR_COUNT = 10;
const PLAYER = 'e';

const grid: Entry[] = Array.from({ length: CAR_COUNT }, (_, i) => {
  const id = String.fromCharCode(97 + i);
  return { driverId: id, teamId: `team-${id}` };
});
const ratings: Season['ratings'] = {
  cars: Object.fromEntries(
    grid.map(({ teamId }, i) => [teamId, { carRating: 84 - i * 0.6, reliability: 0.85 }]),
  ),
  race: Object.fromEntries(grid.map(({ driverId }, i) => [driverId, 82 - i * 0.4])),
  qualifying: Object.fromEntries(grid.map(({ driverId }) => [driverId, 80])),
  freeAgents: {},
};
const aiPlan = (i: number): Strategy =>
  i % 2 === 0
    ? { startingCompound: 'medium', stops: [{ lap: 18 + (i % 3), compound: 'hard' }] }
    : {
        startingCompound: 'soft',
        stops: [
          { lap: 11 + (i % 3), compound: 'medium' },
          { lap: 26 + (i % 2), compound: 'medium' },
        ],
      };
const playerPlan: Strategy = {
  startingCompound: 'soft',
  stops: [
    { lap: 12, compound: 'medium' },
    { lap: 27, compound: 'hard' },
  ],
};

const raceOn = (seed: number, plan: Strategy = playerPlan): RaceState =>
  createRace({
    seed,
    circuit,
    grid,
    strategies: Object.fromEntries(
      grid.map(({ driverId }, i) => [driverId, driverId === PLAYER ? plan : aiPlan(i)]),
    ),
    balance,
    form: { drivers: {} },
    ratings,
  });

/* The race played as the live view plays it, answering each decision point from the seed's draws. */
const playedRace = (seed: number) => {
  const calls: RaceCall[] = [];
  const laps: RaceState[] = [];
  let piece = runToDecisionPoint(playerRaceOf(raceOn(seed), PLAYER), balance);
  laps.push(...piece.laps);
  while (piece.decisionPoint) {
    const point = piece.decisionPoint;
    const answers = point.answers;
    const answer =
      answers[Math.floor(floatAtDraw(seed ^ 0x5bd1e995, calls.length) * answers.length)];
    if (!answer) throw new Error('A decision point offers no answer');
    calls.push({ lap: point.lap, answer });
    piece = answerDecisionPoint(piece.playerRace, point, answer, balance);
    laps.push(...piece.laps);
  }
  return { calls, laps, atFlag: piece.playerRace };
};

const SEEDS = Array.from({ length: 25 }, (_, i) => 1000 + i * 7919);

/* What a finished race records, and how each car got there. */
const outcomeOf = (race: RaceState) => ({
  result: raceResultOf(race, []),
  cars: race.cars.map(({ entry, raceTimeInSeconds, stopsMade, retiredOnLap }) => ({
    driverId: entry.driverId,
    raceTimeInSeconds,
    stopsMade,
    retiredOnLap,
  })),
});

const playerOf = (race: RaceState) => {
  const car = race.cars.find(({ entry }) => entry.driverId === PLAYER);
  if (!car) throw new Error('No player car');
  return car;
};

describe('a race worked out in pieces', () => {
  it('gives the race its plan gives when every call keeps to the plan', () => {
    for (const seed of SEEDS) {
      const planned = runToFlag(raceOn(seed), balance);
      const inPieces = runRace(playerRaceOf(raceOn(seed), PLAYER), balance, []);
      expect(outcomeOf(inPieces)).toEqual(outcomeOf(planned));
    }
  });

  it('records with its calls exactly the race that was played piece by piece', () => {
    for (const seed of SEEDS) {
      const { calls, atFlag } = playedRace(seed);
      const recorded = runRace(playerRaceOf(raceOn(seed), PLAYER), balance, calls);
      expect(recorded).toEqual(atFlag.race);
    }
  });

  it('gives the same race as the plan it ended up with, planned whole before the start', () => {
    let racesTheCallsChanged = 0;
    for (const seed of SEEDS) {
      const { atFlag } = playedRace(seed);
      const player = playerOf(atFlag.race);
      const endedUpWith: Strategy = {
        startingCompound: playerPlan.startingCompound,
        stops: [...player.stopsMade, ...atFlag.playerStops],
      };
      const planned = runToFlag(raceOn(seed, endedUpWith), balance);
      expect(outcomeOf(atFlag.race)).toEqual(outcomeOf(planned));
      const onThePlan = runToFlag(raceOn(seed), balance);
      if (playerOf(onThePlan).raceTimeInSeconds !== player.raceTimeInSeconds) {
        racesTheCallsChanged += 1;
      }
    }
    /* The calls drawn above must change most races, or this test would prove nothing. */
    expect(racesTheCallsChanged).toBeGreaterThan(SEEDS.length / 2);
  });

  it("never changes any car's luck: race pace and breakdowns stay as the plan gives them", () => {
    for (const seed of SEEDS) {
      const planned = runToFlag(raceOn(seed), balance);
      const { atFlag } = playedRace(seed);
      const luckOf = (race: RaceState) =>
        [...race.cars]
          .sort((a, b) => a.gridSlot - b.gridSlot)
          .map(({ racePace, retiredOnLap }) => ({ racePace, retiredOnLap }));
      expect(luckOf(atFlag.race)).toEqual(luckOf(planned));
    }
  });

  it('leaves every car that crosses the line before the player reaches the decision as it was', () => {
    for (const seed of SEEDS) {
      let piece = runToDecisionPoint(playerRaceOf(raceOn(seed), PLAYER), balance);
      while (piece.decisionPoint) {
        const point = piece.decisionPoint;
        const decisionAt = playerOf(piece.playerRace.race).raceTimeInSeconds;
        const lapOn = (answer: DecisionAnswer) =>
          runDecisionLap(piece.playerRace, point, answer, balance).race;
        const [first, ...others] = point.answers.map(lapOn);
        if (!first) throw new Error('A decision point offers no answer');
        const crossedBefore = first.cars.filter(
          (car) => car.retiredOnLap === null && car.raceTimeInSeconds <= decisionAt,
        );
        for (const other of others) {
          for (const car of crossedBefore) {
            const same = other.cars.find(({ entry }) => entry.driverId === car.entry.driverId);
            expect(same?.raceTimeInSeconds).toBe(car.raceTimeInSeconds);
          }
        }
        piece = answerDecisionPoint(piece.playerRace, point, point.answers[0] ?? 'boxNow', balance);
      }
    }
  });

  it('stops at each decision point without running its lap, and shows the stops still planned', () => {
    const piece = runToDecisionPoint(playerRaceOf(raceOn(SEEDS[0] ?? 1), PLAYER), balance);
    const point = piece.decisionPoint;
    expect(point).not.toBeNull();
    expect(piece.playerRace.race.lapsCompleted).toBe((point?.lap ?? 0) - 1);
    expect(piece.laps).toHaveLength(piece.playerRace.race.lapsCompleted);
    expect(playerOf(piece.playerRace.race).plannedStops).toEqual([]);
    expect(playerOf(piece.laps.at(-1) ?? raceOn(1)).plannedStops).toEqual(playerPlan.stops);
    expect(raceWithPlayerStops(piece.playerRace)).toEqual(piece.laps.at(-1));
  });

  it('refuses a call for a lap with no decision point, and an answer a point does not allow', () => {
    const start = playerRaceOf(raceOn(SEEDS[0] ?? 1), PLAYER);
    expect(() => runRace(start, balance, [{ lap: 3, answer: 'boxNow' }])).toThrow(RangeError);
    const lastChance: PlayerRace = { ...start, playerStops: [{ lap: 39, compound: 'medium' }] };
    let piece = runToDecisionPoint(lastChance, balance);
    while (piece.decisionPoint && piece.decisionPoint.lap < 39) {
      piece = answerDecisionPoint(piece.playerRace, piece.decisionPoint, 'stayOut', balance);
    }
    const point = piece.decisionPoint;
    if (point) {
      expect(point.answers).toEqual(['boxNow']);
      expect(() => runDecisionLap(piece.playerRace, point, 'stayOut', balance)).toThrow(RangeError);
    }
  });
});
