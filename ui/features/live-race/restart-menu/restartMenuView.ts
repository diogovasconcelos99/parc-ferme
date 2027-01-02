/** What the player has to go on while the race is suspended, as the restart menu shows it. */
import {
  currentCompound,
  restartOutlookOf,
  restartProblems,
  restartTimeBehindFastestInSeconds,
  stintsOf,
  stopCostInSeconds,
  wetnessOnLap,
  type Career,
  type Stint,
  type Strategy,
  type TyreCompound,
} from '../../../../engine';
import { lapTime, lossPerLap } from '../../../shared/format';
import { namesOf } from '../../../shared/names';
import {
  strategySummary,
  type PlanCheck,
  type StrategyOptionRow,
  type TyreRow,
} from '../../../shared/plans';
import { TRACK_CONDITION_NAMES, trackConditionOf } from '../../../shared/trackCondition';
import { pendingPenaltyAt } from '../timeline/penalties';
import type { RaceTimeline } from '../timeline/raceTimeline';
import type { RedFlagPeriod } from '../timeline/redFlagPeriods';
import { weatherStripView, type WeatherStripView } from '../weather-strip/weatherStripView';

/** A car on the grid for the restart. */
interface RestartRow {
  /** 1-based. */
  readonly position: number;
  readonly driverId: string;
  readonly driverName: string;
  readonly teamName: string;
  readonly isPlayer: boolean;
  /** The set it came in on, and its laps: what it restarts on stays hidden until then. */
  readonly cameInOn: Stint | null;
}

export interface RestartMenuView {
  readonly year: number;
  readonly circuitName: string;
  readonly country: string;
  /** 1-based. */
  readonly round: number;
  readonly rounds: number;
  /** "Red flag on lap 28, race suspended after lap 29". */
  readonly suspensionLine: string;
  /** The race's laps, and how many of them are still to run. */
  readonly laps: number;
  readonly lapsLeft: number;
  /** The player's 1-based place for the restart. */
  readonly restartPosition: number;
  /** The player's stints so far. */
  readonly racedStints: readonly Stint[];
  /** The compounds they raced on, which count for the pit rules. */
  readonly usedCompounds: readonly TyreCompound[];
  /** What each stop costs over the race: the pit loss and the out-lap on cold tyres, in seconds. */
  readonly stopCostInSeconds: number;
  /** "+0.2 s per lap", or "None". It stays, where all other damage is put right. */
  readonly floorDamage: string;
  /** "5 s to serve", or "None". */
  readonly penalties: string;
  /** How wet the track is for the restart: "Dry", "Damp", "Wet" or "Very wet". */
  readonly trackNow: string;
  /** The forecast, when the track is wet or rain is ahead. Null in the dry. */
  readonly weather: WeatherStripView | null;
  /** What the player's car can expect of each compound it can restart on, softest first. */
  readonly tyres: readonly TyreRow[];
  /** The plan the player's car restarts on if the player changes nothing. */
  readonly teamPlan: Strategy;
  readonly teamPlanSummary: string;
  /** The quickest plan on each compound, fastest first. */
  readonly options: readonly StrategyOptionRow[];
  /** Every running car in restart order. */
  readonly order: readonly RestartRow[];
  /** What is wrong with a plan for the laps left, else its time behind the fastest option. */
  readonly checkPlan: (plan: Strategy) => PlanCheck;
}

/**
 * The player's choices in a race suspension, for the plan their team made for it. Throws when their
 * car did not come in for it.
 */
