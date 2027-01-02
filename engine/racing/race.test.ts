import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Season } from '../season';
import { fakeBalance } from '../testing/fakeWorld';
import { raceOnGrid, simulateRace, type RaceInput } from './race';
import { playerRaceOf, runRace, type PlayerRace } from './playerRace';
import { createRace } from './createRace';
import { raceResultOf } from './raceResult';
import { runToFlag } from './raceState';
import type { Circuit, Entry, RaceResult, RaceState, Strategy } from './schema';
import { aiStrategies } from './strategy/strategyOptions';

vi.mock('./createRace', () => ({ createRace: vi.fn() }));
vi.mock('./raceResult', () => ({ raceResultOf: vi.fn() }));
vi.mock('./raceState', () => ({ runToFlag: vi.fn() }));
vi.mock('./strategy/strategyOptions', () => ({ aiStrategies: vi.fn() }));
vi.mock('./playerRace', () => ({ playerRaceOf: vi.fn(), runRace: vi.fn() }));

const circuit: Circuit = {
  id: 'test-ring',
  name: 'Test Ring',
  country: 'Nowhere',
  laps: 10,
  pitLossInSeconds: 20,
  tyreStress: 3,
  rainChance: 0,
};
const entries: Entry[] = [
  { driverId: 'a', teamId: 'team-a' },
  { driverId: 'b', teamId: 'team-b' },
  { driverId: 'c', teamId: 'team-c' },
];
const ratings: Season['ratings'] = { cars: {}, race: {}, qualifying: {}, freeAgents: {} };
const form: Season['form'] = { drivers: { a: 1 } };

/* Stand-ins for what the race state and the AI give back, so the test can follow them through. */
const strategies: Record<string, Strategy> = {
  a: { startingCompound: 'soft', stops: [{ lap: 5, compound: 'hard' }] },
};
const startingRace = { lapsCompleted: 0 } as RaceState;
const finishedRace = { lapsCompleted: 10 } as RaceState;
const result = { circuitId: 'test-ring' } as RaceResult;
const playerRace = { playerDriverId: 'a' } as PlayerRace;

const input = (overrides: Partial<RaceInput> = {}): RaceInput => ({
  seed: 7,
  circuit,
  balance: fakeBalance,
  entries,
  form,
  ratings,
  grid: [entries[2], entries[0], entries[1]] as Entry[],
  qualifyingFailures: [entries[1]] as Entry[],
  ...overrides,
});

beforeEach(() => {
  vi.mocked(aiStrategies).mockReset().mockReturnValue(strategies);
  vi.mocked(createRace).mockReset().mockReturnValue(startingRace);
  vi.mocked(runToFlag).mockReset().mockReturnValue(finishedRace);
  vi.mocked(raceResultOf).mockReset().mockReturnValue(result);
  vi.mocked(playerRaceOf).mockReset().mockReturnValue(playerRace);
  vi.mocked(runRace).mockReset().mockReturnValue(finishedRace);
});

