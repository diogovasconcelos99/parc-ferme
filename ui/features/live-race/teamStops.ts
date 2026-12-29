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
 * The player's car as it last crossed the line, with the stop its team makes on this lap or the
 * next now the safety car is out, if any, and the stops it leaves for after it.
 */
export function withTeamStop(
  { safetyCarPeriods }: Pick<RaceTimeline, 'safetyCarPeriods'>,
  { car, lapsCompleted }: PlayerOnTrack,
  raceTimeInSeconds: number,
): CarState | undefined {
  const atLine = car.lapStates[lapsCompleted];
  const safetyCar = safetyCarAt(safetyCarPeriods, raceTimeInSeconds);
  if (!atLine || !safetyCar) return atLine;
  for (const lap of [lapsCompleted + 1, lapsCompleted + 2]) {
    if (atLine.plannedStops.some((planned) => planned.lap === lap)) continue;
    const afterLap = lap <= safetyCar.lastLap ? car.lapStates[lap] : undefined;
    const stop = afterLap?.stopsMade.find((made) => made.lap === lap);
    if (!afterLap || !stop) continue;
    /* The car may already be boxing on this lap, before a stop its team makes on the next. */
    const stopsBefore = atLine.plannedStops.filter((planned) => planned.lap < lap);
    return { ...atLine, plannedStops: [...stopsBefore, stop, ...afterLap.plannedStops] };
  }
  return atLine;
}

/**
 * Whether a stop on `lap` is the team's own idea: neither planned before the safety car came out nor
 * called for by the player.
 */
export function isTeamStop(
  { safetyCarPeriods }: Pick<RaceTimeline, 'safetyCarPeriods'>,
  car: CarTimeline,
  calls: readonly RaceCall[],
  { lap, raceTimeInSeconds }: { readonly lap: number; readonly raceTimeInSeconds: number },
): boolean {
  const safetyCar = safetyCarAt(safetyCarPeriods, raceTimeInSeconds);
  if (!safetyCar || calls.some((call) => call.lap === lap)) return false;
  const plannedBefore = car.lapStates[safetyCar.calledOnLap - 1]?.plannedStops ?? [];
  return !plannedBefore.some((stop) => stop.lap === lap);
}
