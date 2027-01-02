/**
 * The AI's race strategies. Plans are judged by the tyre model alone: their lap times on a car
 * running on its own on a dry track with no noise, plus what their stops cost. A car's pace adds
 * the same time to every lap, so the same plans are fastest for every car, and one list per circuit
 * serves the whole grid and the player's suggestion.
 *
 * AI cars then vary around the fastest plan, with draws from the race seed taken after qualifying's
 * (see weekendDraws.ts), by grid slot, so a car's strategy depends only on the race seed and its
 * grid slot.
 *
 * With the safety car out, or a damaged car, a team weighs a stop by the same tyre model (see
 * `stopOnLapPlanner`).
 *
 * All of this is for a dry track. From lap 1, while the track is wet or the forecast has rain, the
 * plans for the laps left come from the forecast instead (see forecastPlanner.ts).
 */
import { clamp, floatAtDraw, MAX_RATING, weightedIndexAt } from '../../shared';
import type { RaceBalance, TyreBalance } from '../balance';
import { damageAfterStop } from '../on-track/damage';
import { isWetAhead, type Forecast } from '../weather/forecast';
import { quickestForecastPlan, type ForecastPlan } from './forecastPlanner';
import {
  lapTimesByTyreAge,
  oncePerCircuit,
  type LapTimesByTyreAge,
  type TyresOn,
} from './lapTimeTables';
import { racingAgainFromLap } from '../on-track/safetyCar';
import {
  DRY_COMPOUNDS,
  type CarDamage,
  type Circuit,
  type Entry,
  type PlannedStop,
  type SafetyCar,
  type Strategy,
  type TyreCompound,
  tyreCompoundSchema,
} from '../schema';
import {
  circuitLapValues,
  lapTime,
  meetsCompoundRule,
  stopCostInSeconds,
  wetTyreFor,
} from './tyres';
import { raceWeatherOf, wetnessOnLap } from '../weather/weather';
import { firstStrategyDraw, STRATEGY_DRAWS_PER_CAR } from '../weekendDraws';

/** A plan for a circuit, with how it compares to the fastest one. */
export interface StrategyOption {
  readonly strategy: Strategy;
  /**
   * How much longer the plan takes over the race than the fastest option, in the tyre model, in
   * seconds: 0 for the fastest.
   */
  readonly timeBehindFastestInSeconds: number;
}

export interface AiStrategySetup {
  /** The race seed, an unsigned 32-bit integer. */
  readonly seed: number;
  readonly circuit: Circuit;
  /** Every entry in starting order, from qualifying: index 0 is on pole. */
  readonly grid: readonly Entry[];
  readonly balance: RaceBalance;
}

/*
 * Plans have one or two stops: three stops are never close to the fastest plan. Each car's draws,
 * `STRATEGY_DRAWS_PER_CAR`, are one to pick its plan and one to move each of these stops.
 */
const MOST_STOPS = STRATEGY_DRAWS_PER_CAR - 1;

/** The most plans a team weighs up before a race, the player's and the AI's alike. */
export const MOST_STRATEGY_OPTIONS = 5;

/* One stint of a plan while its laps are being shared out. */
interface StintPlan {
  readonly compound: TyreCompound;
  /** The tyre age the stint starts at: 0 for a new set, more for the set a car is already on. */
  readonly startingTyreAge: number;
  laps: number;
  /** What damage adds to each of its laps, in seconds. */
  readonly lossInSecondsPerLap: number;
  /** The time the stint's next lap would take, at a tyre age of `startingTyreAge + laps`, in seconds. */
  nextLapInSeconds: number;
}

/* Stints that cover the laps planned, and the time they take with their stops. */
interface StintsPlan {
  readonly stints: readonly StintPlan[];
  readonly timeInSeconds: number;
}

/* The same for a car that may be damaged, and whether a stop of it puts any of that right. */
interface RepairPlan extends StintsPlan {
  readonly isRepairing: boolean;
}

/**
 * The `MOST_STRATEGY_OPTIONS` fastest plans, fastest first, or fewer when the pit rules or a short
 * race allow fewer. No two use the same set of compounds: each is the fastest one-stop or two-stop
 * plan for its set, and every set is timed to find them.
 *
 * In the tyre model a plan takes the same time whatever order its stints come in, so the order is a
 * choice: each plan starts on its softest compound, its other stints run from softer to harder, and
 * the first stop changes compound when the plan can (see `changeCompoundAtFirstStop`). Plans that
 * take the same time keep the order of their compound sets, softest first.
 *
 * The options depend only on the circuit and the balance, so they are worked out the first time
 * a circuit and balance are asked for, and that same list is given back every time after.
 */
export const strategyOptions: (
  circuit: Circuit,
  balance: RaceBalance,
) => readonly StrategyOption[] = oncePerCircuit(workOutStrategyOptions);

