import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerDecisionPoint,
  planAnswer,
  playerRaceOf,
  raceAtStart,
  raceWithPlayerStops,
  runDecisionLap,
  runToDecisionPoint,
  stopsAfterAnswer,
  type DecisionPoint,
  type GameState,
  type PlayerRace,
  type RaceState,
  type Strategy,
} from '../../../engine';
import { fakeCareer } from '../../testing/fakeCareer';
import { fakeRaceLaps } from '../../testing/fakeRaceLaps';
import { liveRaceOf } from './liveRaceCache';
import { raceTimelineOf } from './raceTimeline';

vi.mock('../../../engine');

const fakeGame = (): GameState =>
  ({ schemaVersion: 1, seed: 7, career: fakeCareer() }) as unknown as GameState;
const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 1, compound: 'hard' }] };

/*
 * The fake race's laps stand in for the pieces: the grid, laps up to a decision before lap 2, and
 * the rest once it is answered. The player race is only ever passed along, so a label will do.
 */
const [grid, firstLap, ...laterLaps] = fakeRaceLaps as [RaceState, RaceState, ...RaceState[]];
const playerRaceAt = (lapsCompleted: number, playerRaceTimeInSeconds = 0) =>
  ({
    playerDriverId: 'ana',
    playerStops: [],
    race: {
      lapsCompleted,
      circuit: grid.circuit,
      cars: [{ entry: { driverId: 'ana' }, raceTimeInSeconds: playerRaceTimeInSeconds }],
    },
  }) as unknown as PlayerRace;
const waitingRace = playerRaceAt(1, 91);
const flagRace = playerRaceAt(2);
const point: DecisionPoint = {
  kind: 'plannedStop',
  lap: 2,
  stop: { lap: 2, compound: 'hard' },
  pitWindow: null,
  compound: 'soft',
  tyreAge: 1,
  answers: ['boxNow', 'stayOut'],
};

beforeEach(() => {
  vi.mocked(raceAtStart).mockReturnValue(grid);
  vi.mocked(playerRaceOf).mockReturnValue(playerRaceAt(0));
  vi.mocked(raceWithPlayerStops).mockImplementation(
    (playerRace) => (playerRace === flagRace ? laterLaps.at(-1) : firstLap) ?? grid,
  );
  vi.mocked(stopsAfterAnswer).mockReturnValue([]);
  vi.mocked(planAnswer).mockReturnValue('boxNow');
  vi.mocked(runDecisionLap).mockReturnValue(flagRace);
});

describe('liveRaceOf', () => {
  it('runs a race with no decision to the flag, started as advanceRace would start it', () => {
    vi.mocked(raceWithPlayerStops).mockReturnValueOnce(grid);
    vi.mocked(runToDecisionPoint).mockReturnValue({
      laps: [firstLap, ...laterLaps],
      playerRace: flagRace,
      decisionPoint: null,
    });
    const game = fakeGame();

    expect(liveRaceOf(game, plan, [])).toEqual({
      timeline: raceTimelineOf(fakeRaceLaps),
      decisionPoint: null,
    });
    expect(raceAtStart).toHaveBeenCalledExactlyOnceWith(game, plan);
    expect(playerRaceOf).toHaveBeenCalledExactlyOnceWith(grid, game.career?.playerDriverId);
  });

  it("waits on a decision where the player's car reaches the line, its lap laid out on the plan", () => {
    vi.mocked(raceWithPlayerStops).mockReturnValueOnce(grid);
    vi.mocked(runToDecisionPoint).mockReturnValue({
      laps: [firstLap],
      playerRace: waitingRace,
      decisionPoint: point,
    });
    const game = fakeGame();

    const soFar = liveRaceOf(game, plan, []);

    expect(soFar.decisionPoint).toBe(point);
    expect(soFar.timeline.waitsAtInSeconds).toBe(91);
    expect(runDecisionLap).toHaveBeenCalledExactlyOnceWith(
      waitingRace,
      point,
      'boxNow',
      game.career?.world.balance,
    );
  });

  it('works the race on from the decision with each call, keeping the laps worked out', () => {
    vi.mocked(raceWithPlayerStops).mockReturnValueOnce(grid);
    vi.mocked(runToDecisionPoint).mockReturnValue({
      laps: [firstLap],
      playerRace: waitingRace,
      decisionPoint: point,
    });
    vi.mocked(answerDecisionPoint).mockReturnValue({
      laps: laterLaps,
      playerRace: flagRace,
      decisionPoint: null,
    });
    const game = fakeGame();
    liveRaceOf(game, plan, []);

    const soFar = liveRaceOf(game, plan, [{ lap: 2, answer: 'stayOut' }]);

    expect(soFar.decisionPoint).toBeNull();
    expect(soFar.timeline.waitsAtInSeconds).toBeNull();
    expect(soFar.timeline.cars[0]?.lapStates).toHaveLength(fakeRaceLaps.length);
    expect(answerDecisionPoint).toHaveBeenCalledExactlyOnceWith(
      waitingRace,
      point,
      'stayOut',
      game.career?.world.balance,
    );
    expect(runToDecisionPoint).toHaveBeenCalledOnce();
  });

  it('works the race out once for a game state, plan and calls, and again for another plan', () => {
    vi.mocked(runToDecisionPoint).mockReturnValue({
      laps: [firstLap, ...laterLaps],
      playerRace: flagRace,
      decisionPoint: null,
    });
    const game = fakeGame();
    const first = liveRaceOf(game, plan, []);

    expect(liveRaceOf(game, plan, [])).toBe(first);
    expect(liveRaceOf(game, { ...plan }, [])).not.toBe(first);
    expect(runToDecisionPoint).toHaveBeenCalledTimes(2);
  });

  it('refuses a call that meets no decision', () => {
    vi.mocked(runToDecisionPoint).mockReturnValue({
      laps: [firstLap],
      playerRace: waitingRace,
      decisionPoint: point,
    });

    expect(() => liveRaceOf(fakeGame(), plan, [{ lap: 5, answer: 'boxNow' }])).toThrow(RangeError);
  });
});
