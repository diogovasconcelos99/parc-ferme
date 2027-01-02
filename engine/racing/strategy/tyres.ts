/**
 * The tyre model: how a car's pace, its compound, the age of its tyres and a wet track make a lap
 * time, and where a set falls off its cliff. The race state builds on it.
 */
import { integerPower, MAX_RATING } from '../../shared';
import type { RaceBalance, TyreBalance } from '../balance';
import {
  DRY_COMPOUNDS,
  tyreCompoundSchema,
  type CarState,
  type Circuit,
  type TyreCompound,
} from '../schema';

/** The tyre stress the compound values are written for: its wear multiplier is 1. */
const REFERENCE_TYRE_STRESS = 3;

/** What a circuit brings to every lap run on it. */
export interface CircuitLapValues {
  /** The lap of a car with the top pace on fresh softs with no noise, in seconds. */
  readonly referenceLapInSeconds: number;
  /**
   * How fast the circuit wears tyres, from `wearMultiplier`: 1 at the reference tyre stress and
   * lap.
   */
  readonly circuitWearMultiplier: number;
}

export interface LapInput extends CircuitLapValues {
  /** The car's race pace, in rating points: higher is faster. */
  readonly pace: number;
  readonly compound: TyreCompound;
  /** The laps the set has already done: 0 on the first lap of a fresh set. */
  readonly tyreAge: number;
  /** How wet the track is on the lap, from 0 (dry) to 1. */
  readonly wetness: number;
  /** This lap's randomness, in seconds, drawn by the caller. */
  readonly noise: number;
}

/**
 * How fast tyres wear at a circuit, for each lap, against one of the reference tyre stress and the
 * balance's reference lap. Each step of stress above the reference multiplies the wear by
 * `stressWearFactor`, and each step below divides by it. A longer lap also wears them more, and a
 * shorter one less, by `lapTimeWearShare` of how much longer or shorter it is. It goes by the
 * circuit's lap, not each car's own, so slow laps wear tyres no more than quick ones.
 */
export function wearMultiplier(
  { tyreStress, referenceLapInSeconds }: Pick<Circuit, 'tyreStress' | 'referenceLapInSeconds'>,
  tyres: Pick<TyreBalance, 'stressWearFactor' | 'lapTimeWearShare' | 'referenceLapInSeconds'>,
): number {
  const stressWear = integerPower(tyres.stressWearFactor, tyreStress - REFERENCE_TYRE_STRESS);
  const lapTimeRatio =
    (referenceLapInSeconds ?? tyres.referenceLapInSeconds) / tyres.referenceLapInSeconds;
  return stressWear * (1 + tyres.lapTimeWearShare * (lapTimeRatio - 1));
}

/**
 * A circuit's lap values, worked out once for the circuit rather than on every lap. A circuit
 * without a reference lap of its own uses the balance's.
 */
