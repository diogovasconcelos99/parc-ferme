/**
 * What a team plans while the race is suspended: the new set its car restarts on, which costs no
 * time, and the stops after it. A plan here is a `Strategy` for the laps left: its starting
 * compound is the tyre for the restart.
 */
import { floatAtDraw, weightedIndexAt } from '../../shared';
import type { RaceBalance } from '../balance';
import {
  type Circuit,
  DRY_COMPOUNDS,
  type Strategy,
  type TyreCompound,
  tyreCompoundSchema,
} from '../schema';
import { type Forecast, isWetAhead } from '../weather/forecast';
import { planTimeInSeconds } from './planTime';
import {
  replanStops,
  shiftStops,
  type StrategyOption,
  weighedChoices,
  withNextStopMissed,
} from './strategyOptions';
import { meetsCompoundRule } from './tyres';

/** The laps left to race after a restart, from `fromLap` on, and the weather on them. */
export interface RestartSetup {
  readonly circuit: Circuit;
  readonly forecast: Forecast;
  readonly fromLap: number;
}

/**
 * How each team plans the laps left. It weighs the quickest plan on a new set of each compound
 * (`restartOptions`) and picks one as `aiStrategies` does before the race: at random among those
 * less than `planWindowInSeconds` behind the quickest, the quickest likeliest. Then its stops miss
 * their best laps, as they do in any plan. `usedCompounds` are the ones the car has raced on, and
 * `firstDraw` is the first of its draws from the seed: one for the plan and one for each stop.
 *
 * One planner serves the whole field, as cars that have raced on the same compounds share their
 * options.
 */
export function restartPlanner(
  { seed, ...setup }: RestartSetup & { readonly seed: number },
  balance: RaceBalance,
): (usedCompounds: readonly TyreCompound[], firstDraw: number) => Strategy {
  const { circuit, forecast, fromLap } = setup;
  const { planWindowInSeconds, maxStopLapShift } = balance.aiStrategy;
  const isWet = isWetAhead(forecast, fromLap);
  const choicesByCompounds = new Map<string, ReturnType<typeof weighedChoices<StrategyOption>>>();

  return (usedCompounds, firstDraw) => {
    const key = [...new Set(usedCompounds)].sort().join(' ');
    let options = choicesByCompounds.get(key);
    if (!options) {
      options = weighedChoices(restartOptions(setup, usedCompounds, balance), planWindowInSeconds);
      choicesByCompounds.set(key, options);
    }
    const { choices, weights } = options;
    const choice = choices[weightedIndexAt(weights, floatAtDraw(seed, firstDraw))];
    if (!choice) throw new RangeError(`No restart plan fits ${circuit.id}`);
    const { startingCompound, stops } = choice.strategy;
    const rollForStop = (stopIndex: number) => floatAtDraw(seed, firstDraw + 1 + stopIndex);
    return {
      startingCompound,
      stops: isWet
        ? withNextStopMissed(stops, fromLap, rollForStop(0), circuit, balance.aiStrategy)
        : shiftStops(stops, { fromLap, laps: circuit.laps }, maxStopLapShift, rollForStop),
    };
  };
}

/**
 * The compounds a car can restart on: the dry ones, and the others too with a wet track or rain
 * ahead.
 */
export function restartCompounds({
  forecast,
  fromLap,
}: Pick<RestartSetup, 'forecast' | 'fromLap'>): readonly TyreCompound[] {
  return isWetAhead(forecast, fromLap) ? tyreCompoundSchema.options : DRY_COMPOUNDS;
}

/**
 * The quickest plan for the laps left on a new set of each compound, with its stops for the
 * forecast, the quickest of all first. Only plans that meet the pit rules, unless none can.
 */
export function restartOptions(
  setup: RestartSetup,
  usedCompounds: readonly TyreCompound[],
  balance: RaceBalance,
): readonly StrategyOption[] {
  const { circuit, forecast, fromLap } = setup;
  const plans = restartCompounds(setup).map((startingCompound) => {
    const tyresOn = { compound: startingCompound, tyreAge: 0 };
    const strategy: Strategy = {
      startingCompound,
      stops: replanStops(tyresOn, fromLap, usedCompounds, circuit, balance, { forecast }),
    };
    return { strategy, timeInSeconds: restartPlanTimeInSeconds(strategy, setup, balance) };
  });
  const meetingRules = plans.filter(({ strategy: { startingCompound, stops } }) =>
    meetsCompoundRule(
      [...usedCompounds, startingCompound, ...stops.map(({ compound }) => compound)],
      balance.pitRules,
    ),
  );
  const allowed = meetingRules.length > 0 ? meetingRules : plans;
  allowed.sort((a, b) => a.timeInSeconds - b.timeInSeconds);
  const quickestInSeconds = allowed[0]?.timeInSeconds ?? 0;
  return allowed.map(({ strategy, timeInSeconds }) => ({
    strategy,
    timeBehindFastestInSeconds: timeInSeconds - quickestInSeconds,
  }));
}

/**
 * How long a plan takes over the laps left, in seconds, as `planTimeInSeconds` has it. Floor damage
 * costs every plan the same, so it is left out.
 */
export function restartPlanTimeInSeconds(
  { startingCompound, stops }: Strategy,
  { circuit, forecast, fromLap }: RestartSetup,
  balance: RaceBalance,
): number {
  const tyresOn = { compound: startingCompound, tyreAge: 0 };
  return planTimeInSeconds(
    { tyresOn, fromLap, stops, damage: null },
    { forecast },
    circuit,
    balance,
  );
}