/* The options `strategyOptions` gives, worked out from the tyre model. */
function workOutStrategyOptions(circuit: Circuit, balance: RaceBalance): StrategyOption[] {
  const lapTimes = lapTimesByTyreAge(circuit, balance.tyres);
  const plans = compoundSets(balance.pitRules.minimumDryCompounds)
    .filter((compounds) => compounds.length <= circuit.laps)
    .map((compounds) =>
      fastestStints(
        compounds.map((compound) => ({ compound, startingTyreAge: 0 })),
        circuit.laps,
        stopCostInSeconds(circuit, balance.tyres),
        lapTimes,
      ),
    );
  const fastestInSeconds = Math.min(...plans.map((plan) => plan.timeInSeconds));
  return plans
    .sort((a, b) => a.timeInSeconds - b.timeInSeconds)
    .slice(0, MOST_STRATEGY_OPTIONS)
    .map(({ stints, timeInSeconds }) => ({
      strategy: strategyOfStints(changeCompoundAtFirstStop(stints), 0),
      timeBehindFastestInSeconds: timeInSeconds - fastestInSeconds,
    }));
}

/**
 * How much longer a strategy takes over the race than the fastest option, in the tyre model, in
 * seconds: its stints' lap times for a car with the top pace and no noise, plus what each stop
 * costs (`stopCostInSeconds`), against the same for the fastest option. Any strategy can be timed
 * this way, such as one the player edits, with 0 for one as quick as the fastest option. The
 * strategy must have no `strategyProblems` for the circuit: its stops are taken to be in lap order,
 * within the race.
 */
export function strategyTimeBehindFastestInSeconds(
  strategy: Strategy,
  circuit: Circuit,
  balance: RaceBalance,
): number {
  const [fastest] = strategyOptions(circuit, balance);
  if (!fastest) throw new RangeError(`No strategy fits ${circuit.id}`);
  return (
    strategyTimeInSeconds(strategy, circuit, balance.tyres) -
    strategyTimeInSeconds(fastest.strategy, circuit, balance.tyres)
  );
}

/**
 * Each car's strategy, by driver id. A car picks one of the `strategyOptions` less than
 * `planWindowInSeconds` behind the fastest (the fastest alone when it is 0), each with a weight of
 * 1 minus its time behind over the window, so the fastest is likeliest. Then each stop moves by a
 * whole number of laps from -`maxStopLapShift` to +`maxStopLapShift`, each as likely, kept so that
 * every stint lasts at least a lap. Throws when no plan fits the circuit.
 *
 * On a wet start every car starts on the tyre for it instead, with no stop planned: teams know how
 * wet the track is, but have no forecast before lap 1, when they plan the race (see `replanStops`).
 */
export function aiStrategies({
  seed,
  circuit,
  grid,
  balance,
}: AiStrategySetup): Record<string, Strategy> {
  const weather = raceWeatherOf(seed, circuit, grid.length, balance);
  const wetTyre = wetTyreFor(wetnessOnLap(weather, 1), balance.tyres);
  if (wetTyre) {
    const strategy: Strategy = { startingCompound: wetTyre, stops: [] };
    return Object.fromEntries(grid.map(({ driverId }) => [driverId, strategy]));
  }
  const { planWindowInSeconds, maxStopLapShift } = balance.aiStrategy;
  const options = strategyOptions(circuit, balance);
  if (options.length === 0) throw new RangeError(`No strategy fits ${circuit.id}`);
  const { choices, weights } = weighedChoices(options, planWindowInSeconds);

  const firstDrawOfAll = firstStrategyDraw(grid.length);
  return Object.fromEntries(
    grid.map((entry, gridSlot) => {
      const firstDraw = firstDrawOfAll + gridSlot * STRATEGY_DRAWS_PER_CAR;
      const choice = choices[weightedIndexAt(weights, floatAtDraw(seed, firstDraw))];
      if (!choice) throw new RangeError(`No strategy to pick for ${circuit.id}`);
      const { strategy } = choice;
      const stops = shiftStops(
        strategy.stops,
        { fromLap: 1, laps: circuit.laps },
        maxStopLapShift,
        (stopIndex) => floatAtDraw(seed, firstDraw + 1 + stopIndex),
      );
      return [entry.driverId, { ...strategy, stops }];
    }),
  );
}

/**
 * The plans a team picks from, out of some in order of time, the fastest first, and how likely it is to
 * pick each: those less than `planWindowInSeconds` behind the fastest, each with a weight of 1 minus its
 * time behind over the window. The fastest alone when the window is 0.
 */
