/**
 * The laps the player's team would box on for the weather, and what it does with the plan from before
 * the race as the forecast comes in on lap 1: what the live race asks and tells the player about.
 */
import {
  currentCompound,
  isChangeForWeather,
  wetnessOnLap,
  type Forecast,
  type PlayerRace,
  type RaceCall,
  type Strategy,
  type TyreCompound,
} from '../../../../engine';
import { COMPOUND_NAMES } from '../../../shared/compounds';
import {
  isWetter,
  TRACK_CONDITION_NAMES,
  trackConditionOf,
  type TrackCondition,
  type WetTrack,
} from '../../../shared/trackCondition';
import { raceForecastOf } from './rain';
import type { RaceTimeline } from './raceTimeline';

type PlannedStops = Strategy['stops'];
type PlannedStop = PlannedStops[number];

/**
 * When the news of lap 1 comes, in seconds: a moment into the race, as its clock tells nothing that
 * happens at 0.
 */
export const LAP_1_NEWS_IN_SECONDS = 1;

/** A lap the player's team would box on for the weather. */
export interface WeatherCall {
  readonly lap: number;
  /** The compound the car is on. */
  readonly from: TyreCompound;
  /** The compound the team would box for. */
  readonly compound: TyreCompound;
  /** When the car starts the lap, in seconds. */
  readonly timeInSeconds: number;
  /**
   * Whether the race asks the player about it then. It does not when they have made the call for that
   * lap, nor when they are already choosing what to do on it with the safety car out.
   */
  readonly isAsked: boolean;
}

/** What the forecast does to the stops planned before the race. */
export interface ForecastPlan {
  /** The stops to show until the race starts, as the forecast is not out yet. */
  readonly onGrid: PlannedStops;
  /** The stops planned before the race. */
  readonly before: PlannedStops;
  /** The stops the team plans on lap 1, whatever the player then calls. */
  readonly after: PlannedStops;
}

/**
 * The weather calls of a race, from the race after each lap with the stops the player's team plans
 * before the next one, without the player's call for it.
 */
export function weatherCallsOf(
  races: readonly PlayerRace[],
  calls: readonly RaceCall[],
): readonly WeatherCall[] {
  const atFlag = races.at(-1);
  const carAtFlag = atFlag?.race.cars.find(({ entry }) => entry.driverId === atFlag.playerDriverId);
  /* A lapped car finishes on fewer laps than the race, and has no lap after them to box on. */
  const isLapped =
    atFlag !== undefined &&
    carAtFlag?.retiredOnLap === null &&
    carAtFlag.lapsCompleted < atFlag.race.lapsCompleted;
  const lastLap = isLapped ? carAtFlag.lapsCompleted : Infinity;
  return races.flatMap(({ race, playerDriverId, playerStops: [stop] }) => {
    const lap = race.lapsCompleted + 1;
    if (stop?.lap !== lap || lap > lastLap) return [];
    const car = race.cars.find(({ entry }) => entry.driverId === playerDriverId);
    const from = car && currentCompound(car);
    /* No car can box from a red flag to the restart. */
    if (race.redFlag && car && car.raceTimeInSeconds >= race.redFlag.calledAtInSeconds) return [];
    if (!from || car.retiredOnLap !== null || !isChangeForWeather(from, stop.compound)) return [];
    const isCalled = calls.some((call) => call.lap === lap);
    const isSafetyCarsLap = race.safetyCar?.firstPitEntryLaps[playerDriverId] === lap;
    return {
      lap,
      from,
      compound: stop.compound,
      timeInSeconds:
        lap === 1 ? Math.max(car.raceTimeInSeconds, LAP_1_NEWS_IN_SECONDS) : car.raceTimeInSeconds,
      isAsked: !isCalled && !isSafetyCarsLap,
    };
  });
}

/** The weather call for a lap, once the car has started it. */
export function weatherCallAt(
  { weatherCalls }: { readonly weatherCalls: readonly WeatherCall[] },
  lap: number,
  raceTimeInSeconds: number,
): WeatherCall | undefined {
  return weatherCalls.find((call) => call.lap === lap && call.timeInSeconds <= raceTimeInSeconds);
}

/* The wettest track each compound is the right one for. */
const WETTEST_TRACK_FOR: Readonly<Record<TyreCompound, TrackCondition>> = {
  soft: 'damp',
  medium: 'damp',
  hard: 'damp',
  intermediate: 'wet',
  wet: 'very-wet',
};

function isForWetter(from: TyreCompound, to: TyreCompound): boolean {
  return isWetter(WETTEST_TRACK_FOR[to], WETTEST_TRACK_FOR[from]);
}

/**
 * Why to change from one compound to another for the weather on a lap: from when the track is wet
 * enough for it, "Track wet from lap 14", or dry enough, "Track only damp from lap 46". Null when it
 * never is.
 */