export function circuitLapValues(
  circuit: Pick<Circuit, 'tyreStress' | 'referenceLapInSeconds'>,
  tyres: Pick<TyreBalance, 'stressWearFactor' | 'lapTimeWearShare' | 'referenceLapInSeconds'>,
): CircuitLapValues {
  return {
    referenceLapInSeconds: circuit.referenceLapInSeconds ?? tyres.referenceLapInSeconds,
    circuitWearMultiplier: wearMultiplier(circuit, tyres),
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

/** Whether a compound is for a wet track: intermediates or full wets. */
export function isWetCompound(compound: TyreCompound): boolean {
  return compound === 'intermediate' || compound === 'wet';
}

/**
 * What a track this wet adds to a lap on a compound, in seconds, whatever the tyres' age: nothing
 * for slicks on a dry one. It grows in a straight line, steepest for slicks and least for full wets,
 * and the lines cross where the balance says one tyre becomes quicker than the other.
 */
export function wetTrackLossInSeconds(
  compound: TyreCompound,
  wetness: number,
  { wetTrack }: Pick<TyreBalance, 'wetTrack'>,
): number {
  const { slickLossInSeconds, intermediateLossInSeconds, wetLossInSeconds } = wetTrack;
  if (!isWetCompound(compound)) return slickLossInSeconds * wetness;
  const { wetFrom, veryWetFrom } = wetTrack;
  const atWet = slickLossInSeconds * wetFrom;
  if (compound === 'intermediate') return atWet + intermediateLossInSeconds * (wetness - wetFrom);
  const atVeryWet = atWet + intermediateLossInSeconds * (veryWetFrom - wetFrom);
  return atVeryWet + wetLossInSeconds * (wetness - veryWetFrom);
}

/** The quickest tyre of the two for a wet track, or null where slicks are quicker than both. */
export function wetTyreFor(
  wetness: number,
  { wetTrack }: Pick<TyreBalance, 'wetTrack'>,
): 'intermediate' | 'wet' | null {
  if (wetness < wetTrack.wetFrom) return null;
  return wetness < wetTrack.veryWetFrom ? 'intermediate' : 'wet';
}

/** Whether a change of tyres is one for the weather: to or from intermediates or full wets. */
export function isChangeForWeather(from: TyreCompound, to: TyreCompound): boolean {
  return from !== to && (isWetCompound(from) || isWetCompound(to));
}

/** Whether a wetter tyre is the quicker one on a track this wet. */
export function isWrongTyreForWet(
  compound: TyreCompound,
  wetness: number,
  { wetTrack }: Pick<TyreBalance, 'wetTrack'>,
): boolean {
  if (compound === 'wet') return false;
  return wetness >= (compound === 'intermediate' ? wetTrack.veryWetFrom : wetTrack.wetFrom);
}

/**
 * One lap's time, in seconds. A car with the top pace on fresh softs and no noise laps in
 * `referenceLapInSeconds`, and everything else adds to it: the pace it lacks, its compound, its
 * tyre wear and a wet track. Wear counts in worn laps, the tyre age stretched by the circuit's wear
 * multiplier, so a circuit that is harder on tyres both wears them faster and brings their cliff
 * sooner.
 */
export function lapTime(
  {
    pace,
    compound,
    tyreAge,
    wetness,
    referenceLapInSeconds,
    circuitWearMultiplier,
    noise,
  }: LapInput,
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
    wetTrackLossInSeconds(compound, wetness, tyres) +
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

/* How many laps a new set starts before its cliff: every lap after them is past it. */
function lapsBeforeCliff(
  compound: TyreCompound,
  circuitWearMultiplier: number,
  tyres: Pick<TyreBalance, 'compounds'>,
): number {
  /* The highest tyre age at the start of a lap that keeps the whole lap before the cliff. */
  const lastAgeBeforeCliff = Math.floor(
    tyres.compounds[compound].cliffLap / circuitWearMultiplier + CLIFF_ROUNDING_LEEWAY,
  );
  /* Its first lap starts at a tyre age of 0. */
  return lastAgeBeforeCliff + 1;
}

/** What a car can expect of a new set of one compound at a circuit. */
export interface TyreEstimate {
  readonly compound: TyreCompound;
  /** The set's first lap, in seconds. */
  readonly newTyreLapInSeconds: number;
  /** What each lap after it adds until the cliff, in seconds. */
  readonly wearInSecondsPerLap: number;
  /** The laps the set runs before its cliff. It can be more than the race has. */
  readonly lapsBeforeCliff: number;
}

/**
 * What a car of this race pace can expect of each compound at a circuit on a track this wet, softest
 * first, by the tyre model alone: no traffic, no noise and no out-lap on cold tyres. Intermediates and
 * full wets are left out on a dry one, unless `compounds` says which to give.
 */
export function tyreEstimates(
  pace: number,
  circuit: Pick<Circuit, 'tyreStress' | 'referenceLapInSeconds'>,
  tyres: TyreBalance,
  wetness: number,
  compounds: readonly TyreCompound[] = wetness > 0 ? tyreCompoundSchema.options : DRY_COMPOUNDS,
): TyreEstimate[] {
  const lapValues = circuitLapValues(circuit, tyres);
  const { circuitWearMultiplier } = lapValues;
  return compounds.map((compound) => ({
    compound,
    newTyreLapInSeconds: lapTime(
      { pace, compound, tyreAge: 0, wetness, ...lapValues, noise: 0 },
      tyres,
    ),
    wearInSecondsPerLap: tyres.compounds[compound].wearInSecondsPerLap * circuitWearMultiplier,
    lapsBeforeCliff: lapsBeforeCliff(compound, circuitWearMultiplier, tyres),
  }));
}

/** The compound a car is on: its latest stop's, or the one it started on. */
export function currentCompound(
  car: Pick<CarState, 'startingCompound' | 'stopsMade'>,
): TyreCompound | null {
  return car.stopsMade.at(-1)?.compound ?? car.startingCompound;
}

/** The compounds a car has raced on so far, the one it is on included, each once. */
export function compoundsUsed(
  car: Pick<CarState, 'startingCompound' | 'stopsMade'>,
): TyreCompound[] {
  const compounds = new Set<TyreCompound>();
  if (car.startingCompound !== null) compounds.add(car.startingCompound);
  for (const stop of car.stopsMade) compounds.add(stop.compound);
  return [...compounds];
}

/**
 * Whether these compounds meet the two-compound rule: enough different dry ones, or any intermediates
 * or full wets, which exempt the car. They are those a car has raced on, or will by its plan.
 */
export function meetsCompoundRule(
  compounds: readonly TyreCompound[],
  { minimumDryCompounds }: RaceBalance['pitRules'],
): boolean {
  return new Set(compounds).size >= minimumDryCompounds || compounds.some(isWetCompound);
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
  circuit: Pick<Circuit, 'tyreStress' | 'referenceLapInSeconds'>,
  tyres: TyreBalance,
): number | null {
  const compound = currentCompound(car);
  if (compound === null || car.retiredOnLap !== null) return null;
  /* The laps run before the set went on: its first lap is the one after. */
  const lapsBeforeTheSet = lapsCompleted - car.tyreAge;
  const circuitWearMultiplier = wearMultiplier(circuit, tyres);
  return lapsBeforeTheSet + lapsBeforeCliff(compound, circuitWearMultiplier, tyres);
}
