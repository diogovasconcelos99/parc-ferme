/**
 * The races of independent seed-year seasons, one at a time, with what each one was raced from, so
 * the metrics can race them again with one car doing something else.
 */
import { isDeepStrictEqual } from 'node:util';
import { createRng, SEED_YEAR, type World } from '../engine';
import { aiStrategies, simulateRace, type RaceInput, type RaceResult } from '../engine/racing';
import {
  createSeason,
  failureLeadsOf,
  prepareRaceWeekend,
  runNextRace,
  type Season,
} from '../engine/season';

export interface SeasonRace {
  /** Which of the simulated seasons the race is in, counted from 0. */
  readonly seasonIndex: number;
  /** The season as it stood before the race. */
  readonly season: Season;
  /** What the race was run from, every car on its AI strategy. */
  readonly raceInput: Omit<RaceInput, 'playerStrategy'>;
  /** The result the season recorded, every car on its team plan. */
  readonly result: RaceResult;
}

/**
 * Every race of `seasons` independent seed-year seasons, from seeds `firstSeed` on, the same
 * seasons `summarise` reads. Throws if a car racing its own AI strategy as a player's plan does
 * not give the race the season recorded, unless `checkPlayerPlan` is off, for a caller that races
 * no player's plan.
 */
export function* seasonRaces(
  world: World,
  seasons: number,
  firstSeed: number,
  { checkPlayerPlan = true }: { readonly checkPlayerPlan?: boolean } = {},
): Generator<SeasonRace> {
  for (let seasonIndex = 0; seasonIndex < seasons; seasonIndex++) {
    let step = createSeason(world, SEED_YEAR, createRng((firstSeed + seasonIndex) >>> 0));
    while (step.season.results.length < step.season.calendar.length) {
      const { season, rng } = step;
      const { weekend } = prepareRaceWeekend(world, season, rng);
      step = runNextRace(world, season, rng);
      const result = step.season.results[season.results.length];
      if (!result) throw new RangeError('The season recorded no result for the race');

      const raceInput = {
        ...weekend,
        balance: world.balance,
        entries: season.entries,
        form: season.form,
        ratings: season.ratings,
        failureLeads: failureLeadsOf([], season, world.balance.failureBalancing.seasons),
      };
      if (checkPlayerPlan) checkTeamPlanReplays(raceInput, result);
      yield { seasonIndex, season, raceInput, result };
    }
  }
}

/*
 * Throws unless the pole car, racing its own AI strategy as a player's plan, gives the race the
 * season recorded: a plan replaces only its car's strategy and changes nothing else.
 */
function checkTeamPlanReplays(
  raceInput: Omit<RaceInput, 'playerStrategy'>,
  teamPlanResult: RaceResult,
): void {
  const pole = raceInput.grid[0];
  if (!pole) throw new RangeError('The grid is empty');
  const strategy = aiStrategies({ ...raceInput })[pole.driverId];
  if (!strategy) throw new RangeError(`${pole.driverId} has no AI strategy`);
  const replayed = simulateRace({
    ...raceInput,
    playerStrategy: { driverId: pole.driverId, strategy },
  });
  if (!isDeepStrictEqual(replayed, teamPlanResult)) {
    throw new Error(`The race at ${raceInput.circuit.id} did not replay on the team plans`);
  }
}
