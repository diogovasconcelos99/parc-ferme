import {
  DRY_COMPOUNDS,
  stopCostInSeconds,
  strategyProblems,
  strategyTimeBehindFastestInSeconds,
  type Career,
  type Strategy,
  type TyreCompound,
  type UpcomingRaceWeekend,
} from '../../../engine';
import { COMPOUND_NAMES } from '../../shared/compounds';
import { lapTime, lossPerLap, secondsBehind } from '../../shared/format';
import { namesOf } from '../../shared/names';
import { TRACK_CONDITION_NAMES, trackConditionOf } from '../../shared/trackCondition';

/** The most stops the player may plan. The AI never plans more than two. */
export const MOST_PLANNED_STOPS = 3;

/** The lowest chance of rain the player is told of, in percent. */
export const LEAST_RAIN_CHANCE_SHOWN = 40;

/** The chance is an estimate, so it is shown in steps of this many percent. */
const RAIN_CHANCE_STEP = 5;

interface GridRow {
  /** 1-based starting position. */
  readonly position: number;
  readonly driverId: string;
  readonly driverName: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly isPlayer: boolean;
  /** True when a mechanical failure in qualifying left the car without a time. */
  readonly noQualifyingTime: boolean;
}

interface StrategyOptionRow {
  readonly strategy: Strategy;
  /** The plan in words, such as "start on Soft, box on lap 26 for Medium". */
  readonly summary: string;
  readonly stops: number;
  /** How much longer than the fastest option the plan takes in the tyre model, in seconds. */
  readonly timeBehindFastestInSeconds: number;
}

interface TyreRow {
  readonly compound: TyreCompound;
  /** The first lap on a new set, for the player's car in clean air: "1:36.872". */
  readonly newTyreLap: string;
  /** What each lap after it adds until the cliff: "+0.120 s". */
  readonly lossPerLap: string;
  /** How many laps a set runs before its cliff, or "None" when the race has no more than that. */
  readonly cliffAfter: string;
}

/** A tyre to start on when the track is wet or damp. */
interface StartingTyreRow extends Pick<TyreRow, 'compound' | 'newTyreLap' | 'lossPerLap'> {
  /** How much slower its first lap is than the quickest tyre's: "+1.9 s". Null for the quickest. */
  readonly behindQuickest: string | null;
  readonly isTeamsChoice: boolean;
}

/** A start on a wet or damp track: the player picks only the tyre to start on. */
export interface WetStartView {
  /** Every compound on the track as it is now, the softest dry one first. */
  readonly tyres: readonly StartingTyreRow[];
  /** How wet the track is, from 0 (dry) to 100. */
  readonly nowPercent: number;
  /** The tyres that are the quickest for each part of that scale, in order. */
  readonly ranges: readonly {
    readonly label: string;
    readonly compounds: readonly TyreCompound[];
    readonly widthPercent: number;
  }[];
}

export interface RaceStrategyView {
  readonly year: number;
  /** 1-based. */
  readonly round: number;
  readonly rounds: number;
  readonly circuitName: string;
  readonly country: string;
  readonly laps: number;
  /** What each stop costs over the race: the pit loss and the out-lap on cold tyres, in seconds. */
  readonly stopCostInSeconds: number;
  /** How hard the circuit is on tyres, from 1 (gentle) to 5 (severe). */
  readonly tyreStress: number;
  /** How wet the track is as the cars line up: "Dry", "Damp", "Wet" or "Very wet". */
  readonly trackNow: string;
  /** The chance of rain during the race, "60%". Null when it is too low to tell the player. */
  readonly rainExpected: string | null;
  /** What the player's car can expect of each dry compound, softest first. */
  readonly tyres: readonly TyreRow[];
  /**
   * Set when the track is wet or damp as the cars line up. There are then no stops to plan, as the
   * team plans them on lap 1, when the forecast comes in.
   */
  readonly wetStart: WetStartView | null;
  readonly driverName: string;
  /** The player's 1-based starting position. */
  readonly gridPosition: number;
  /** Every car in starting order, from qualifying. */
  readonly grid: readonly GridRow[];
  /** The plan the player's car races if the player changes nothing: its own AI strategy. */
  readonly teamStrategy: Strategy;
  readonly teamStrategySummary: string;
  /** The plans to choose from, fastest first. */
  readonly options: readonly StrategyOptionRow[];
}

