/**
 * What the player's team does with their stops when contact damages the car, the safety car comes out,
 * the weather changes or it has a penalty to serve. For the first two the race settles it on the lap
 * itself, so the car's state only shows it from the line; the player is told as it happens, while they
 * can still overrule it.
 */
import type { CarState, RaceCall } from '../../../../engine';
import { damageAt, damageToAnswerAt } from '../timeline/damage';
import { carStateAt, type CarTimeline, type RaceTimeline } from '../timeline/raceTimeline';
import { redFlagAt } from '../timeline/redFlagPeriods';
import { safetyCarAt } from '../timeline/safetyCarPeriods';
import type { WeatherCall } from '../timeline/weatherCalls';

interface PlayerOnTrack {
  readonly car: CarTimeline;
  readonly lapsCompleted: number;
}

type Damages = Pick<RaceTimeline, 'safetyCarPeriods' | 'redFlagPeriods' | 'damages'>;

/** The time on the race clock, and whether the race is under way: both are 0 s on the grid. */
export interface RaceNow {
  readonly raceTimeInSeconds: number;
  readonly started: boolean;
}

/**
 * The player's car as it stands at `raceTimeInSeconds`: as it last crossed the line, with any damage
 * done since and the stops its team now plans. On the grid, those are the ones from before the race, as
 * the forecast is not out yet. From a red flag to the restart, they are the ones left of its old plan:
 * the race stops before any other, and its team plans again before the restart.
 */
export function playerCarAt(
  timeline: Damages & Pick<RaceTimeline, 'forecastPlan'>,
  player: PlayerOnTrack,
  { raceTimeInSeconds, started }: RaceNow,
): CarState | undefined {
  const onGrid = player.car.lapStates[0];
  if (!started && onGrid) {
    return { ...onGrid, plannedStops: timeline.forecastPlan?.onGrid ?? onGrid.plannedStops };
  }
  const damaged = withDamageSinceLine(timeline, player, raceTimeInSeconds);
  const redFlag = redFlagAt(timeline.redFlagPeriods, raceTimeInSeconds);
  if (damaged && redFlag) {
    const plannedStops = damaged.plannedStops.filter(({ lap }) => lap > redFlag.stoppedAfterLap);
    return { ...damaged, plannedStops };
  }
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
  const lineState = carStateAt(car, lapsCompleted, raceTimeInSeconds);
  if (!lineState) return undefined;
  const isSafetyCarComingBy = (lap: number) =>
    timeline.safetyCarPeriods.some(
      ({ calledOnLap, calledAtInSeconds }) =>
        calledOnLap <= lap && calledAtInSeconds > raceTimeInSeconds,
    );
  /*
   * A car well behind may bring the safety car out on a lap the player has already finished, and the
   * state at the line then holds the answer to it.
   */
  const { stopsBeforeSafetyCar } = lineState;
  const atLine =
    stopsBeforeSafetyCar && isSafetyCarComingBy(lapsCompleted)
      ? { ...lineState, plannedStops: stopsBeforeSafetyCar }
      : lineState;
  const damage = damageAt(timeline, player, raceTimeInSeconds);
  if (damage === atLine.damage) return atLine;
  const lap = lapsCompleted + 1;
  const afterLap = car.lapStates[lap];
  /* A red flag on the lap has the team plan again, out or not by now. */
  const isRedFlagBy = timeline.redFlagPeriods.some(
    ({ calledOnLap, stoppedAfterLap }) => calledOnLap <= lap && lap <= stoppedAfterLap,
  );
  /* The state after the lap may hold the answer to a safety car that is not out yet. */
  if (!afterLap || isSafetyCarComingBy(lap) || isRedFlagBy) return { ...atLine, damage };
  return { ...atLine, damage, plannedStops: stopsFrom(afterLap, lap, atLine) };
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
  if (safetyCar?.endsInRedFlag) {
    /* The race has no answer for a car the red flag stops short of the pit entry. */
    const box = afterLap.stopsMade.filter((made) => made.lap === lap && !made.duringSuspension);
    const laterStops = carNow.plannedStops.filter((planned) => planned.lap > lap);
    return box.length === 0
      ? carNow
      : { ...carNow, plannedStops: [...stopsBefore, ...box, ...laterStops] };
  }
  const atLapStart = car.lapStates[lap - 1];
  return { ...carNow, plannedStops: [...stopsBefore, ...stopsFrom(afterLap, lap, atLapStart)] };
}

/*
 * The stop a car made on a lap, if any, and the ones it still planned after it. A penalty is only
 * given as the lap ends, so a stop brought forward to serve one is still where it was planned.
 */
function stopsFrom(
  { stopsMade, plannedStops, stopForPenalty }: CarState,
  lap: number,
  atLapStart: CarState | undefined,
): CarState['plannedStops'] {
  const [next, ...laterStops] = plannedStops;
  const isBroughtForward =
    stopForPenalty !== undefined && stopForPenalty !== atLapStart?.stopForPenalty;
  const stopsLeft =
    next && isBroughtForward
      ? [{ ...next, lap: stopForPenalty.plannedForLap }, ...laterStops]
      : plannedStops;
  const isBoxOnLap = (made: CarState['stopsMade'][number]) =>
    made.lap === lap && !made.duringSuspension;
  return [...stopsMade.filter(isBoxOnLap), ...stopsLeft];
}

/**
 * The lap the player's next stop was planned for before their team brought it forward to serve a
 * penalty. Null when it did not, or the plan has changed since.
 */
export function lapBeforePenalty({ plannedStops, stopForPenalty }: CarState): number | null {
  return stopForPenalty !== undefined && plannedStops[0]?.lap === stopForPenalty.lap
    ? stopForPenalty.plannedForLap
    : null;
}

/**
 * Whether what the car does on `lap` is the team's own answer to the weather, to the safety car, or to
 * damage done on that lap: neither planned before it nor called for by the player.
 */
export function isTeamsChoice(
  timeline: Damages & { readonly weatherCalls: readonly WeatherCall[] },
  car: CarTimeline,
  calls: readonly RaceCall[],
  { lap, raceTimeInSeconds }: { readonly lap: number; readonly raceTimeInSeconds: number },
): boolean {
  if (calls.some((call) => call.lap === lap)) return false;
  if (timeline.weatherCalls.some((call) => call.lap === lap)) return true;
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
