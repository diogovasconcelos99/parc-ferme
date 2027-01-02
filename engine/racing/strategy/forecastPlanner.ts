/**
 * The planner for a race with rain: the quickest stops for the laps a car has left, on the
 * forecast.
 *
 * Unlike on a dry track, when a stint is raced matters as much as how long it is. A stint's time is
 * what its tyres cost at their age plus what the track's wetness costs its compound, lap by lap.
 * Both are kept as running totals, so any stint is two subtractions. What is left of the race after
 * a stop depends only on the lap and the compounds the rules still ask for, so each of those is
 * planned once per forecast and shared by every car.
 */
import type { RaceBalance } from '../balance';
import { wingChangeInSeconds } from '../on-track/damage';
import type { Forecast } from '../weather/forecast';
import { lapTimesByTyreAge, type TyresOn } from './lapTimeTables';
import {
  DRY_COMPOUNDS,
  tyreCompoundSchema,
  type CarDamage,
  type Circuit,
  type PlannedStop,
  type TyreCompound,
} from '../schema';
import { meetsCompoundRule, stopCostInSeconds, wetTrackLossInSeconds } from './tyres';
import { wetnessOnLap } from '../weather/weather';

/** What to plan: the laps a car has left, on the set it is on. */
export interface ForecastPlanInput {
  /** The set the car is on, at its age at the start of `fromLap`. */
  readonly tyresOn: TyresOn;
  /** The first lap to plan. One past the last when none is left to race. */
  readonly fromLap: number;
  /** The compounds the car has raced on so far. */
  readonly usedCompounds: readonly TyreCompound[];
  readonly mostStops: number;
  /** No stop comes before this lap: by default `fromLap`. */
  readonly earliestStopLap?: number;
  /** What slows the car until a stop puts it right. */
  readonly damage?: CarDamage | null;
  /** Whether the plan must meet the two-compound rule. By default it must. */
  readonly meetsRules?: boolean;
}

/** The quickest plan for the laps a car has left. */
export interface ForecastPlan {
  readonly stops: readonly PlannedStop[];
  /** The time its laps and stops take in the tyre model, in seconds. */
  readonly timeInSeconds: number;
  /** Whether a stop of it puts a front wing or a blown tyre right. */
  readonly isRepairing: boolean;
}

/* The best end of a stint: the lap of the stop that ends it, or null to run it to the flag. */
interface StintEnd {
  readonly timeInSeconds: number;
  readonly stopLap: number | null;
}

/* The best new set for the laps from one on, and how its stint ends. */
interface NewSet extends StintEnd {
  readonly compound: TyreCompound;
}

/*
 * The best new sets with so many stops left, by `newSetKey`. Null when no plan can meet the rules, and
 * undefined until it is worked out.
 */
type NewSets = (NewSet | null | undefined)[];

/* What the planning for one forecast shares. */
interface Tables {
  readonly circuit: Circuit;
  readonly balance: RaceBalance;
  readonly stopCostInSeconds: number;
  /* By compound, the time its first laps take on a dry track, by how many they are. */
  readonly tyreTotals: Readonly<Record<TyreCompound, Float64Array>>;
  /* By compound, what water adds to its lap times from lap 1 to a lap, by that lap. */
  readonly wetTotals: Readonly<Record<TyreCompound, Float64Array>>;
  /* By the stops left, each worked out the first time it is asked for. */
  readonly newSets: NewSets[];
}

/*
 * The dry compounds a car has used, one bit each, while it still owes one. Once it meets the rules,
 * they no longer matter: `RULES_MET`.
 */
type CompoundsUsed = number;
const RULES_MET = 1 << DRY_COMPOUNDS.length;

const tablesByForecast = new WeakMap<Forecast, Tables>();

/** The quickest plan for the weather of a forecast. Null when no plan can meet the rules. */
export function quickestForecastPlan(
  {
    tyresOn,
    fromLap,
    usedCompounds,
    mostStops,
    earliestStopLap = fromLap,
    damage = null,
    meetsRules = true,
  }: ForecastPlanInput,
  forecast: Forecast,
  circuit: Circuit,
  balance: RaceBalance,
): ForecastPlan | null {
  const tables = tablesOf(forecast, circuit, balance);
  let used = meetsRules
    ? compoundsUsedOf([...usedCompounds, tyresOn.compound], balance.pitRules)
    : RULES_MET;
  const first = bestStintEnd(tables, tyresOn, fromLap, used, mostStops, {
    firstStopLap: Math.max(earliestStopLap, fromLap),
    damage,
  });
  if (!first) return null;

  const stops: PlannedStop[] = [];
  let { stopLap } = first;
  while (stopLap !== null) {
    const next = bestNewSet(tables, stopLap + 1, used, mostStops - stops.length - 1);
    if (!next) break;
    stops.push({ lap: stopLap, compound: next.compound });
    used = withCompound(used, next.compound, balance.pitRules);
    stopLap = next.stopLap;
  }
  const isRepairing =
    first.stopLap !== null &&
    damage !== null &&
    (damage.blownTyreInSecondsPerLap > 0 ||
      wingChangeInSeconds(damage, circuit.laps - first.stopLap, balance.damage) > 0);
  return { stops, timeInSeconds: first.timeInSeconds, isRepairing };
}

