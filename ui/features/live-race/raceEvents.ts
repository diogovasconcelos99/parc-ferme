/** What the live race tells the player about as it happens, as toasts. */
import { fastestLapsOf, type FastestLap } from './fastestLaps';
import { raceIncidentsOf, type RaceIncident } from './incidents';
import type { RaceTimeline } from './raceTimeline';

export type RaceEvent = RaceIncident | FastestLap;

/**
 * Someone always sets the fastest lap on lap 1, and it can change hands car by car as the field
 * crosses the line, so it is only worth telling from the lap after.
 */
const FIRST_LAP_TOLD = 2;

/** The race's incidents and its new fastest laps, in the order they happen on screen. */
export function raceEventsOf(timeline: RaceTimeline): readonly RaceEvent[] {
  const fastestLaps = fastestLapsOf(timeline).filter(({ lap }) => lap >= FIRST_LAP_TOLD);
  return [...raceIncidentsOf(timeline), ...fastestLaps].sort(
    (a, b) => a.timeInSeconds - b.timeInSeconds,
  );
}
