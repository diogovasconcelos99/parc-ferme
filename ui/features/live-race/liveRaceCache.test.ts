import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  playRace,
  playerRaceOf,
  raceAtStart,
  raceWithPlayerStops,
  stopsAfterCall,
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
 * The player race after k laps stands in for the engine's, only ever passed along: the fake race's
 * state after k laps is what it shows. A call makes no difference to the laps here; what matters
 * is where the race is worked out from.
 */
const playerRaceAfter = (lapsCompleted: number) =>
  ({
    playerDriverId: 'ana',
    playerStops: [],
    race: { lapsCompleted },
  }) as unknown as PlayerRace;
const lastLap = fakeRaceLaps.length - 1;
const lapsFrom = (lapsCompleted: number) =>
  Array.from({ length: lastLap - lapsCompleted }, (_, i) => playerRaceAfter(lapsCompleted + i + 1));
const grid = fakeRaceLaps[0] as RaceState;
const stopsAfterTheCall = [{ lap: 2, compound: 'medium' }] as const;

beforeEach(() => {
  vi.mocked(raceAtStart).mockReturnValue(grid);
  vi.mocked(playerRaceOf).mockReturnValue(playerRaceAfter(0));
  vi.mocked(playRace).mockImplementation((from) => lapsFrom(from.race.lapsCompleted));
  vi.mocked(raceWithPlayerStops).mockImplementation(
    ({ race }) => fakeRaceLaps[race.lapsCompleted] ?? grid,
  );
  vi.mocked(stopsAfterCall).mockReturnValue(stopsAfterTheCall);
});

describe('liveRaceOf', () => {
  it('works the race out to the flag, started as advanceRace would start it', () => {
    const game = fakeGame();

    expect(liveRaceOf(game, plan, [])).toEqual(raceTimelineOf(fakeRaceLaps));
    expect(raceAtStart).toHaveBeenCalledExactlyOnceWith(game, plan);
    expect(playerRaceOf).toHaveBeenCalledExactlyOnceWith(grid, game.career?.playerDriverId);
    expect(playRace).toHaveBeenCalledExactlyOnceWith(
      playerRaceAfter(0),
      game.career?.world.balance,
      [],
    );
  });

  it('works the race out once for a game state, plan and calls, and again for another plan', () => {
    const game = fakeGame();
    const first = liveRaceOf(game, plan, []);

    expect(liveRaceOf(game, plan, [])).toBe(first);
    expect(liveRaceOf(game, { ...plan }, [])).not.toBe(first);
    expect(raceAtStart).toHaveBeenCalledTimes(2);
  });

  it('works the race out again only from the first lap a new call is for', () => {
    const game = fakeGame();
    liveRaceOf(game, plan, []);
    vi.mocked(playRace).mockClear();
    const calls = [{ lap: 2, boxFor: 'medium' }] as const;

    const timeline = liveRaceOf(game, plan, calls);

    expect(playRace).toHaveBeenCalledExactlyOnceWith(
      playerRaceAfter(1),
      game.career?.world.balance,
      calls,
    );
    expect(raceAtStart).toHaveBeenCalledOnce();
    expect(timeline.cars[0]?.lapStates).toHaveLength(fakeRaceLaps.length);
  });

  it('shows the lap before a call with the stops the call leaves', () => {
    const game = fakeGame();
    const call = { lap: 2, boxFor: 'medium' } as const;

    liveRaceOf(game, plan, [call]);

    expect(stopsAfterCall).toHaveBeenCalledWith(
      playerRaceAfter(1),
      call,
      game.career?.world.balance,
    );
    expect(raceWithPlayerStops).toHaveBeenCalledWith({
      ...playerRaceAfter(1),
      playerStops: stopsAfterTheCall,
    });
  });
});