export function weighedChoices<Option extends Pick<StrategyOption, 'timeBehindFastestInSeconds'>>(
  options: readonly Option[],
  planWindowInSeconds: number,
): { readonly choices: readonly Option[]; readonly weights: readonly number[] } {
  const [fastest] = options;
  const choices = options.filter(
    (option) => option === fastest || option.timeBehindFastestInSeconds < planWindowInSeconds,
  );
  const weights = choices.map((option) =>
    planWindowInSeconds === 0 ? 1 : 1 - option.timeBehindFastestInSeconds / planWindowInSeconds,
  );
  return { choices, weights };
}

interface ReplanOptions {
  readonly earliestStopLap?: number;
  readonly damage?: CarDamage | null;
  /** What the team knows of the weather. Without it, the track stays dry. */
  readonly forecast?: Forecast;
}

/**
 * The team's plan for the laps a car has left, from `fromLap` to the flag, on the set it is on: the
 * stops of the quickest plan in the tyre model with up to two more stops, each on new tyres, that
 * uses enough compounds for the pit rules counting `usedCompounds`, the compounds the car has raced
 * on so far. When no plan can meet the rules any more, the quickest plan at all. The set runs
 * `fromLap` at least, so a stop on `fromLap` is its in-lap. A car that has raced on one compound
 * only changes it at the next stop when the plan can (see `changeCompoundAtFirstStop`).
 *
 * It counts what `damage` costs the car until a stop puts it right, and changes a front wing at the
 * first stop when that pays off.
 *
 * No stop comes before `earliestStopLap` (by default `fromLap`), so the team can wait out a stint
 * the player chose to extend. The pit rules come first: when waiting that long leaves no plan that
 * meets them, the team waits only until the last lap a stop can be made. Throws for a lap the race
 * does not have.
 *
 * With a wet track or rain ahead in the `forecast`, the quickest plan is the one for that weather,
 * which may also use intermediates and full wets.
 */
export function replanStops(
  tyresOn: TyresOn,
  fromLap: number,
  usedCompounds: readonly TyreCompound[],
  circuit: Circuit,
  balance: RaceBalance,
  { earliestStopLap = fromLap, damage = null, forecast }: ReplanOptions = {},
): PlannedStop[] {
  if (!Number.isInteger(fromLap) || fromLap < 1 || fromLap > circuit.laps) {
    throw new RangeError(`Lap ${fromLap} is not a lap of ${circuit.id}`);
  }
  if (forecast && isWetAhead(forecast, fromLap)) {
    const planFrom = (firstStopLap: number, meetsRules: boolean) =>
      quickestForecastPlan(
        {
          tyresOn,
          fromLap,
          usedCompounds,
          mostStops: MOST_STOPS,
          earliestStopLap: firstStopLap,
          damage,
          meetsRules,
        },
        forecast,
        circuit,
        balance,
      );
    const plan =
      planFrom(earliestStopLap, true) ??
      planFrom(Math.min(earliestStopLap, circuit.laps - 1), true) ??
      planFrom(earliestStopLap, false);
    return plan ? [...plan.stops] : [];
  }
  const lapsLeft = circuit.laps - fromLap + 1;
  const lapTimes = lapTimesByTyreAge(circuit, balance.tyres);
  const wingLoss = damage?.frontWingInSecondsPerLap ?? 0;
  const tyreLoss = damage?.blownTyreInSecondsPerLap ?? 0;
  /* Every plan whose first stop is no earlier than `firstStopLap`, and whether it meets the rules. */
  const plansStoppingFrom = (firstStopLap: number) => {
    /* The laps the set on the car runs before its first stop, its in-lap included. */
    const firstStintLaps = Math.max(1, firstStopLap - fromLap + 1);
    return LATER_COMPOUND_SETS.filter(
      (later) => later.length === 0 || later.length + firstStintLaps <= lapsLeft,
    ).flatMap((later) => {
      const meetsRules = meetsCompoundRule(
        [...usedCompounds, tyresOn.compound, ...later],
        balance.pitRules,
      );
      const planWith = (firstStintLossInSecondsPerLap: number, extraInSeconds: number) => {
        const { stints, timeInSeconds } = fastestStints(
          [
            { compound: tyresOn.compound, startingTyreAge: tyresOn.tyreAge },
            ...later.map((compound) => ({ compound, startingTyreAge: 0 })),
          ],
          lapsLeft,
          stopCostInSeconds(circuit, balance.tyres),
          lapTimes,
          { firstStintLaps, firstStintLossInSecondsPerLap },
        );
        return { stints, timeInSeconds: timeInSeconds + extraInSeconds, meetsRules };
      };
      const keepingWing = planWith(tyreLoss, wingLoss * lapsLeft);
      if (wingLoss === 0 || later.length === 0) return [keepingWing];
      const { frontWingChangeInSeconds } = balance.damage;
      return [keepingWing, planWith(tyreLoss + wingLoss, frontWingChangeInSeconds)];
    });
  };
  let plans = plansStoppingFrom(earliestStopLap);
  const lastLapToStop = circuit.laps - 1;
  if (!plans.some((plan) => plan.meetsRules) && earliestStopLap > lastLapToStop) {
    plans = plansStoppingFrom(lastLapToStop);
  }
  const allowed = plans.some((plan) => plan.meetsRules)
    ? plans.filter((plan) => plan.meetsRules)
    : plans;
  let quickest = allowed[0];
  for (const plan of allowed) {
    if (quickest && plan.timeInSeconds < quickest.timeInSeconds) quickest = plan;
  }
  if (!quickest) throw new RangeError(`No plan fits ${circuit.id}`);
  const hasRacedOneCompound = new Set([...usedCompounds, tyresOn.compound]).size === 1;
  const stints = hasRacedOneCompound ? changeCompoundAtFirstStop(quickest.stints) : quickest.stints;
  return [...strategyOfStints(stints, fromLap - 1).stops];
}

