import { describe, expect, it, vi } from 'vitest';
import { lapsToFlag, raceAtStart, type GameState, type Strategy } from '../../../engine';
import { fakeCareer } from '../../testing/fakeCareer';
import { fakeRaceLaps } from '../../testing/fakeRaceLaps';
import { liveRaceTimelineOf } from './liveRaceCache';
import { raceTimelineOf } from './raceTimeline';

vi.mock('../../../engine');

const fakeGame = (): GameState =>
  ({ schemaVersion: 1, seed: 7, career: fakeCareer() }) as unknown as GameState;
const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 1, compound: 'hard' }] };

describe('liveRaceTimelineOf', () => {
  it('starts the race on the plan as advanceRace would, and runs it to the flag lap by lap', () => {
    const game = fakeGame();
    const [grid] = fakeRaceLaps;
    vi.mocked(raceAtStart).mockReturnValue(grid as never);
    vi.mocked(lapsToFlag).mockReturnValue(fakeRaceLaps);

    expect(liveRaceTimelineOf(game, plan)).toEqual(raceTimelineOf(fakeRaceLaps));
    expect(raceAtStart).toHaveBeenCalledExactlyOnceWith(game, plan);
    expect(lapsToFlag).toHaveBeenCalledExactlyOnceWith(grid, game.career?.world.balance);
  });

  it('works the race out once for a game state and plan, and again for another plan', () => {
    const game = fakeGame();
    vi.mocked(lapsToFlag).mockReturnValue(fakeRaceLaps);
    const first = liveRaceTimelineOf(game, plan);

    expect(liveRaceTimelineOf(game, plan)).toBe(first);
    expect(liveRaceTimelineOf(game, { ...plan })).not.toBe(first);
    expect(lapsToFlag).toHaveBeenCalledTimes(2);
  });
});
