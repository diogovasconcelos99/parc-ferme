/**
 * What a team plans while the race is suspended: the tyre its car restarts on, which it can change for
 * free, and the stops after it.
 */
import { floatAtDraw, weightedIndexAt } from '../../shared';
import type { RaceBalance } from '../balance';
import {
  type Circuit,
  DRY_COMPOUNDS,
  type PlannedStop,
  type TyreCompound,
  tyreCompoundSchema,
} from '../schema';
import { type Forecast, isWetAhead } from '../weather/forecast';
import type { TyresOn } from './lapTimeTables';
import { planTimeInSeconds } from './planTime';
import { replanStops, shiftStops, weighedChoices, withNextStopMissed } from './strategyOptions';
import { meetsCompoundRule } from './tyres';

/** A plan for the laps after a restart. */
export interface RestartPlan {
  /** The new set to restart on, or null to keep the one on the car. */
  readonly newCompound: TyreCompound | null;
  readonly stops: readonly PlannedStop[];
}

/** A car in the pit lane, as its plan depends on it. */
export interface SuspendedCar {
  /** The set the car came in on, at its age at the restart. */
  readonly tyresOn: TyresOn;
  /** The compounds it has raced on so far. A set it has not run a lap on is not among them. */
  readonly usedCompounds: readonly TyreCompound[];
}

interface RestartOption extends RestartPlan {
  readonly timeBehindFastestInSeconds: number;
}

/**
 * How each team plans the laps from `fromLap` on, the first after the restart. It weighs the set on the
 * car and a new one of each compound, each with its quickest stops for the forecast. Of those that meet
 * the pit rules, it picks one as `aiStrategies` does before the race: at random among those less than
 * `planWindowInSeconds` behind the quickest, the quickest likeliest. Then its stops miss their best
 * laps, as they do in any plan. `firstDraw` is the first of its draws from the seed: one for the plan and
 * one for each stop.
 *
 * One planner serves the whole field, as cars on the same tyres share their options.
 */
export function restartPlanner(
  { circuit, seed, forecast }: RestartPlannerSetup,
  fromLap: number,
  balance: RaceBalance,
): (car: SuspendedCar, firstDraw: number) => RestartPlan {
  const isWet = isWetAhead(forecast, fromLap);
  const plansByTyres = new Map<string, TimedPlan>();
  const choicesByCar = new Map<string, ReturnType<typeof weighedChoices<RestartOption>>>();

  return ({ tyresOn, usedCompounds }, firstDraw) => {
    const used = [...new Set(usedCompounds)].sort();
    const key = keyOf(tyresOn, used);
    let options = choicesByCar.get(key);
    if (!options) {
      options = weighedChoices(optionsFor(tyresOn, used), balance.aiStrategy.planWindowInSeconds);
      choicesByCar.set(key, options);
    }
    const { choices, weights } = options;
    const choice = choices[weightedIndexAt(weights, floatAtDraw(seed, firstDraw))];
    if (!choice) throw new RangeError(`No restart plan fits ${circuit.id}`);
    const rollForStop = (stopIndex: number) => floatAtDraw(seed, firstDraw + 1 + stopIndex);
    const { maxStopLapShift } = balance.aiStrategy;
    return {
      newCompound: choice.newCompound,
      stops: isWet
        ? withNextStopMissed(choice.stops, fromLap, rollForStop(0), circuit, balance.aiStrategy)
        : shiftStops(choice.stops, { fromLap, laps: circuit.laps }, maxStopLapShift, rollForStop),
    };
  };

  /* The quickest plan on each tyre the car can restart on, the quickest of all first. */
  function optionsFor(tyresOn: TyresOn, used: readonly TyreCompound[]): RestartOption[] {
    const compounds = isWet ? tyreCompoundSchema.options : DRY_COMPOUNDS;
    const plans = [
      { newCompound: null, ...planOn(tyresOn, used) },
      ...compounds
        /* One it has not run a lap on is as good as new. */
        .filter((compound) => tyresOn.tyreAge > 0 || compound !== tyresOn.compound)
        .map((compound) => ({
          newCompound: compound,
          ...planOn({ compound, tyreAge: 0 }, usedBeforeChange(tyresOn, used)),
        })),
    ];
    const meetingRules = plans.filter(({ meetsRules }) => meetsRules);
    const allowed = meetingRules.length > 0 ? meetingRules : plans;
    allowed.sort((a, b) => a.timeInSeconds - b.timeInSeconds);
    const quickestInSeconds = allowed[0]?.timeInSeconds ?? 0;
    return allowed.map(({ newCompound, stops, timeInSeconds }) => ({
      newCompound,
      stops,
      timeBehindFastestInSeconds: timeInSeconds - quickestInSeconds,
    }));
  }

  function planOn(tyresOn: TyresOn, used: readonly TyreCompound[]): TimedPlan {
    const key = keyOf(tyresOn, used);
    const known = plansByTyres.get(key);
    if (known) return known;
    const stops = replanStops(tyresOn, fromLap, used, circuit, balance, { forecast });
    const plan: TimedPlan = {
      stops,
      timeInSeconds: planTimeInSeconds(
        { tyresOn, fromLap, stops, damage: null },
        { forecast },
        circuit,
        balance,
      ),
      meetsRules: meetsCompoundRule(
        [...used, tyresOn.compound, ...stops.map(({ compound }) => compound)],
        balance.pitRules,
      ),
    };
    plansByTyres.set(key, plan);
    return plan;
  }
}

export interface RestartPlannerSetup {
  readonly circuit: Circuit;
  /** The race seed, an unsigned 32-bit integer. */
  readonly seed: number;
  readonly forecast: Forecast;
}

interface TimedPlan {
  readonly stops: readonly PlannedStop[];
  readonly timeInSeconds: number;
  readonly meetsRules: boolean;
}

/* The set on the car counts as raced on only once it has run a lap. */
function usedBeforeChange(
  { compound, tyreAge }: TyresOn,
  used: readonly TyreCompound[],
): readonly TyreCompound[] {
  return tyreAge === 0 || used.includes(compound) ? used : [...used, compound].sort();
}

function keyOf({ compound, tyreAge }: TyresOn, used: readonly TyreCompound[]): string {
  return [compound, tyreAge, ...used].join(' ');
}