/**
 * A plan for the weather as a team makes it: its next stop misses the best lap by a whole number of
 * laps from -`maxWeatherStopLapShift` to +`maxWeatherStopLapShift`, each as likely, picked by
 * `roll`. Every stint still lasts at least a lap. The stops after it stay, as the team plans them
 * again by then.
 */
export function withNextStopMissed(
  stops: readonly PlannedStop[],
  fromLap: number,
  roll: number,
  { laps }: Pick<Circuit, 'laps'>,
  { maxWeatherStopLapShift }: RaceBalance['aiStrategy'],
): readonly PlannedStop[] {
  const [nextStop, ...laterStops] = stops;
  if (!nextStop) return stops;
  const latestLap = (laterStops[0]?.lap ?? laps) - 1;
  const lap = clamp(nextStop.lap + lapShift(roll, maxWeatherStopLapShift), fromLap, latestLap);
  return [{ ...nextStop, lap }, ...laterStops];
}

/** What a team has to go on when it brings a stop forward. */
export interface EarlierStopInput {
  /** The set the car is on, at its age at the start of `fromLap`. */
  readonly tyresOn: TyresOn;
  /** The first lap it can stop on. */
  readonly fromLap: number;
  /** Its stops still to come, in lap order. */
  readonly plannedStops: readonly PlannedStop[];
  /** The most time it gives up for an earlier stop, in seconds. */
  readonly windowInSeconds: number;
  /** What the team knows of the weather. Without it, the track stays dry. */
  readonly forecast?: Forecast;
}

/**
 * A car's stops with the next one on the earliest lap that costs no more than `windowInSeconds` over
 * the race, in the tyre model. The other stops, and every compound, stay as they are, so the plan
 * keeps to the pit rules. It adds no stop: a car with none planned gets none.
 */
export function stopsWithNextBroughtForward(
  { tyresOn, fromLap, plannedStops, windowInSeconds, forecast }: EarlierStopInput,
  circuit: Circuit,
  balance: RaceBalance,
): readonly PlannedStop[] {
  const [nextStop, ...laterStops] = plannedStops;
  if (!nextStop) return plannedStops;
  const lapValues = circuitLapValues(circuit, balance.tyres);
  const lapInSeconds = (compound: TyreCompound, tyreAge: number, wetness: number) =>
    lapTime(
      { pace: MAX_RATING, compound, tyreAge, wetness, ...lapValues, noise: 0 },
      balance.tyres,
    );
  const nextStintLaps = (laterStops[0]?.lap ?? circuit.laps) - nextStop.lap;
  let earliestLap = nextStop.lap;
  let extraInSeconds = 0;
  for (let lap = nextStop.lap - 1; lap >= fromLap; lap--) {
    /* One lap earlier: the set on the car loses its last lap, and the next one gains a lap. */
    const oldSetAge = tyresOn.tyreAge + (lap + 1 - fromLap);
    const newSetAge = nextStintLaps + (nextStop.lap - lap - 1);
    /* The new set's extra lap is its last in the sum, but in the weather of the lap it takes over. */
    const wetness = forecast ? wetnessOnLap(forecast, lap + 1) : 0;
    extraInSeconds +=
      lapInSeconds(nextStop.compound, newSetAge, wetness) -
      lapInSeconds(tyresOn.compound, oldSetAge, wetness);
    if (extraInSeconds <= windowInSeconds) earliestLap = lap;
  }
  return earliestLap === nextStop.lap
    ? plannedStops
    : [{ ...nextStop, lap: earliestLap }, ...laterStops];
}

/** A stop on a lap, against staying out on it. */
export interface StopOnLap {
  /** The stop, then the ones the team plans after it. */
  readonly stops: readonly PlannedStop[];
  /**
   * How much less time the laps after it take than on the quickest plan that stays out, in seconds.
   * What the stop itself costs is left out, a new front wing included: with the safety car out the
   * field closes up, so nearly all of it comes back.
   * Infinite when only a stop now can still meet the pit rules.
   */
  readonly gainInSeconds: number;
  /**
   * The stops of that plan that stays out, when it changes a damaged front wing or a blown tyre on
   * the way. Null when it does neither, as damage then gives the team no reason to change its plan.
   */
  readonly stopsForRepair: readonly PlannedStop[] | null;
}