export function restartMenuView(
  career: Career,
  timeline: RaceTimeline,
  redFlag: RedFlagPeriod,
  teamPlan: Strategy,
): RestartMenuView {
  const { world, season, playerDriverId } = career;
  const { balance } = world;
  const { calledOnLap, stoppedAfterLap, restartsAtInSeconds } = redFlag;
  const names = namesOf(career);
  const race = timeline.raceStates[stoppedAfterLap];
  const order = timeline.cars
    .flatMap(({ entry, suspensions }) => {
      const suspension = suspensions.find(({ afterLap }) => afterLap === stoppedAfterLap);
      return suspension ? [{ entry, ...suspension }] : [];
    })
    .sort((a, b) => a.startsAgainAtInSeconds - b.startsAgainAtInSeconds);
  const playerPlace = order.findIndex(({ entry }) => entry.driverId === playerDriverId);
  const arrivedAs = order[playerPlace]?.arrivedAs;
  const car = race?.cars.find(({ entry }) => entry.driverId === playerDriverId);
  if (!race || !car || !arrivedAs?.startingCompound) {
    throw new RangeError(`${playerDriverId} is not in the restart after lap ${stoppedAfterLap}`);
  }
  const { circuit } = race;
  const outlook = restartOutlookOf(race, playerDriverId, balance);
  const { fromLap, usedCompounds } = outlook;
  const lapsLeft = circuit.laps - stoppedAfterLap;
  const floorLossInSecondsPerLap = car.damage?.permanentInSecondsPerLap ?? 0;
  const penaltyInSeconds = pendingPenaltyAt(timeline, playerDriverId, restartsAtInSeconds);
  const { wetTrack } = balance.tyres;
  return {
    year: season.year,
    circuitName: names.circuit(circuit.id),
    country: names.circuitCountry(circuit.id),
    round: season.results.length + 1,
    rounds: season.calendar.length,
    suspensionLine: `Red flag on lap ${calledOnLap}, race suspended after lap ${stoppedAfterLap}`,
    laps: circuit.laps,
    lapsLeft,
    restartPosition: playerPlace + 1,
    racedStints: stintsOf(
      { startingCompound: arrivedAs.startingCompound, stops: arrivedAs.stopsMade },
      stoppedAfterLap,
    ),
    usedCompounds,
    stopCostInSeconds: stopCostInSeconds(circuit, balance.tyres),
    floorDamage:
      floorLossInSecondsPerLap > 0 ? `+${floorLossInSecondsPerLap.toFixed(1)} s per lap` : 'None',
    penalties: penaltyInSeconds > 0 ? `${penaltyInSeconds} s to serve` : 'None',
    trackNow:
      TRACK_CONDITION_NAMES[trackConditionOf(wetnessOnLap(outlook.forecast, fromLap), wetTrack)],
    weather: outlook.tyres.some(({ compound }) => compound === 'wet')
      ? weatherStripView(timeline, { lap: fromLap, finished: false }, wetTrack)
      : null,
    tyres: outlook.tyres.map(
      ({ compound, newTyreLapInSeconds, wearInSecondsPerLap, lapsBeforeCliff }) => ({
        compound,
        newTyreLap: lapTime(newTyreLapInSeconds),
        lossPerLap: lossPerLap(wearInSecondsPerLap),
        cliffAfter: lapsBeforeCliff < lapsLeft ? `${lapsBeforeCliff} laps` : 'None',
      }),
    ),
    teamPlan,
    teamPlanSummary: strategySummary(teamPlan, stoppedAfterLap),
    options: outlook.options.map(({ strategy, timeBehindFastestInSeconds }) => ({
      strategy,
      summary: strategySummary(strategy, stoppedAfterLap),
      stops: strategy.stops.length,
      timeBehindFastestInSeconds,
    })),
    order: order.map(({ entry, arrivedAs: cameIn }, index) => {
      const compound = currentCompound(cameIn);
      return {
        position: index + 1,
        driverId: entry.driverId,
        driverName: names.driver(entry.driverId),
        teamName: names.team(entry.teamId),
        isPlayer: entry.driverId === playerDriverId,
        cameInOn: compound && { compound, laps: cameIn.tyreAge },
      };
    }),
    checkPlan: (plan) => {
      const problems = restartProblems(plan, outlook, balance);
      return {
        problems,
        timeBehindFastestInSeconds:
          problems.length > 0 ? null : restartTimeBehindFastestInSeconds(plan, outlook, balance),
      };
    },
  };
}
