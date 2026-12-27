/**
 * The tyre model: how a car's pace, its compound and the age of its tyres make a lap time, and
 * where a set falls off its cliff. The race state builds on it.
 */
import { integerPower, MAX_RATING } from '../shared';
import type { TyreBalance } from './balance';
import type { CarState, Circuit, TyreCompound } from './schema';

/** The tyre stress the compound values are written for: its wear multiplier is 1. */
const REFERENCE_TYRE_STRESS = 3;

/** What a circuit brings to every lap run on it. */
export interface CircuitLapValues {
  /** The lap of a car with the top pace on fresh softs with no noise, in seconds. */
  readonly referenceLapInSeconds: number;
  /**
   * How fast the circuit wears tyres, from `wearMultiplier`: 1 at the reference tyre stress.
   */
  readonly circuitWearMultiplier: number;
}

export interface LapInput extends CircuitLapValues {
  /** The car's race pace, in rating points: higher is faster. */
  readonly pace: number;
  readonly compound: TyreCompound;
  /** The laps the set has already done: 0 on the first lap of a fresh set. */
  readonly tyreAge: number;
  /** This lap's randomness, in seconds, drawn by the caller. */
  readonly noise: number;
}

/**
 * How fast tyres wear at a circuit, against one of the reference tyre stress: each step of stress
 * above it multiplies the wear by `stressWearFactor`, and each step below divides by it.
 */
export function wearMultiplier(
  tyreStress: number,
  tyres: Pick<TyreBalance, 'stressWearFactor'>,
): number {
  return integerPower(tyres.stressWearFactor, tyreStress - REFERENCE_TYRE_STRESS);
}

/**
 * A circuit's lap values, worked out once for the circuit rather than on every lap. A circuit
 * without a reference lap of its own uses the balance's.
 */
export function circuitLapValues(
  { tyreStress, referenceLapInSeconds }: Pick<Circuit, 'tyreStress' | 'referenceLapInSeconds'>,
  tyres: Pick<TyreBalance, 'stressWearFactor' | 'referenceLapInSeconds'>,
): CircuitLapValues {
  return {
    referenceLapInSeconds: referenceLapInSeconds ?? tyres.referenceLapInSeconds,
    circuitWearMultiplier: wearMultiplier(tyreStress, tyres),
  };
}

/** Whether a set this old is past its cliff at a circuit that wears tyres this fast. */
export function isPastCliff(
  { compound, tyreAge }: Pick<LapInput, 'compound' | 'tyreAge'>,
  circuitWearMultiplier: number,
  tyres: Pick<TyreBalance, 'compounds'>,
): boolean {
  return tyreAge * circuitWearMultiplier > tyres.compounds[compound].cliffLap;
}

/**
 * One lap's time, in seconds. A car with the top pace on fresh softs and no noise laps in
 * `referenceLapInSeconds`, and everything else adds to it: the pace it lacks, its compound, and its
 * tyre wear. Wear counts in worn laps, the tyre age stretched by the circuit's wear multiplier, so a
 * circuit that is harder on tyres both wears them faster and brings their cliff sooner.
 */
export function lapTime(
  { pace, compound, tyreAge, referenceLapInSeconds, circuitWearMultiplier, noise }: LapInput,
  tyres: TyreBalance,
): number {
  const { paceOffsetInSeconds, wearInSecondsPerLap, cliffLap, dropOffInSecondsPerLap } =
    tyres.compounds[compound];
  const wornLaps = tyreAge * circuitWearMultiplier;
  const lapsPastCliff = Math.max(0, wornLaps - cliffLap);
  return (
    referenceLapInSeconds +
    tyres.pacePointInSeconds * (MAX_RATING - pace) +
    paceOffsetInSeconds +
    wearInSecondsPerLap * wornLaps +
    dropOffInSecondsPerLap * lapsPastCliff +
    noise
  );
}

/**
 * What a stop costs a car over the race, in seconds, for comparing plans: the circuit's pit loss and
 * what the new set loses on its out-lap.
 */
export function stopCostInSeconds(
  { pitLossInSeconds }: Pick<Circuit, 'pitLossInSeconds'>,
  { outLapLossInSeconds = 0 }: Pick<TyreBalance, 'outLapLossInSeconds'>,
): number {
  return pitLossInSeconds + outLapLossInSeconds;
}

/*
 * Leeway for dividing the cliff by the wear multiplier: a cliff that falls exactly on a lap must
 * not slip to the lap before through rounding.
 */
const CLIFF_ROUNDING_LEEWAY = 1e-9;

/** The compound a car is on: its latest stop's, or the one it started on. */
export function currentCompound(
  car: Pick<CarState, 'startingCompound' | 'stopsMade'>,
): TyreCompound | null {
  return car.stopsMade.at(-1)?.compound ?? car.startingCompound;
}

/**
 * The last lap the set a car is on starts before its cliff (in worn laps, the compound's
 * `cliffLap`), after `lapsCompleted` laps of the race: from the lap after it, the set is past its
 * cliff, and every lap costs the compound's drop-off on top of its wear. Nothing forces a stop
 * there. It can be after the race's last lap, or before the next one for a set already past it.
 * Null for a car that has retired or has no tyres yet.
 */
export function lastLapBeforeCliff(
  car: Pick<CarState, 'startingCompound' | 'stopsMade' | 'tyreAge' | 'retiredOnLap'>,
  lapsCompleted: number,
  circuit: Pick<Circuit, 'tyreStress'>,
  tyres: TyreBalance,
): number | null {
  const compound = currentCompound(car);
  if (compound === null || car.retiredOnLap !== null) return null;
  const { cliffLap } = tyres.compounds[compound];
  /* The highest tyre age at the start of a lap that keeps the whole lap before the cliff. */
  const lastAgeBeforeCliff = Math.floor(
    cliffLap / wearMultiplier(circuit.tyreStress, tyres) + CLIFF_ROUNDING_LEEWAY,
  );
  /* The laps run before the set went on: its first lap is the one after. */
  const lapsBeforeTheSet = lapsCompleted - car.tyreAge;
  return lapsBeforeTheSet + lastAgeBeforeCliff + 1;
}