/* The tables for a forecast, worked out the first time they are asked for. */
function tablesOf(forecast: Forecast, circuit: Circuit, balance: RaceBalance): Tables {
  const known = tablesByForecast.get(forecast);
  if (known && known.circuit === circuit && known.balance === balance) return known;
  const { laps } = circuit;
  const lapTimes = lapTimesByTyreAge(circuit, balance.tyres);
  const totalsOf = (timeOfLap: (compound: TyreCompound, index: number) => number) => {
    const totals = (compound: TyreCompound) => {
      const running = new Float64Array(laps + 1);
      for (let index = 0; index < laps; index++) {
        running[index + 1] = (running[index] ?? 0) + timeOfLap(compound, index);
      }
      return running;
    };
    return {
      soft: totals('soft'),
      medium: totals('medium'),
      hard: totals('hard'),
      intermediate: totals('intermediate'),
      wet: totals('wet'),
    };
  };
  const tables: Tables = {
    circuit,
    balance,
    stopCostInSeconds: stopCostInSeconds(circuit, balance.tyres),
    tyreTotals: totalsOf((compound, tyreAge) => lapTimes[compound][tyreAge] ?? Infinity),
    /* What the wet tyres lose on a dry track is in their lap times already. */
    wetTotals: totalsOf(
      (compound, lapsBefore) =>
        wetTrackLossInSeconds(compound, wetnessOnLap(forecast, lapsBefore + 1), balance.tyres) -
        wetTrackLossInSeconds(compound, 0, balance.tyres),
    ),
    newSets: [],
  };
  tablesByForecast.set(forecast, tables);
  return tables;
}

/*
 * The best way to end a stint that starts on a lap: at the flag, or with a stop and the quickest
 * plan from there. Null when neither can meet the rules.
 */
function bestStintEnd(
  tables: Tables,
  { compound, tyreAge }: TyresOn,
  fromLap: number,
  used: CompoundsUsed,
  stopsLeft: number,
  { firstStopLap, damage }: { readonly firstStopLap: number; readonly damage: CarDamage | null },
): StintEnd | null {
  const { circuit, balance, stopCostInSeconds: stopCost } = tables;
  const { laps } = circuit;
  const tyreTotals = tables.tyreTotals[compound];
  const wetTotals = tables.wetTotals[compound];
  const wingLoss = damage?.frontWingInSecondsPerLap ?? 0;
  const lossPerLap = wingLoss + (damage?.blownTyreInSecondsPerLap ?? 0);
  const before = (tyreTotals[tyreAge] ?? 0) + (wetTotals[fromLap - 1] ?? 0);
  const timeTo = (lap: number) => {
    const stintLaps = lap - fromLap + 1;
    return (
      (tyreTotals[tyreAge + stintLaps] ?? Infinity) +
      (wetTotals[lap] ?? 0) -
      before +
      lossPerLap * stintLaps
    );
  };

  let timeInSeconds = used === RULES_MET ? timeTo(laps) : Infinity;
  let stopLap: number | null = null;
  if (stopsLeft > 0) {
    /* Most plans are known by now, so they are read here: this runs for every lap of every stint. */
    const newSets = newSetsOf(tables, stopsLeft - 1);
    for (let lap = firstStopLap; lap < laps; lap++) {
      let next = newSets[newSetKey(lap + 1, used)];
      if (next === undefined) next = bestNewSet(tables, lap + 1, used, stopsLeft - 1);
      if (!next) continue;
      let withStop = timeTo(lap) + stopCost + next.timeInSeconds;
      if (wingLoss > 0) {
        /* A new wing at the stop, or the damaged one to the flag. */
        withStop +=
          wingChangeInSeconds(damage, laps - lap, balance.damage) || wingLoss * (laps - lap);
      }
      if (withStop < timeInSeconds) {
        timeInSeconds = withStop;
        stopLap = lap;
      }
    }
  }
  return timeInSeconds === Infinity ? null : { timeInSeconds, stopLap };
}

function newSetKey(fromLap: number, used: CompoundsUsed): number {
  return fromLap * (RULES_MET + 1) + used;
}

function newSetsOf({ circuit, newSets }: Tables, stopsLeft: number): NewSets {
  /* Filled from the start, as an array with holes is slower to read. */
  return (newSets[stopsLeft] ??= new Array<NewSet | null | undefined>(
    newSetKey(circuit.laps + 1, 0),
  ).fill(undefined));
}

/* The quickest new set to race from a lap on, with its stops still to come. */
function bestNewSet(
  tables: Tables,
  fromLap: number,
  used: CompoundsUsed,
  stopsLeft: number,
): NewSet | null {
  const { balance } = tables;
  const newSets = newSetsOf(tables, stopsLeft);
  const key = newSetKey(fromLap, used);
  const known = newSets[key];
  if (known !== undefined) return known;
  let best: NewSet | null = null;
  for (const compound of tyreCompoundSchema.options) {
    const end = bestStintEnd(
      tables,
      { compound, tyreAge: 0 },
      fromLap,
      withCompound(used, compound, balance.pitRules),
      stopsLeft,
      { firstStopLap: fromLap, damage: null },
    );
    if (end && (!best || end.timeInSeconds < best.timeInSeconds)) best = { ...end, compound };
  }
  newSets[key] = best;
  return best;
}

function compoundsUsedOf(
  compounds: readonly TyreCompound[],
  pitRules: RaceBalance['pitRules'],
): CompoundsUsed {
  if (meetsCompoundRule(compounds, pitRules)) return RULES_MET;
  let used = 0;
  for (const [index, compound] of DRY_COMPOUNDS.entries()) {
    if (compounds.includes(compound)) used |= 1 << index;
  }
  return used;
}

/* The compounds used with one more. */
function withCompound(
  used: CompoundsUsed,
  compound: TyreCompound,
  pitRules: RaceBalance['pitRules'],
): CompoundsUsed {
  if (used === RULES_MET) return RULES_MET;
  const before = DRY_COMPOUNDS.filter((_, index) => (used & (1 << index)) !== 0);
  return compoundsUsedOf([...before, compound], pitRules);
}