describe('simulateRace', () => {
  it('races the grid on AI strategies to the flag, and returns the finished race as its result', () => {
    const race = input();

    expect(simulateRace(race)).toBe(result);
    expect(aiStrategies).toHaveBeenCalledExactlyOnceWith({
      seed: 7,
      circuit,
      grid: race.grid,
      balance: fakeBalance,
    });
    expect(createRace).toHaveBeenCalledExactlyOnceWith({
      seed: 7,
      circuit,
      grid: race.grid,
      strategies,
      balance: fakeBalance,
      form,
      ratings,
    });
    expect(runToFlag).toHaveBeenCalledExactlyOnceWith(startingRace, fakeBalance);
    expect(raceResultOf).toHaveBeenCalledExactlyOnceWith(
      finishedRace,
      race.qualifyingFailures,
      race.balance,
    );
  });

  it('runs a race the player watched with their pit calls and restart choices', () => {
    const plan: Strategy = { startingCompound: 'medium', stops: [{ lap: 6, compound: 'hard' }] };
    const calls = [{ lap: 5, boxFor: 'soft', safetyCarCalledOnLap: null } as const];
    const choices = [{ calledOnLap: 7, stoppedAfterLap: 7, plan: { ...plan, stops: [] } }];
    const race = input({
      playerStrategy: { driverId: 'a', strategy: plan, calls, restartChoices: choices },
    });

    expect(simulateRace(race)).toBe(result);
    expect(playerRaceOf).toHaveBeenCalledExactlyOnceWith(startingRace, 'a');
    expect(runRace).toHaveBeenCalledExactlyOnceWith(playerRace, fakeBalance, calls, choices);
    expect(runToFlag).not.toHaveBeenCalled();
    expect(raceResultOf).toHaveBeenCalledExactlyOnceWith(
      finishedRace,
      race.qualifyingFailures,
      race.balance,
    );
  });

  it('runs a planned race without calls straight to the flag, as a quick sim', () => {
    const plan: Strategy = { startingCompound: 'medium', stops: [{ lap: 6, compound: 'hard' }] };

    simulateRace(input({ playerStrategy: { driverId: 'a', strategy: plan } }));

    expect(runToFlag).toHaveBeenCalledExactlyOnceWith(startingRace, fakeBalance);
    expect(runRace).not.toHaveBeenCalled();
  });

  it('raises what raceOnGrid raises, without running anything', () => {
    expect(() => simulateRace(input({ grid: [] }))).toThrow(RangeError);
    expect(runToFlag).not.toHaveBeenCalled();
    expect(raceResultOf).not.toHaveBeenCalled();
  });
});

describe('raceOnGrid', () => {
  it('starts the race on the grid with AI strategies, without running a lap', () => {
    const race = input();

    expect(raceOnGrid(race)).toBe(startingRace);
    expect(createRace).toHaveBeenCalledExactlyOnceWith({
      seed: 7,
      circuit,
      grid: race.grid,
      strategies,
      balance: fakeBalance,
      form,
      ratings,
    });
    expect(runToFlag).not.toHaveBeenCalled();
  });

  it("races the player's car on the player's plan, and every other car on its AI strategy", () => {
    const aiPicks: Record<string, Strategy> = {
      a: { startingCompound: 'soft', stops: [{ lap: 5, compound: 'hard' }] },
      b: { startingCompound: 'medium', stops: [{ lap: 6, compound: 'hard' }] },
      c: { startingCompound: 'hard', stops: [{ lap: 4, compound: 'soft' }] },
    };
    vi.mocked(aiStrategies).mockReturnValue(aiPicks);
    const playerPlan: Strategy = {
      startingCompound: 'soft',
      stops: [
        { lap: 3, compound: 'medium' },
        { lap: 7, compound: 'soft' },
      ],
    };

    raceOnGrid(input({ playerStrategy: { driverId: 'b', strategy: playerPlan } }));

    expect(vi.mocked(createRace).mock.calls[0]?.[0].strategies).toEqual({
      a: aiPicks.a,
      b: playerPlan,
      c: aiPicks.c,
    });
  });

  it("refuses a player's plan for a car that is not on the grid, without racing", () => {
    const playerStrategy = { driverId: 'nobody', strategy: strategies.a as Strategy };

    expect(() => raceOnGrid(input({ playerStrategy }))).toThrow(RangeError);
    expect(createRace).not.toHaveBeenCalled();
  });

  it('refuses a grid that does not hold every entry once, without racing', () => {
    const [first, second] = entries as [Entry, Entry];

    expect(() => raceOnGrid(input({ grid: [first, second] }))).toThrow(RangeError);
    expect(() => raceOnGrid(input({ grid: [first, second, second] }))).toThrow(RangeError);
    expect(createRace).not.toHaveBeenCalled();
  });
});