export function trackReasonOf(
  forecast: Forecast,
  { lap, from, compound }: Pick<WeatherCall, 'lap' | 'from' | 'compound'>,
  wetTrack: WetTrack,
): string | null {
  const isDrying = !isForWetter(from, compound);
  const wettest = WETTEST_TRACK_FOR[compound];
  for (let onLap = lap; onLap <= forecast.wetnessByLap.length; onLap++) {
    const condition = trackConditionOf(wetnessOnLap(forecast, onLap), wetTrack);
    if (isDrying ? isWetter(condition, wettest) : isWetter(wettest, condition)) continue;
    const only = isDrying && condition !== 'dry' ? 'only ' : '';
    const track = `Track ${only}${TRACK_CONDITION_NAMES[condition].toLowerCase()}`;
    return onLap === lap ? `${track} now` : `${track} from lap ${onLap}`;
  }
  return null;
}

/* Intermediates on a drying track are for one still wet, so only slicks are "for the dry". */
function callTitleOf({ from, compound }: Pick<WeatherCall, 'from' | 'compound'>): string {
  if (isForWetter(from, compound)) return 'Box for the rain?';
  return compound === 'intermediate' ? 'Box as it dries?' : 'Box for the dry?';
}

/** What the team tells the player about the weather, as a toast. */
export interface TeamMessage {
  readonly id: string;
  readonly title: string;
  readonly message: string;
  /** The lap the player's car is on. */
  readonly lap: number;
  readonly timeInSeconds: number;
}

/**
 * The team's messages about the weather: the plan it makes as the forecast comes in on lap 1, when
 * that changes the stops, and each stop for the weather as the race asks the player about it.
 */
export function teamMessagesOf(
  {
    weatherCalls,
    forecastPlan,
    raceStates,
  }: Pick<RaceTimeline, 'weatherCalls' | 'forecastPlan' | 'raceStates'>,
  wetTrack: WetTrack,
): readonly TeamMessage[] {
  const forecast = raceForecastOf({ raceStates });
  const asked = weatherCalls
    .filter(({ isAsked }) => isAsked)
    .map((call) => {
      const { lap, compound, timeInSeconds } = call;
      const reason = trackReasonOf(forecast, call, wetTrack);
      return {
        id: `weather-call-${lap}`,
        title: callTitleOf(call),
        message: `Your team wants ${COMPOUND_NAMES[compound]}.${reason === null ? '' : ` ${reason}.`}`,
        lap,
        timeInSeconds,
      };
    });
  /* A stop on lap 1 itself has its own message. */
  const isAskedOnLap1 = asked.some(({ lap }) => lap === 1);
  return forecastPlan && !isAskedOnLap1
    ? [...newPlanMessageOf(forecastPlan, forecast), ...asked]
    : asked;
}

/* "Rain is forecast. Box on lap 13 for Intermediate, not lap 25 for Medium." None for the same plan. */
function newPlanMessageOf(
  { before, after }: ForecastPlan,
  forecast: Forecast,
): readonly TeamMessage[] {
  const isWetStart = wetnessOnLap(forecast, 1) > 0;
  const isSamePlan =
    before.length === after.length && before.every((stop, index) => isSameStop(stop, after[index]));
  if (isSamePlan && !isWetStart) return [];
  const [nextBefore] = before;
  const [next] = after;
  const message =
    next && isSameStop(next, nextBefore)
      ? `Box on ${stopInWords(next)} as planned, with new stops after it.`
      : `${next ? `Box on ${stopInWords(next)}` : 'No stops to make'}${
          nextBefore ? `, not ${stopInWords(nextBefore)}` : ''
        }.`;
  return [
    {
      id: 'new-plan',
      title: isWetStart ? 'Stops planned' : 'New plan',
      message: `${isWetStart ? 'The forecast is in.' : 'Rain is forecast.'} ${message}`,
      lap: 1,
      timeInSeconds: LAP_1_NEWS_IN_SECONDS,
    },
  ];
}

/**
 * The stop planned before the race that the next one takes the place of, in words: "lap 25 for
 * Medium". Null unless the next stop is the one the forecast changed.
 */
export function stopBeforeForecast(
  forecastPlan: ForecastPlan | null,
  next: PlannedStop,
): string | null {
  const before = forecastPlan?.before[0];
  if (!before || !isSameStop(next, forecastPlan.after[0]) || isSameStop(next, before)) return null;
  return stopInWords(before);
}

function stopInWords({ lap, compound }: PlannedStop): string {
  return `lap ${lap} for ${COMPOUND_NAMES[compound]}`;
}

function isSameStop(one: PlannedStop | undefined, other: PlannedStop | undefined): boolean {
  return one?.lap === other?.lap && one?.compound === other?.compound;
}