/*
 * The plans of `stopOnLapPlanner` for the laps after a stop, kept for every race at a circuit. An
 * undamaged car on new tyres has only so many of them, unlike one on worn tyres or with damage.
 */
const plansOnNewTyresOf = oncePerCircuit<RaceBalance, Map<number | string, RepairPlan | null>>(
  () => new Map(),
);

/** What a team weighs a stop on a lap on. */
export interface StopOnLapInput {
  /** The set the car is on, at its age at the start of `lap`. */
  readonly tyresOn: TyresOn;
  /** The lap the car would stop on. */
  readonly lap: number;
  /** The compounds the car has raced on so far. */
  readonly usedCompounds: readonly TyreCompound[];
  readonly damage: CarDamage | null;
}

/** What a team knows of the laps to come when it weighs a stop. */
export interface StopOutlook {
  readonly forecast: Forecast;
  /** The safety car, when it is out. */
  readonly safetyCar?: Pick<SafetyCar, 'calledOnLap'> | undefined;
}

/**
 * Works out the best stop a car can make on a lap, for a team that has reason to think again: the
 * safety car is out, or its car is damaged. Null when no lap is left after it, or no plan can meet
 * the pit rules. Plans allow for the stops still to come, which cost what they do in racing, and
 * for what damage costs until a stop puts it right. One planner serves every car while the safety
 * car is out, as cars on the same tyres share their plans.
 *
 * With a wet track or rain ahead in the `outlook`, the plans are the ones for that weather. Laps
 * behind the safety car then cost nothing, as every tyre laps at its pace, and staying out is
 * stopping once racing starts again, which teams take to be after its shortest stay. They leave out
 * that tyres still age behind it: counting it would take away nearly all a stop for the weather
 * gains there. Without an outlook, the track stays dry.
 */
export function stopOnLapPlanner(
  circuit: Circuit,
  balance: RaceBalance,
  outlook?: StopOutlook,
): (input: StopOnLapInput) => StopOnLap | null {
  const plannerInTheDry = dryStopOnLapPlanner(circuit, balance);
  if (!outlook) return plannerInTheDry;
  const plannerForWeather = weatherStopOnLapPlanner(circuit, balance, outlook);
  return (input) =>
    isWetAhead(outlook.forecast, input.lap + 1) ? plannerForWeather(input) : plannerInTheDry(input);
}

/* `stopOnLapPlanner` while the track is wet or rain is ahead. */
function weatherStopOnLapPlanner(
  circuit: Circuit,
  balance: RaceBalance,
  { forecast, safetyCar }: StopOutlook,
): (input: StopOnLapInput) => StopOnLap | null {
  const plansOnNewTyres = new Map<string, WeatherStop | null>();

  /* The quickest plan on a new set of any compound, raced from `fromLap` on. */
  const quickestOnNewTyres = (
    lap: number,
    fromLap: number,
    usedCompounds: readonly TyreCompound[],
  ): WeatherStop | null => {
    const key = [lap, ...[...new Set(usedCompounds)].sort()].join(' ');
    const planned = plansOnNewTyres.get(key);
    if (planned !== undefined) return planned;
    let quickest: WeatherStop | null = null;
    for (const compound of tyreCompoundSchema.options) {
      const plan = quickestForecastPlan(
        { tyresOn: { compound, tyreAge: 0 }, fromLap, usedCompounds, mostStops: MOST_STOPS - 1 },
        forecast,
        circuit,
        balance,
      );
      if (plan && (!quickest || plan.timeInSeconds < quickest.plan.timeInSeconds)) {
        quickest = { compound, plan };
      }
    }
    plansOnNewTyres.set(key, quickest);
    return quickest;
  };

  return ({ tyresOn, lap, usedCompounds, damage }) => {
    const fromLap = safetyCar ? racingAgainFromLap(safetyCar, lap, balance.safetyCar) : lap + 1;
    const boxing = quickestOnNewTyres(lap, fromLap, [...usedCompounds, tyresOn.compound]);
    if (!boxing) return null;
    const stayingOut = quickestForecastPlan(
      {
        tyresOn: { compound: tyresOn.compound, tyreAge: tyresOn.tyreAge + 1 },
        fromLap,
        usedCompounds,
        mostStops: MOST_STOPS,
        damage,
      },
      forecast,
      circuit,
      balance,
    );
    /* A wing not worth changing on the stop still costs its time on every raced lap after it. */
    const wingLossAfterStop =
      damageAfterStop(damage, circuit.laps - lap, balance.damage)?.frontWingInSecondsPerLap ?? 0;
    const boxingInSeconds =
      boxing.plan.timeInSeconds + wingLossAfterStop * (circuit.laps - fromLap + 1);
    return {
      stops: [{ lap, compound: boxing.compound }, ...boxing.plan.stops],
      gainInSeconds: stayingOut ? stayingOut.timeInSeconds - boxingInSeconds : Infinity,
      stopsForRepair: stayingOut?.isRepairing ? stayingOut.stops : null,
    };
  };
}

