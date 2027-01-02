import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  firstLapChangedBy,
  isFinishNear,
  playRace,
  playerRaceOf,
  raceAtStart,
  raceWithPlayerStops,
  stopsAfterCall,
  withCall,
  withWeatherPlan,
  type GameState,
  type PlayerRace,
  type RaceCall,
  type RaceState,
  type Strategy,
} from '../../../../engine';
import { fakeCareer } from '../../../testing/fakeCareer';
import { fakeRaceLaps } from '../../../testing/fakeRaceLaps';
import { liveRaceOf, planAfterCall } from './liveRaceCache';
import { raceTimelineOf } from './raceTimeline';

vi.mock('../../../../engine');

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
    race: { lapsCompleted, cars: [] },
  }) as unknown as PlayerRace;
const lastLap = fakeRaceLaps.length - 1;
const lapsFrom = (lapsCompleted: number) =>
  Array.from({ length: lastLap - lapsCompleted }, (_, i) => playerRaceAfter(lapsCompleted + i + 1));
const grid = fakeRaceLaps[0] as RaceState;
const stopsAfterTheCall = [{ lap: 2, compound: 'medium' }] as const;

beforeEach(() => {
  vi.mocked(firstLapChangedBy).mockReturnValue(2);
  vi.mocked(isFinishNear).mockReturnValue(false);
  vi.mocked(raceAtStart).mockReturnValue(grid);
  vi.mocked(playerRaceOf).mockReturnValue(playerRaceAfter(0));
  vi.mocked(playRace).mockImplementation((from) => lapsFrom(from.race.lapsCompleted));
  vi.mocked(raceWithPlayerStops).mockImplementation(
    ({ race }) => fakeRaceLaps[race.lapsCompleted] ?? grid,
  );
  vi.mocked(stopsAfterCall).mockReturnValue(stopsAfterTheCall);
  vi.mocked(withWeatherPlan).mockImplementation((playerRace) => playerRace);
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
    const calls = [{ lap: 2, boxFor: 'medium', safetyCarCalledOnLap: null }] as const;

    const timeline = liveRaceOf(game, plan, calls);

    expect(playRace).toHaveBeenCalledExactlyOnceWith(
      playerRaceAfter(1),
      game.career?.world.balance,
      calls,
    );
    expect(raceAtStart).toHaveBeenCalledOnce();
    expect(timeline.cars[0]?.lapStates).toHaveLength(fakeRaceLaps.length);
  });

  it('works a late call out from where the finish came near, as it can change the winner’s flag', () => {
    const game = fakeGame();
    liveRaceOf(game, plan, []);
    vi.mocked(playRace).mockClear();
    vi.mocked(isFinishNear).mockReturnValue(true);

    liveRaceOf(game, plan, [{ lap: 2, boxFor: 'medium', safetyCarCalledOnLap: null }]);

    expect(vi.mocked(playRace).mock.lastCall?.[0]).toEqual(playerRaceAfter(0));
  });

  it('shows the lap before a call with the stops the call leaves', () => {
    const game = fakeGame();
    const call = { lap: 2, boxFor: 'medium', safetyCarCalledOnLap: null } as const;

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

  it('shows a call for the lap after next as soon as it is made, past the pit entry', () => {
    const boxingFirst = { ...playerRaceAfter(0), playerStops: [{ lap: 1, compound: 'hard' }] };
    vi.mocked(playerRaceOf).mockReturnValue(boxingFirst as PlayerRace);

    liveRaceOf(fakeGame(), plan, [{ lap: 2, boxFor: 'medium', safetyCarCalledOnLap: null }]);

    expect(raceWithPlayerStops).toHaveBeenCalledWith({
      ...playerRaceAfter(0),
      playerStops: [{ lap: 1, compound: 'hard' }, ...stopsAfterTheCall],
    });
  });

  it('works a call about the safety car out from the lap that was called on', () => {
    const game = fakeGame();
    liveRaceOf(game, plan, []);
    vi.mocked(playRace).mockClear();
    vi.mocked(firstLapChangedBy).mockReturnValue(1);

    liveRaceOf(game, plan, [{ lap: 2, boxFor: null, safetyCarCalledOnLap: 1 }]);

    expect(vi.mocked(playRace).mock.lastCall?.[0]).toEqual(playerRaceAfter(0));
  });
});