/** What is wrong with a plan, and how it compares to the fastest option. */
export interface PlanCheck {
  /** Sentences on why the plan may not be raced: empty for a plan that may be. */
  readonly problems: readonly string[];
  /** In the tyre model, in seconds. Null for a plan with problems, which cannot be timed. */
  readonly timeBehindFastestInSeconds: number | null;
}

/** The player's next race weekend, after qualifying, as the race strategy screen shows it. */
export function raceStrategyView(
  career: Career,
  {
    round,
    weekend,
    playerGridSlot,
    tyreEstimates,
    teamStrategy,
    options,
    weather,
  }: UpcomingRaceWeekend,
): RaceStrategyView {
  const { world, season, playerDriverId } = career;
  const names = namesOf(career);
  const { circuit, grid, qualifyingFailures } = weekend;
  const withoutTime = new Set(qualifyingFailures.map((car) => car.driverId));
  return {
    year: season.year,
    round,
    rounds: season.calendar.length,
    circuitName: circuit.name,
    country: circuit.country,
    laps: circuit.laps,
    stopCostInSeconds: stopCostInSeconds(circuit, world.balance.tyres),
    tyreStress: circuit.tyreStress,
    trackNow:
      TRACK_CONDITION_NAMES[trackConditionOf(weather.wetnessNow, world.balance.tyres.wetTrack)],
    rainExpected: rainExpectedOf(weather.rainChance),
    tyres: tyreEstimates.map(
      ({ compound, newTyreLapInSeconds, wearInSecondsPerLap, lapsBeforeCliff }) => ({
        compound,
        newTyreLap: lapTime(newTyreLapInSeconds),
        lossPerLap: lossPerLap(wearInSecondsPerLap),
        cliffAfter: lapsBeforeCliff < circuit.laps ? `${lapsBeforeCliff} laps` : 'None',
      }),
    ),
    wetStart: weather.wetnessNow > 0 ? wetStartOf() : null,
    driverName: names.driver(playerDriverId),
    gridPosition: playerGridSlot + 1,
    grid: grid.map((entry, gridSlot) => ({
      position: gridSlot + 1,
      driverId: entry.driverId,
      driverName: names.driver(entry.driverId),
      teamId: entry.teamId,
      teamName: names.team(entry.teamId),
      isPlayer: entry.driverId === playerDriverId,
      noQualifyingTime: withoutTime.has(entry.driverId),
    })),
    teamStrategy,
    teamStrategySummary: strategySummary(teamStrategy),
    options: options.map(({ strategy, timeBehindFastestInSeconds }) => ({
      strategy,
      summary: strategySummary(strategy),
      stops: strategy.stops.length,
      timeBehindFastestInSeconds,
    })),
  };

  function wetStartOf(): WetStartView {
    const { wetFrom, veryWetFrom } = world.balance.tyres.wetTrack;
    const quickestInSeconds = Math.min(
      ...tyreEstimates.map(({ newTyreLapInSeconds }) => newTyreLapInSeconds),
    );
    return {
      tyres: tyreEstimates.map(({ compound, newTyreLapInSeconds, wearInSecondsPerLap }) => ({
        compound,
        newTyreLap: lapTime(newTyreLapInSeconds),
        lossPerLap: lossPerLap(wearInSecondsPerLap),
        behindQuickest:
          newTyreLapInSeconds === quickestInSeconds
            ? null
            : secondsBehind(newTyreLapInSeconds - quickestInSeconds),
        isTeamsChoice: compound === teamStrategy.startingCompound,
      })),
      nowPercent: weather.wetnessNow * 100,
      ranges: [
        {
          label: `${TRACK_CONDITION_NAMES.dry} or ${TRACK_CONDITION_NAMES.damp.toLowerCase()}`,
          compounds: DRY_COMPOUNDS,
          widthPercent: wetFrom * 100,
        },
        {
          label: TRACK_CONDITION_NAMES.wet,
          compounds: ['intermediate'],
          widthPercent: (veryWetFrom - wetFrom) * 100,
        },
        {
          label: TRACK_CONDITION_NAMES['very-wet'],
          compounds: ['wet'],
          widthPercent: (1 - veryWetFrom) * 100,
        },
      ],
    };
  }
}