/* A new set of tyres, and the quickest plan that starts on it. */
interface WeatherStop {
  readonly compound: TyreCompound;
  readonly plan: ForecastPlan;
}

/*
 * A number of its own for each plan an undamaged car can ask for at a circuit, whatever order it used
 * its compounds in. Teams look plans up far more often than they work them out, and a number is much
 * quicker to make than a string.
 */
function planKey(
  { laps }: Pick<Circuit, 'laps'>,
  lap: number,
  { compound, tyreAge }: TyresOn,
  usedCompounds: readonly TyreCompound[],
  mostStops: number,
): number {
  const compounds = tyreCompoundSchema.options;
  const compoundIndex = compounds.indexOf(compound);
  /* One bit for each compound used. */
  let used = 1 << compoundIndex;
  for (const usedCompound of usedCompounds) used |= 1 << compounds.indexOf(usedCompound);
  /* A set is never older than the race is long. */
  let key = lap * (laps + 1) + tyreAge;
  key = key * (MOST_STOPS + 1) + mostStops;
  key = key * compounds.length + compoundIndex;
  return key * (1 << compounds.length) + used;
}

/* `stopOnLapPlanner` for a track that is dry to the flag. */
function dryStopOnLapPlanner(
  circuit: Circuit,
  balance: RaceBalance,
): (input: StopOnLapInput) => StopOnLap | null {
  const lapTimes = lapTimesByTyreAge(circuit, balance.tyres);
  const stopCost = stopCostInSeconds(circuit, balance.tyres);
  const plansOnNewTyres = plansOnNewTyresOf(circuit, balance);
  const plansSoFar = new Map<number | string, RepairPlan | null>();

  /* The quickest plan that meets the rules for the laps after `lap`, with `mostStops` at most. */
  const quickestPlanAfter = (
    lap: number,
    { compound, tyreAge }: TyresOn,
    usedCompounds: readonly TyreCompound[],
    mostStops: number,
    damage: CarDamage | null = null,
  ): RepairPlan | null => {
    const wingLoss = damage?.frontWingInSecondsPerLap ?? 0;
    const tyreLoss = damage?.blownTyreInSecondsPerLap ?? 0;
    const undamagedKey = planKey(circuit, lap, { compound, tyreAge }, usedCompounds, mostStops);
    const key = damage === null ? undamagedKey : `${undamagedKey} ${wingLoss} ${tyreLoss}`;
    const plans = tyreAge === 0 && damage === null ? plansOnNewTyres : plansSoFar;
    const planned = plans.get(key);
    if (planned !== undefined) return planned;
    const lapsLeft = circuit.laps - lap;
    const used = [...usedCompounds, compound];
    let quickest: RepairPlan | null = null;
    for (const later of LATER_COMPOUND_SETS) {
      if (later.length > mostStops || later.length + 1 > lapsLeft) continue;
      if (!meetsCompoundRule([...used, ...later], balance.pitRules)) continue;
      const sets = [
        { compound, startingTyreAge: tyreAge },
        ...later.map((laterCompound) => ({ compound: laterCompound, startingTyreAge: 0 })),
      ];
      const planWith = (firstStintLossInSecondsPerLap: number) =>
        fastestStints(sets, lapsLeft, stopCost, lapTimes, { firstStintLossInSecondsPerLap });
      /* The damaged wing stays on to the flag. */
      const keeping = planWith(tyreLoss);
      const choices: RepairPlan[] = [
        {
          stints: keeping.stints,
          timeInSeconds: keeping.timeInSeconds + wingLoss * lapsLeft,
          isRepairing: tyreLoss > 0 && later.length > 0,
        },
      ];
      if (wingLoss > 0 && later.length > 0) {
        /* A new one at the first stop. */
        const changing = planWith(tyreLoss + wingLoss);
        choices.push({
          stints: changing.stints,
          timeInSeconds: changing.timeInSeconds + balance.damage.frontWingChangeInSeconds,
          isRepairing: true,
        });
      }
      for (const plan of choices) {
        if (!quickest || plan.timeInSeconds < quickest.timeInSeconds) quickest = plan;
      }
    }
    plans.set(key, quickest);
    return quickest;
  };

  return ({ tyresOn, lap, usedCompounds, damage }) => {
    let boxing: StintsPlan | null = null;
    for (const compound of DRY_COMPOUNDS) {
      const plan = quickestPlanAfter(
        lap,
        { compound, tyreAge: 0 },
        [...usedCompounds, tyresOn.compound],
        MOST_STOPS - 1,
      );
      if (plan && (!boxing || plan.timeInSeconds < boxing.timeInSeconds)) boxing = plan;
    }
    if (!boxing) return null;
    const stayingOut = quickestPlanAfter(
      lap,
      { compound: tyresOn.compound, tyreAge: tyresOn.tyreAge + 1 },
      usedCompounds,
      MOST_STOPS,
      damage,
    );
    /* A wing not worth changing on the stop still costs its time on every lap after it. */
    const lapsAfterStop = circuit.laps - lap;
    const wingLossAfterStop =
      damageAfterStop(damage, lapsAfterStop, balance.damage)?.frontWingInSecondsPerLap ?? 0;
    const boxingInSeconds = boxing.timeInSeconds + wingLossAfterStop * lapsAfterStop;
    const hasRacedOneCompound = new Set([...usedCompounds, tyresOn.compound]).size === 1;
    const stopsOf = (stints: readonly StintPlan[], lapsBefore: number) =>
      strategyOfStints(hasRacedOneCompound ? changeCompoundAtFirstStop(stints) : stints, lapsBefore)
        .stops;
    /* The set the car is on ends with the lap, so the first stop is on it. */
    const endingSet = {
      compound: tyresOn.compound,
      startingTyreAge: 0,
      laps: 0,
      lossInSecondsPerLap: 0,
      nextLapInSeconds: 0,
    };
    return {
      stops: stopsOf([endingSet, ...boxing.stints], lap),
      gainInSeconds: stayingOut ? stayingOut.timeInSeconds - boxingInSeconds : Infinity,
      stopsForRepair: stayingOut?.isRepairing ? stopsOf(stayingOut.stints, lap) : null,
    };
  };
}