describe('the plan the forecast changes on lap 1', () => {
  const before = [{ lap: 1, compound: 'hard' }] as const;
  const after = [{ lap: 2, compound: 'intermediate' }] as const;
  const forecastPlanWith = (calls: readonly RaceCall[]) =>
    liveRaceOf(fakeGame(), plan, calls).forecastPlan;

  beforeEach(() => {
    vi.mocked(playerRaceOf).mockReturnValue({ ...playerRaceAfter(0), playerStops: before });
    vi.mocked(withWeatherPlan).mockImplementation((playerRace) =>
      playerRace.race.lapsCompleted === 0 ? { ...playerRace, playerStops: after } : playerRace,
    );
  });

  it('has the stops from before the race, which the grid keeps showing, and the new ones', () => {
    expect(forecastPlanWith([])).toEqual({ onGrid: before, before, after });
    expect(raceWithPlayerStops).toHaveBeenCalledWith({
      ...playerRaceAfter(0),
      playerStops: after,
    });
  });

  it('shows a call for lap 1 made on the grid there too', () => {
    const callFor = (boxFor: RaceCall['boxFor']) => [
      { lap: 1, boxFor, safetyCarCalledOnLap: null },
    ];

    expect(forecastPlanWith(callFor('wet'))?.onGrid).toEqual([{ lap: 1, compound: 'wet' }]);
    expect(forecastPlanWith(callFor(null))?.onGrid).toEqual([]);
  });

  it('is null when the plan stays', () => {
    vi.mocked(withWeatherPlan).mockImplementation((playerRace) => playerRace);

    expect(forecastPlanWith([])).toBeNull();
  });
});

describe('planAfterCall', () => {
  const call: RaceCall = { lap: 2, boxFor: 'medium', safetyCarCalledOnLap: 1 };
  const callsWithIt: readonly RaceCall[] = [call];
  /* The race with the call, as the engine would leave it after lap 2. */
  const withTheCall = (lapsCompleted: number) => ({
    ...playerRaceAfter(lapsCompleted),
    playerStops: [{ lap: 3, compound: 'hard' as const }],
    race: {
      lapsCompleted,
      cars: [
        {
          entry: { driverId: 'ana' },
          startingCompound: 'soft',
          stopsMade: lapsCompleted < 2 ? [] : [{ lap: 2, compound: 'medium' }],
        },
      ],
    },
  });

  beforeEach(() => {
    vi.mocked(firstLapChangedBy).mockReturnValue(1);
    vi.mocked(withCall).mockReturnValue(callsWithIt);
  });

  it('is the stops made by the end of its lap, then the ones still planned', () => {
    const game = fakeGame();
    liveRaceOf(game, plan, []);
    vi.mocked(playRace).mockReturnValue([withTheCall(2)] as unknown as PlayerRace[]);

    expect(planAfterCall(game, plan, [], call, { runsLap: true })).toEqual({
      startingCompound: 'soft',
      stops: [
        { lap: 2, compound: 'medium' },
        { lap: 3, compound: 'hard' },
      ],
    });
    expect(withCall).toHaveBeenCalledExactlyOnceWith([], call);
    /* With no red flag, as the plan would tell that one is coming. */
    const withoutRedFlags = {
      ...game.career?.world.balance,
      redFlags: { chanceWhenOneCarRetires: 0, chanceWhenBothCarsRetire: 0 },
    };
    expect(playRace).toHaveBeenLastCalledWith(playerRaceAfter(0), withoutRedFlags, callsWithIt);
  });

  it('is worked out once, leaving the race on screen as it is', () => {
    const game = fakeGame();
    const shown = liveRaceOf(game, plan, []);
    vi.mocked(playRace)
      .mockReturnValue([withTheCall(2)] as unknown as PlayerRace[])
      .mockClear();

    const first = planAfterCall(game, plan, [], call, { runsLap: true });

    expect(planAfterCall(game, plan, [], { ...call }, { runsLap: true })).toBe(first);
    expect(playRace).toHaveBeenCalledOnce();
    expect(liveRaceOf(game, plan, [])).toBe(shown);
  });

  it('refuses a call for a lap the race does not have', () => {
    vi.mocked(firstLapChangedBy).mockReturnValue(99);

    for (const runsLap of [true, false]) {
      expect(() => planAfterCall(fakeGame(), plan, [], { ...call, lap: 99 }, { runsLap })).toThrow(
        RangeError,
      );
    }
  });

  it('is the stops the call leaves as its lap starts, without running the lap', () => {
    const game = fakeGame();
    vi.mocked(firstLapChangedBy).mockReturnValue(2);
    const before = { ...withTheCall(1), playerStops: [{ lap: 4, compound: 'hard' }] };
    vi.mocked(playRace).mockReturnValue([before, ...lapsFrom(1)] as unknown as PlayerRace[]);
    liveRaceOf(game, plan, []);
    vi.mocked(playRace).mockClear();
    const asTeamPlans = { ...before, playerStops: [{ lap: 2, compound: 'intermediate' }] };
    vi.mocked(withWeatherPlan).mockReturnValue(asTeamPlans as unknown as PlayerRace);

    expect(planAfterCall(game, plan, [], call, { runsLap: false })).toEqual({
      startingCompound: 'soft',
      stops: stopsAfterTheCall,
    });
    expect(stopsAfterCall).toHaveBeenLastCalledWith(asTeamPlans, call, game.career?.world.balance);
    expect(playRace).not.toHaveBeenCalled();
  });
});