function rainExpectedOf(rainChance: number): string | null {
  const chance = Math.round((rainChance * 100) / RAIN_CHANCE_STEP) * RAIN_CHANCE_STEP;
  return chance < LEAST_RAIN_CHANCE_SHOWN ? null : `${chance}%`;
}

/**
 * Checks a plan for the weekend's circuit and a dry start: its problems, else its time behind the
 * fastest option.
 */
export function checkPlan(
  career: Career,
  { weekend }: Pick<UpcomingRaceWeekend, 'weekend'>,
  plan: Strategy,
): PlanCheck {
  const { balance } = career.world;
  const problems = strategyProblems(plan, weekend.circuit, balance.pitRules, {
    isWetStart: false,
  });
  return {
    problems,
    timeBehindFastestInSeconds:
      problems.length > 0
        ? null
        : strategyTimeBehindFastestInSeconds(plan, weekend.circuit, balance),
  };
}

/**
 * A plan in words: its starting compound, then each stop by the lap it boxes on, such as
 * "start on Soft, box on lap 26 for Medium".
 */
export function strategySummary({ startingCompound, stops }: Strategy): string {
  const boxing = stops.map(
    ({ lap, compound }) => `box on lap ${lap} for ${COMPOUND_NAMES[compound]}`,
  );
  return [
    `start on ${COMPOUND_NAMES[startingCompound]}`,
    ...(boxing.length === 0 ? ['no stops'] : boxing),
  ].join(', ');
}

/** The plan with another starting compound. */
export function withStartingCompound(plan: Strategy, compound: TyreCompound): Strategy {
  return { ...plan, startingCompound: compound };
}

/** The plan with one stop, by its index, changed. Its place in the list stays as it was. */
export function withStopChanged(
  plan: Strategy,
  stopIndex: number,
  change: Partial<Strategy['stops'][number]>,
): Strategy {
  return {
    ...plan,
    stops: plan.stops.map((stop, index) => (index === stopIndex ? { ...stop, ...change } : stop)),
  };
}

/**
 * Whether the plan has room for another stop: fewer than `MOST_PLANNED_STOPS`, and a lap to pit on
 * between its last stop and the flag. A last stop with no lap yet has to be given one first.
 */
export function canAddStop({ stops }: Strategy, laps: number): boolean {
  const lastStopLap = stops[stops.length - 1]?.lap ?? 0;
  return stops.length < MOST_PLANNED_STOPS && lastStopLap < laps - 1;
}

/**
 * The plan with a stop added after its last one: halfway between that stop (or the start) and the
 * flag, onto the compound the car would be on. The pit rules may then need the compound changed.
 * The plan comes back unchanged when `canAddStop` says no.
 */
export function withStopAdded(plan: Strategy, laps: number): Strategy {
  if (!canAddStop(plan, laps)) return plan;
  const lastStop = plan.stops[plan.stops.length - 1];
  const fromLap = lastStop?.lap ?? 0;
  const lap = fromLap + Math.max(1, Math.floor((laps - fromLap) / 2));
  const compound = lastStop?.compound ?? plan.startingCompound;
  return { ...plan, stops: [...plan.stops, { lap, compound }] };
}

/** The plan without one stop, by its index. */
export function withStopRemoved(plan: Strategy, stopIndex: number): Strategy {
  return { ...plan, stops: plan.stops.filter((_, index) => index !== stopIndex) };
}