/*
 * The same stints, ordered so that the first stop changes compound when a later stint allows it:
 * M-M-H becomes M-H-M. A car then has its two compounds done after one stop, which leaves it any
 * compound for a later one, such as a stop under a safety car. Each stint keeps its laps, so the
 * plan takes the same time in the tyre model.
 */
function changeCompoundAtFirstStop(stints: readonly StintPlan[]): readonly StintPlan[] {
  const [first, ...later] = stints;
  if (!first) return stints;
  const nextStint = later.find((stint) => stint.compound !== first.compound);
  if (!nextStint) return stints;
  return [first, nextStint, ...later.filter((stint) => stint !== nextStint)];
}

/* Every set of `size` dry compounds, repeats allowed, softest to hardest within each. */
function compoundSetsOfSize(size: number): TyreCompound[][] {
  const compounds = DRY_COMPOUNDS;
  const sets: TyreCompound[][] = [];
  const extend = (set: TyreCompound[], from: number) => {
    if (set.length === size) {
      sets.push(set);
      return;
    }
    for (let index = from; index < compounds.length; index++) {
      const compound = compounds[index];
      if (compound) extend([...set, compound], index);
    }
  };
  extend([], 0);
  return sets;
}

/* The stop counts a plan can have, from one to `MOST_STOPS`. */
const stopCounts = () => Array.from({ length: MOST_STOPS }, (_, index) => index + 1);

/*
 * Every set of new compounds a car can stop for, up to `MOST_STOPS` of them: no stop first, then
 * one stop, then two, each group softest first.
 */
const LATER_COMPOUND_SETS: readonly (readonly TyreCompound[])[] = [
  [],
  ...stopCounts().flatMap(compoundSetsOfSize),
];

/*
 * Every set of compounds a one-stop or a two-stop plan can use, with at least `minimumDryCompounds`
 * different ones: the one-stop sets first, then the two-stop sets, each group softest first.
 */
function compoundSets(minimumDryCompounds: number): TyreCompound[][] {
  return stopCounts()
    .flatMap((stops) => compoundSetsOfSize(stops + 1))
    .filter((set) => new Set(set).size >= minimumDryCompounds);
}

/*
 * The quickest way to share `laps` laps between stints on these sets, in order, and its time in
 * seconds with what its stops cost. The first stint starts with `firstStintLaps` laps (at most all
 * of them) and every other with one, then each lap left goes to the stint whose next lap is
 * quickest, the earlier stint on a tie. A stint's laps only get slower as its tyres age, so this
 * finds the quickest share with the first stint that long at least. Damage a stop puts right adds
 * `firstStintLossInSecondsPerLap` to every lap of the first stint.
 */
