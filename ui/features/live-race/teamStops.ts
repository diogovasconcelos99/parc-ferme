/**
 * What the player's team does with their stops when contact damages the car or the safety car comes
 * out. The race settles it on the lap itself, so the car's state only shows it from the line; the
 * player is told as it happens, while they can still overrule it.
 */
import type { CarState, RaceCall } from '../../../engine';
import { damageAt, damageToAnswerAt } from './damage';
import type { CarTimeline, RaceTimeline } from './raceTimeline';
import { safetyCarAt } from './safetyCarPeriods';

interface PlayerOnTrack {
  readonly car: CarTimeline;
  readonly lapsCompleted: number;
}

type Damages = Pick<RaceTimeline, 'safetyCarPeriods' | 'damages'>;

/**
 * The player's car as it stands at `raceTimeInSeconds`: as it last crossed the line, with any damage
 * done since and the stops its team now plans.
 */
export function playerCarAt(
  timeline: Damages,
  player: PlayerOnTrack,
  raceTimeInSeconds: number,
): CarState | undefined {
  const damaged = withDamageSinceLine(timeline, player, raceTimeInSeconds);
  return damaged && withSafetyCarStop(timeline, player, damaged, raceTimeInSeconds);
}

/*
 * A car with the damage done to it on the lap it is on, and the stops its team plans for it: the one
 * it makes on the lap, if any, and the ones left for after it.
 */
function withDamageSinceLine(
  timeline: Damages,
  player: PlayerOnTrack,
  raceTimeInSeconds: number,
): CarState | undefined {
  const { car, lapsCompleted } = player;
  const atLine = car.lapStates[lapsCompleted];
  if (!atLine) return undefined;
  const damage = damageAt(timeline, player, raceTimeInSeconds);
  if (damage === atLine.damage) return atLine;
  const lap = lapsCompleted + 1;
  const afterLap = car.lapStates[lap];
  /* The state after the lap may hold the answer to a safety car that is not out yet. */
  const isSafetyCarComing = timeline.safetyCarPeriods.some(
    ({ calledOnLap, calledAtInSeconds }) =>
      calledOnLap === lap && calledAtInSeconds > raceTimeInSeconds,
  );
  if (!afterLap || isSafetyCarComing) return { ...atLine, damage };
  return { ...atLine, damage, plannedStops: stopsFrom(afterLap, lap) };
}

/*
 * A car with its stops as they stand now the safety car is out: the one made on the lap its team
 * weighs one on, if any, and the ones left for after it.
 */
function withSafetyCarStop(
  { safetyCarPeriods }: Damages,
  { car, lapsCompleted }: PlayerOnTrack,
  carNow: CarState,
  raceTimeInSeconds: number,
): CarState {
  const safetyCar = safetyCarAt(safetyCarPeriods, raceTimeInSeconds);
  const lap = safetyCar?.firstPitEntryLaps[car.entry.driverId] ?? 0;
  const afterLap = car.lapStates[lap];
  if (!afterLap || lap <= lapsCompleted) return carNow;
  /* The car may already be boxing on an earlier lap, before the one its team weighs a stop on. */
  const stopsBefore = carNow.plannedStops.filter((planned) => planned.lap < lap);
  return { ...carNow, plannedStops: [...stopsBefore, ...stopsFrom(afterLap, lap)] };
}

/* The stop a car made on a lap, if any, and the ones it still planned after it. */
function stopsFrom({ stopsMade, plannedStops }: CarState, lap: number): CarState['plannedStops'] {
  return [...stopsMade.filter((made) => made.lap === lap), ...plannedStops];
}

/**
 * Whether what the car does on `lap` is the team's own answer to the safety car, or to damage done on
 * that lap: neither planned before it nor called for by the player.
 */
export function isTeamsChoice(
  timeline: Damages,
  car: CarTimeline,
  calls: readonly RaceCall[],
  { lap, raceTimeInSeconds }: { readonly lap: number; readonly raceTimeInSeconds: number },
): boolean {
  if (calls.some((call) => call.lap === lap)) return false;
  const { driverId } = car.entry;
  const safetyCar = safetyCarAt(timeline.safetyCarPeriods, raceTimeInSeconds);
  const isAboutSafetyCar = safetyCar?.firstPitEntryLaps[driverId] === lap;
  if (!isAboutSafetyCar && !damageToAnswerAt(timeline, driverId, lap, raceTimeInSeconds)) {
    return false;
  }
  const lapItHappenedOn = isAboutSafetyCar ? safetyCar.calledOnLap : lap;
  const plannedBefore = car.lapStates[lapItHappenedOn - 1]?.plannedStops ?? [];
  return !plannedBefore.some((stop) => stop.lap === lap);
}
