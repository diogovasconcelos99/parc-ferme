/**
 * A race while a lap of it is being run: the working copies the files here change, and one car's lap.
 */
import { floatAtDraw } from '../../shared';
import type { BattleRun } from '../on-track/battles';
import {
  firstSafetyCarDrawOfLap,
  SAFETY_CAR_DRAWS_PER_CAR_LAP,
  SAFETY_CAR_DRAWS_PER_LAP,
} from '../raceDraws';
import type { CarDamage, CarState, PlannedStop, RaceState, Strategy } from '../schema';

/** A race state while a lap is being worked out: the same data, which `advanceLap` may change. */
export type WorkingCar = { -readonly [Key in keyof CarState]: CarState[Key] };

export interface WorkingRace extends Omit<
  RaceState,
  | 'cars'
  | 'lapsCompleted'
  | 'lastLapMoves'
  | 'lastLapIncidents'
  | 'safetyCar'
  | 'safetyCars'
  | 'redFlag'
  | 'redFlags'
  | 'penalties'
  | 'blueFlags'
  | 'fastestLap'
> {
  lastLapMoves?: RaceState['lastLapMoves'];
  lastLapIncidents?: RaceState['lastLapIncidents'];
  safetyCar?: RaceState['safetyCar'];
  safetyCars: RaceState['safetyCars'];
  redFlag?: RaceState['redFlag'];
  redFlags: RaceState['redFlags'];
  penalties: RaceState['penalties'];
  blueFlags: RaceState['blueFlags'];
  fastestLap: RaceState['fastestLap'];
  lapsCompleted: number;
  cars: WorkingCar[];
}

/** One running car's lap. */
export interface LapRun extends BattleRun {
  readonly car: WorkingCar;
  /*
   * A safety car called on the lap, or damage from a contact on it, may send the car into the pits
   * or change what its stop costs. The car itself takes its new stops and damage at the line.
   */
  pitting: boolean;
  pitLossInSeconds: number;
  plannedStops: readonly PlannedStop[];
  damage: CarDamage | null;
  blueFlagLosses?: BattleRun['blueFlagLosses'];
}

/** What a lap needs to know besides the race. */
export interface LapOptions {
  /** A driver whose player has made a call for this lap: their team leaves their stop on it alone. */
  readonly calledDriverId?: string | undefined;
  /** The player's call in place of what their team would do about the safety car, if any. */
  readonly safetyCarCall?: PlayerSafetyCarCall | undefined;
  /**
   * A driver on the stops they chose in a race suspension: their team does not plan them again for
   * the weather.
   */
  readonly chosenStopsDriverId?: string | undefined;
  /**
   * What the player restarts on if the race is suspended at the end of this lap, in place of their
   * team's plan.
   */
  readonly restartChoice?: PlayerRestartChoice | undefined;
  /** When the winner takes the flag, near the end of the race. Without it every car runs the lap. */
  readonly finish?: FinishOptions | undefined;
}

/** What a lap knows of the winner taking the flag. */
export interface FinishOptions {
  /** A car yet to start the lap by then has finished its race on the lap before. */
  readonly flagAtInSeconds: number;
  /** Nothing that happens from then on brings out the safety car. */
  readonly noSafetyCarFromInSeconds: number;
}

/** The tyre and stops a player chose in a race suspension. */
export interface PlayerRestartChoice {
  readonly driverId: string;
  /** The lap the red flag was called on: the choice is for no other. */
  readonly calledOnLap: number;
  readonly plan: Strategy;
}

/** What a player has their team do about a safety car, which the team then does not weigh itself. */
export interface PlayerSafetyCarCall {
  readonly driverId: string;
  /**
   * The car's stops from the pit entry of this lap on, when it is the lap the safety car is called on
   * and the one the call is for. They change nothing before the pit entry, so the lap up to the call
   * is the very one the player saw, and the safety car comes out just the same.
   */
  readonly stopsFromPitEntry?: readonly PlannedStop[] | undefined;
}

/**
 * Whether a car runs the race's next lap: it is still running, and the winner has not taken the flag
 * before it starts the lap. One that did not start a lap never starts another.
 */
export function startsNextLap(
  { lapsCompleted }: Pick<RaceState, 'lapsCompleted'>,
  car: Pick<CarState, 'retiredOnLap' | 'lapsCompleted' | 'raceTimeInSeconds'>,
  { flagAtInSeconds }: Pick<FinishOptions, 'flagAtInSeconds'> = { flagAtInSeconds: Infinity },
): boolean {
  return (
    car.retiredOnLap === null &&
    car.lapsCompleted === lapsCompleted &&
    car.raceTimeInSeconds < flagAtInSeconds
  );
}

export function isStoppingOn(
  { plannedStops }: Pick<CarState, 'plannedStops'>,
  lap: number,
): boolean {
  return plannedStops[0]?.lap === lap;
}

/** Clears what the lap before left for a car's timing, and for showing its plan. */
export function clearLastStop(car: WorkingCar): void {
  if (car.lastLapPitEntryInSeconds !== undefined) car.lastLapPitEntryInSeconds = undefined;
  if (car.lastLapExtraStopInSeconds !== undefined) car.lastLapExtraStopInSeconds = undefined;
  if (car.stopsBeforeSafetyCar !== undefined) car.stopsBeforeSafetyCar = undefined;
}

/** One of a car's own rolls for the safety car on a lap: `draw` counts them from 0. */
export function safetyCarRollOf(
  { seed, circuit, cars }: Pick<RaceState, 'seed' | 'circuit' | 'cars'>,
  lap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
  draw: number,
): number {
  return floatAtDraw(
    seed,
    firstSafetyCarDrawOfLap(cars.length, circuit.laps, lap) +
      SAFETY_CAR_DRAWS_PER_LAP +
      gridSlot * SAFETY_CAR_DRAWS_PER_CAR_LAP +
      draw,
  );
}