function fastestStints(
  sets: readonly { readonly compound: TyreCompound; readonly startingTyreAge: number }[],
  laps: number,
  costPerStopInSeconds: number,
  lapTimes: LapTimesByTyreAge,
  {
    firstStintLaps = 1,
    firstStintLossInSecondsPerLap = 0,
  }: {
    readonly firstStintLaps?: number;
    readonly firstStintLossInSecondsPerLap?: number;
  } = {},
): { stints: StintPlan[]; timeInSeconds: number } {
  /* A stint never reaches the last tyre age of the table: no set runs more laps than the race. */
  const lapInSeconds = (compound: TyreCompound, tyreAge: number) =>
    lapTimes[compound][tyreAge] ?? Infinity;
  const startingLaps = (index: number) =>
    index === 0 ? Math.min(firstStintLaps, laps - (sets.length - 1)) : 1;
  const stints = sets.map(({ compound, startingTyreAge }, index): StintPlan => {
    const lossInSecondsPerLap = index === 0 ? firstStintLossInSecondsPerLap : 0;
    return {
      compound,
      startingTyreAge,
      laps: startingLaps(index),
      lossInSecondsPerLap,
      nextLapInSeconds:
        lapInSeconds(compound, startingTyreAge + startingLaps(index)) + lossInSecondsPerLap,
    };
  });
  let timeInSeconds =
    (sets.length - 1) * costPerStopInSeconds + startingLaps(0) * firstStintLossInSecondsPerLap;
  for (const { compound, startingTyreAge, laps: lapsAtFirst } of stints) {
    for (let lap = 0; lap < lapsAtFirst; lap++) {
      timeInSeconds += lapInSeconds(compound, startingTyreAge + lap);
    }
  }

  const lapsGiven = stints.reduce((total, stint) => total + stint.laps, 0);
  for (let lapsLeft = laps - lapsGiven; lapsLeft > 0; lapsLeft--) {
    let quickest: StintPlan | undefined;
    for (const stint of stints) {
      if (!quickest || stint.nextLapInSeconds < quickest.nextLapInSeconds) quickest = stint;
    }
    if (!quickest) break;
    timeInSeconds += quickest.nextLapInSeconds;
    quickest.laps += 1;
    quickest.nextLapInSeconds =
      lapInSeconds(quickest.compound, quickest.startingTyreAge + quickest.laps) +
      quickest.lossInSecondsPerLap;
  }
  return { stints, timeInSeconds };
}

/*
 * A strategy's time over the race in the tyre model, in seconds: every stint's laps, from a tyre
 * age of 0, for a car with the top pace and no noise, plus what each stop costs.
 */
function strategyTimeInSeconds(
  { startingCompound, stops }: Strategy,
  circuit: Circuit,
  tyres: TyreBalance,
): number {
  const lapValues = circuitLapValues(circuit, tyres);
  let timeInSeconds = stops.length * stopCostInSeconds(circuit, tyres);
  let compound = startingCompound;
  let stintStartLap = 0;
  for (const stintEndLap of [...stops.map((stop) => stop.lap), circuit.laps]) {
    for (let tyreAge = 0; tyreAge < stintEndLap - stintStartLap; tyreAge++) {
      timeInSeconds += lapTime(
        { pace: MAX_RATING, compound, tyreAge, wetness: 0, ...lapValues, noise: 0 },
        tyres,
      );
    }
    compound = stops.find((stop) => stop.lap === stintEndLap)?.compound ?? compound;
    stintStartLap = stintEndLap;
  }
  return timeInSeconds;
}

/*
 * Stints as a strategy: the first stint's compound, then a stop at the end of each stint but the
 * last, the first stint starting after `lapsBefore` laps.
 */
function strategyOfStints(stints: readonly StintPlan[], lapsBefore: number): Strategy {
  const [first, ...later] = stints;
  if (!first) throw new RangeError('A plan has at least one stint');
  let lap = lapsBefore + first.laps;
  const stops = later.map(({ compound, laps }): PlannedStop => {
    const stop = { lap, compound };
    lap += laps;
    return stop;
  });
  return { startingCompound: first.compound, stops };
}

/**
 * The stops, each moved by a whole number of laps from -`maxShift` to +`maxShift`, picked by its
 * draw. None comes before `fromLap`. Each stop stays after the one before it and leaves at least a
 * lap for every stint after it, so the strategy keeps to the pit rules.
 */
export function shiftStops(
  stops: readonly PlannedStop[],
  { fromLap, laps }: { readonly fromLap: number; readonly laps: number },
  maxShift: number,
  drawForStop: (stopIndex: number) => number,
): PlannedStop[] {
  let previousLap = fromLap - 1;
  return stops.map((stop, stopIndex) => {
    const latestLap = laps - (stops.length - stopIndex);
    const lap = clamp(
      stop.lap + lapShift(drawForStop(stopIndex), maxShift),
      previousLap + 1,
      latestLap,
    );
    previousLap = lap;
    return { ...stop, lap };
  });
}

/* A whole number of laps from -`maxShift` to +`maxShift`, each as likely, picked by a roll. */
function lapShift(roll: number, maxShift: number): number {
  return Math.floor(roll * (2 * maxShift + 1)) - maxShift;
}
