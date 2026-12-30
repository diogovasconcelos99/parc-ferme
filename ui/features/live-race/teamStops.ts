/**
 * What the player's team does with their stops when the safety car comes out. The race settles it
 * on the lap itself, so the car's state only shows it from the line; the player is told as soon as
 * the safety car is out, while they can still overrule it.
 */
import type { CarState, RaceCall } from '../../../engine';
import type { CarTimeline, RaceTimeline } from './raceTimeline';
import { safetyCarAt } from './safetyCarPeriods';

interface PlayerOnTrack {
  readonly car: CarTimeline;
  readonly lapsCompleted: number;
}

/**
 * The player's car as it last crossed the line, with its stops as they stand now the safety car is
 * out: the one made on the lap its team weighs one on, if any, and the ones left for after it.
 */
export function withTeamStop(
  { safetyCarPeriods }: Pick<RaceTimeline, 'safetyCarPeriods'>,
  { car, lapsCompleted }: PlayerOnTrack,
  raceTimeInSeconds: number,
): CarState | undefined {
  const atLine = car.lapStates[lapsCompleted];
  const safetyCar = safetyCarAt(safetyCarPeriods, raceTimeInSeconds);
  const lap = safetyCar?.firstPitEntryLaps[car.entry.driverId] ?? 0;
  const afterLap = car.lapStates[lap];
  if (!atLine || !afterLap || lap <= lapsCompleted) return atLine;
  /* The car may already be boxing on an earlier lap, before the one its team weighs a stop on. */
  const stopsBefore = atLine.plannedStops.filter((planned) => planned.lap < lap);
  const stopOnLap = afterLap.stopsMade.filter((made) => made.lap === lap);
  return { ...atLine, plannedStops: [...stopsBefore, ...stopOnLap, ...afterLap.plannedStops] };
}

/**
 * Whether what the car does on `lap` is the team's own answer to the safety car: neither planned
 * before it came out nor called for by the player.
 */
export function isTeamsChoice(
  { safetyCarPeriods }: Pick<RaceTimeline, 'safetyCarPeriods'>,
  car: CarTimeline,
  calls: readonly RaceCall[],
  { lap, raceTimeInSeconds }: { readonly lap: number; readonly raceTimeInSeconds: number },
): boolean {
  const safetyCar = safetyCarAt(safetyCarPeriods, raceTimeInSeconds);
  if (safetyCar?.firstPitEntryLaps[car.entry.driverId] !== lap) return false;
  if (calls.some((call) => call.lap === lap)) return false;
  const plannedBefore = car.lapStates[safetyCar.calledOnLap - 1]?.plannedStops ?? [];
  return !plannedBefore.some((stop) => stop.lap === lap);
}
