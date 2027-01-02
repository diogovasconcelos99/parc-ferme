/**
 * A race from its grid to its result: every car on an AI strategy, except the player's car when
 * the player has planned one of their own, with the pit calls the player made if they watched
 * it. `raceOnGrid` builds the race state at the start, and `simulateRace` runs it to
 * the flag, so a race watched lap by lap starts from the very state the quick sim runs.
 */
import type { Season } from '../season';
import type { RaceBalance } from './balance';
import { playerRaceOf, runRace, type RaceCall, type RestartChoice } from './playerRace';
import { createRace, type RaceSetup } from './createRace';
import { raceResultOf } from './raceResult';
import { runToFlag } from './raceState';
import type { Circuit, Entry, RaceResult, RaceState, Strategy } from './schema';
import { aiStrategies } from './strategy/strategyOptions';

/** The strategy the player planned for their car, in place of its AI strategy. */
export interface PlayerStrategy {
  readonly driverId: string;
  readonly strategy: Strategy;
  /**
   * The pit calls the player made, in lap order, for a race they watched. Without them the race
   * runs as a quick sim; with them, even none, it runs as the live race view runs it (see
   * `runRace`), which gives the same race when no call changes the plan.
   */
  readonly calls?: readonly RaceCall[] | undefined;
  /** What the player chose each time the race was suspended, with the calls. */
  readonly restartChoices?: readonly RestartChoice[] | undefined;
}

export interface RaceInput {
  /** The race seed, an unsigned 32-bit integer, which qualifying used before the race. */
  readonly seed: number;
  readonly circuit: Circuit;
  readonly balance: RaceBalance;
  readonly entries: Season['entries'];
  readonly form: Season['form'];
  /** The ratings the season is raced with. */
  readonly ratings: Season['ratings'];
  /** Every entry in starting order, from qualifying. */
  readonly grid: readonly Entry[];
  /** The cars that set no time in qualifying, recorded in the result. */
  readonly qualifyingFailures: readonly Entry[];
  /** The player's plan for their car. Without one, the player's car races its AI strategy. */
  readonly playerStrategy?: PlayerStrategy | undefined;
  /** Whether moves can end in contact. Without it they can. */
  readonly crashesEnabled?: boolean | undefined;
  /** Each driver's lead over their teammate in mechanical failures (see `RaceSetup`). */
  readonly failureLeads?: RaceSetup['failureLeads'];
}

/** What a race needs to start: the race input without the qualifying failures, which only its result records. */
export type RaceStartInput = Omit<RaceInput, 'qualifyingFailures'>;

/**
 * The race on its grid before the first lap: each car gets its AI strategy, the player's car the
 * player's plan in its place if there is one, and the race state starts with them (see
 * `createRace`). AI strategies are drawn by grid slot, so the player's plan changes no other car's.
 * Throws when the grid does not hold every entry exactly once, when the player's car is not on
 * the grid, or when the player's plan breaks the pit rules.
 */
export function raceOnGrid(input: RaceStartInput): RaceState {
  const { seed, circuit, balance, entries, form, ratings, grid, playerStrategy } = input;
  const gridIds = new Set(grid.map((entry) => entry.driverId));
  if (grid.length !== entries.length || entries.some((entry) => !gridIds.has(entry.driverId))) {
    throw new RangeError('The grid must hold every entry exactly once');
  }
  if (playerStrategy && !gridIds.has(playerStrategy.driverId)) {
    throw new RangeError(`${playerStrategy.driverId} has a strategy but is not on the grid`);
  }

  const aiPicks = aiStrategies({ seed, circuit, grid, balance });
  const strategies = playerStrategy
    ? { ...aiPicks, [playerStrategy.driverId]: playerStrategy.strategy }
    : aiPicks;
  const { crashesEnabled, failureLeads } = input;
  return createRace({
    seed,
    circuit,
    grid,
    strategies,
    balance,
    form,
    ratings,
    crashesEnabled,
    failureLeads,
  });
}

/**
 * The race: `raceOnGrid`, then the race state runs to the flag and the finished race becomes the
 * result. With the player's calls it runs with them (`runRace`); otherwise
 * straight to the flag (the quick sim). Throws as `raceOnGrid` and `runRace` do.
 */
export function simulateRace(input: RaceInput): RaceResult {
  const { balance, playerStrategy, qualifyingFailures } = input;
  const start = raceOnGrid(input);
  const atFlag = playerStrategy?.calls
    ? runRace(
        playerRaceOf(start, playerStrategy.driverId),
        balance,
        playerStrategy.calls,
        playerStrategy.restartChoices,
      )
    : runToFlag(start, balance);
  return raceResultOf(atFlag, qualifyingFailures, balance);
}
