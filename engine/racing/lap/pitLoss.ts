/** What a stop costs a car on a lap, with any front wing to change and penalty to serve. */
import type { RaceBalance } from '../balance';
import { wingChangeInSeconds } from '../on-track/damage';
import { pendingPenaltyInSeconds } from '../on-track/penalties';
import { lastLapPitLossInSeconds } from '../on-track/safetyCar';
import type { CarState, SafetyCar } from '../schema';
import { isStoppingOn, type LapRun, type WorkingRace } from './lapRun';

/** How much longer than a normal stop one on a lap takes: a new front wing, and any penalty to serve. */
export function extraStopInSeconds(
  { circuit, penalties }: Pick<WorkingRace, 'circuit' | 'penalties'>,
  lap: number,
  { entry, damage }: Pick<CarState, 'entry' | 'damage'>,
  balance: Pick<RaceBalance, 'damage'>,
): number {
  return (
    wingChangeInSeconds(damage, circuit.laps - lap, balance.damage) +
    pendingPenaltyInSeconds(penalties, entry.driverId)
  );
}

/** What a stop on a lap raced to the pit entry costs a car there. */
export function racedPitLossInSeconds(
  race: Pick<WorkingRace, 'circuit' | 'penalties'>,
  lap: number,
  car: Pick<CarState, 'entry' | 'damage'>,
  balance: RaceBalance,
): number {
  return race.circuit.pitLossInSeconds + extraStopInSeconds(race, lap, car, balance);
}

/** What a stop costs a car on the lap being run, which it reached the pit entry of already. */
export function pitLossOf(
  race: WorkingRace,
  safetyCar: Pick<SafetyCar, 'calledAtInSeconds'>,
  { car, damage }: Pick<LapRun, 'car' | 'damage'>,
  lap: number,
  balance: RaceBalance,
): number {
  const { circuit } = race;
  return (
    lastLapPitLossInSeconds({ circuit, safetyCar }, car, balance.safetyCar) +
    extraStopInSeconds(race, lap, { entry: car.entry, damage }, balance)
  );
}

/** Changes a car's stops and damage part way through a lap raced to the pit entry. */
export function changeLap(
  run: LapRun,
  { plannedStops, damage }: Pick<LapRun, 'plannedStops' | 'damage'>,
  race: WorkingRace,
  lap: number,
  balance: RaceBalance,
): void {
  run.plannedStops = plannedStops;
  run.damage = damage;
  run.pitting = isStoppingOn(run, lap);
  const { entry } = run.car;
  const pitLossInSeconds = run.pitting
    ? racedPitLossInSeconds(race, lap, { entry, damage }, balance)
    : 0;
  run.cleanAirFinishInSeconds += pitLossInSeconds - run.pitLossInSeconds;
  run.pitLossInSeconds = pitLossInSeconds;
}
