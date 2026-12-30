/**
 * How much a player's pit calls change their race, against staying on the team plan.
 *
 * Every race of the simulated seasons is raced again once for each classified car and call policy
 * (see callPolicies.ts): that car takes the policy's calls on its team plan, the team re-planning
 * after each as it does in the game, and every other car keeps its AI strategy, with the same race
 * seed. AI cars never react, so the gains are the most a player could make against them. A car
 * that retired is left out, on the team plan or with any of the policies, as in the strategy metrics.
 */
import type { World } from '../engine';
import {
  lapsToFlag,
  playerRaceOf,
  raceOnGrid,
  raceResultOf,
  type PlayerRace,
  type PointsSystem,
  type RaceResult,
} from '../engine/racing';
import {
  CALL_POLICIES,
  runPolicy,
  type AimedCall,
  type CallPolicy,
  type CallPolicyKind,
} from './callPolicies';
import {
  driverSeasonEffect,
  seasonEffect,
  type DriverSeasonEffect,
  type SeasonEffect,
} from './seasonCallEffect';
import { seasonRaces, type SeasonRace } from './seasonRaces';
import { aheadOnceBothStopped, GAP_BANDS, gapBandOf } from './pitstopBattles';
import {
  finishOf,
  GRID_BANDS,
  gridBandOf,
  strategyGains,
  type CarRaceSample,
  type GridBand,
  type StrategyGains,
} from './strategyMetrics';

/** Where one car finished with one policy. */
export interface CallOutcome {
  /** Its finishing position, counted from 0: the disqualified come after the classified. */
  readonly finish: number;
  readonly points: number;
  /** Whether the policy changed the plan at least once. */
  readonly called: boolean;
  readonly disqualified: boolean;
}

/**
 * One classified car in one race, with each policy's outcome. `optionFinishes` holds the policies'
 * finishes, in their order, so the strategy metrics' gains can be taken over them.
 */
export interface CallSample extends CarRaceSample {
  readonly outcomes: readonly CallOutcome[];
}

/** One policy's first aimed call in a car's race, with and without the call. */
export interface CallAttempt {
  readonly kind: CallPolicyKind;
  readonly label: string;
  readonly gapInSeconds: number;
  /** Whether the car was ahead of its target once both had stopped. */
  readonly aheadWithCall: boolean;
  /** The same, in the same race, with no call. */
  readonly aheadWithoutCall: boolean;
}

/** What one policy did over the car races, against the team plan. */
export interface PolicyGains {
  readonly carRaces: number;
  /** Car races in which the policy changed the plan: the rest of the figures are over these. */
  readonly calledCarRaces: number;
  readonly gainInPlaces: number;
  readonly gainInPoints: number;
  readonly gainedShare: number;
  readonly lostShare: number;
  /** Places lost, on average, over the car races that lost any: the cost of a bad call. */
  readonly placesLostWhenLosing: number;
  readonly winsGained: number;
  readonly winsLost: number;
  readonly podiumsGained: number;
  readonly podiumsLost: number;
  readonly disqualifications: number;
}

export interface AttemptSuccess {
  readonly label: string;
  readonly gapBand: string;
  readonly attempts: number;
  readonly successShare: number;
  /** The share that got ahead with no call: what the call has to beat. */
  readonly controlShare: number;
}

export interface CallMetrics {
  readonly races: number;
  /** Car races left out because the car retired with one of the policies. */
  readonly carRacesLeftOut: number;
  /** Over the policies, as the strategy metrics are over the options. */
  readonly all: StrategyGains;
  readonly byGridBand: readonly { readonly band: GridBand; readonly gains: StrategyGains }[];
  /** By circuit, in calendar order. */
  readonly byCircuit: readonly { readonly circuitId: string; readonly gains: StrategyGains }[];
  readonly byPolicy: readonly { readonly label: string; readonly gains: PolicyGains }[];
  /** The undercut and overcut policies, by gap to the target. */
  readonly attempts: readonly AttemptSuccess[];
  /** Each policy followed by one driver for a whole season, over every driver and season. */
  readonly bySeason: readonly { readonly label: string; readonly effect: SeasonEffect }[];
}

/**
 * The call metrics over every race of `seasons` independent seed-year seasons, from seeds
 * `firstSeed` on (see `seasonRaces`). The first of the `policies` must stay on the team plan:
 * throws if its race is not the one the season recorded.
 */
export function callMetrics(
  world: World,
  seasons: number,
  firstSeed: number,
  policies: readonly CallPolicy[] = CALL_POLICIES,
): CallMetrics {
  const samples: CallSample[] = [];
  const attempts: CallAttempt[] = [];
  const seasonEffects: DriverSeasonEffect[][] = policies.map(() => []);
  let races = 0;
  let carRacesLeftOut = 0;
  /* The season being raced: its results, and each driver's races that a policy changed. */
  let season: SeasonSoFar | undefined;
  const countSeason = () => {
    if (!season) return;
    const { entries, results, called } = season;
    policies.forEach((_, index) => {
      for (const { driverId } of entries) {
        const calledResults = called.get(calledKey(index, driverId)) ?? new Map();
        seasonEffects[index]?.push(
          driverSeasonEffect({ entries, results }, driverId, calledResults, world.points),
        );
      }
    });
  };

  for (const race of seasonRaces(world, seasons, firstSeed)) {
    const { seasonIndex, raceInput, result } = race;
    if (season?.seasonIndex !== seasonIndex) {
      countSeason();
      season = { seasonIndex, entries: race.season.entries, results: [], called: new Map() };
    }
    const { called, results } = season;
    const raceIndex = results.push(result) - 1;
    races += 1;
    const plannedStates = lapsToFlag(raceOnGrid(raceInput), world.balance);
    result.classified.forEach(({ driverId }, teamPlanFinish) => {
      const plannedLaps = plannedStates.map((state) => playerRaceOf(state, driverId));
      const policyRuns = policies.map((policy) => {
        const run = runPolicy(plannedLaps, world.balance, policy);
        const atFlag = run.laps.at(-1);
        if (!atFlag) throw new RangeError('A race has at least its start');
        const finished = raceResultOf(
          atFlag.race,
          raceInput.qualifyingFailures,
          world.balance.pitRules,
        );
        const outcome = outcomeOf(finished, driverId, run.calls.length > 0, world.points);
        return { policy, run, finished, outcome };
      });
      if (policyRuns[0]?.outcome?.finish !== teamPlanFinish) {
        throw new Error(`The first policy did not replay the team plan of ${driverId}`);
      }
      const outcomes = policyRuns.flatMap(({ outcome }) => outcome ?? []);
      if (outcomes.length < policies.length) {
        carRacesLeftOut += 1;
        return;
      }
      policyRuns.forEach(({ policy, run, finished }, policyIndex) => {
        const [aimed] = run.aimedCalls;
        if (aimed && (policy.kind === 'undercut' || policy.kind === 'overcut')) {
          const attempt = attemptOf(policy, aimed, run.laps, plannedLaps);
          if (attempt) attempts.push(attempt);
        }
        if (run.calls.length > 0) {
          const key = calledKey(policyIndex, driverId);
          const changed = called.get(key) ?? new Map<number, RaceResult>();
          called.set(key, changed.set(raceIndex, finished));
        }
      });
      samples.push({
        seasonIndex,
        circuitId: raceInput.circuit.id,
        gridSlot: raceInput.grid.findIndex((entry) => entry.driverId === driverId),
        teamPlanFinish,
        optionFinishes: outcomes.map((outcome) => outcome.finish),
        outcomes,
      });
    });
  }

  countSeason();
  const circuitIds = [...new Set(samples.map((sample) => sample.circuitId))];
  return {
    races,
    carRacesLeftOut,
    all: strategyGains(samples),
    byGridBand: GRID_BANDS.map((band) => ({
      band,
      gains: strategyGains(samples.filter((sample) => gridBandOf(sample.gridSlot) === band)),
    })),
    byCircuit: circuitIds.map((circuitId) => ({
      circuitId,
      gains: strategyGains(samples.filter((sample) => sample.circuitId === circuitId)),
    })),
    byPolicy: policies.map((policy, index) => ({
      label: policy.label,
      gains: policyGains(samples, index, world.points),
    })),
    attempts: attemptSuccesses(attempts),
    bySeason: policies.map((policy, index) => ({
      label: policy.label,
      effect: seasonEffect(seasonEffects[index] ?? []),
    })),
  };
}

/* One season's races so far, and the results a policy changed, by policy and driver. */
interface SeasonSoFar {
  readonly seasonIndex: number;
  readonly entries: SeasonRace['season']['entries'];
  readonly results: RaceResult[];
  readonly called: Map<string, Map<number, RaceResult>>;
}

const calledKey = (policyIndex: number, driverId: string) => `${policyIndex} ${driverId}`;

/* A car's outcome from a race's result, or null when it retired. */
function outcomeOf(
  result: RaceResult,
  driverId: string,
  called: boolean,
  points: PointsSystem,
): CallOutcome | null {
  const finish = finishOf(result, driverId);
  if (finish === null) return null;
  const isDisqualified = finish >= result.classified.length;
  return {
    finish,
    points: isDisqualified ? 0 : (points.race[finish] ?? 0),
    called,
    disqualified: isDisqualified,
  };
}

/*
 * A policy's aimed call, judged with and without it. Null when either race cannot be judged,
 * because one of the two cars broke down first.
 */
function attemptOf(
  { kind, label }: CallPolicy,
  { lap, targetDriverId, gapInSeconds }: AimedCall,
  calledLaps: readonly PlayerRace[],
  plannedLaps: readonly PlayerRace[],
): CallAttempt | null {
  const ahead = (laps: readonly PlayerRace[]) => {
    const [start] = laps;
    if (!start) throw new RangeError('A race has at least its start');
    const states = laps.map((playerRace) => playerRace.race);
    return aheadOnceBothStopped(states, lap, start.playerDriverId, targetDriverId);
  };
  const aheadWithCall = ahead(calledLaps);
  const aheadWithoutCall = ahead(plannedLaps);
  if (aheadWithCall === null || aheadWithoutCall === null) return null;
  return { kind, label, gapInSeconds, aheadWithCall, aheadWithoutCall };
}

/** One policy's gains over these car races. All 0 for none where it made a call. */
export function policyGains(
  samples: readonly CallSample[],
  policyIndex: number,
  points: PointsSystem,
): PolicyGains {
  const totals = {
    calledCarRaces: 0,
    places: 0,
    points: 0,
    gained: 0,
    lost: 0,
    placesLost: 0,
    winsGained: 0,
    winsLost: 0,
    podiumsGained: 0,
    podiumsLost: 0,
    disqualifications: 0,
  };
  for (const { teamPlanFinish, outcomes } of samples) {
    const outcome = outcomes[policyIndex];
    if (!outcome?.called) continue;
    const places = teamPlanFinish - outcome.finish;
    const won = outcome.finish === 0 && !outcome.disqualified;
    const onPodium = outcome.finish < 3 && !outcome.disqualified;
    totals.calledCarRaces += 1;
    totals.places += places;
    totals.points += outcome.points - (points.race[teamPlanFinish] ?? 0);
    if (places > 0) totals.gained += 1;
    if (places < 0) {
      totals.lost += 1;
      totals.placesLost -= places;
    }
    if (won && teamPlanFinish !== 0) totals.winsGained += 1;
    if (!won && teamPlanFinish === 0) totals.winsLost += 1;
    if (onPodium && teamPlanFinish >= 3) totals.podiumsGained += 1;
    if (!onPodium && teamPlanFinish < 3) totals.podiumsLost += 1;
    if (outcome.disqualified) totals.disqualifications += 1;
  }
  const { calledCarRaces, places, gained, lost, placesLost } = totals;
  const perCall = (total: number) => (calledCarRaces === 0 ? 0 : total / calledCarRaces);
  return {
    carRaces: samples.length,
    calledCarRaces,
    gainInPlaces: perCall(places),
    gainInPoints: perCall(totals.points),
    gainedShare: perCall(gained),
    lostShare: perCall(lost),
    placesLostWhenLosing: lost === 0 ? 0 : placesLost / lost,
    winsGained: totals.winsGained,
    winsLost: totals.winsLost,
    podiumsGained: totals.podiumsGained,
    podiumsLost: totals.podiumsLost,
    disqualifications: totals.disqualifications,
  };
}

/** The attempts' success by policy, in the order they first come, and by gap band. */
export function attemptSuccesses(attempts: readonly CallAttempt[]): AttemptSuccess[] {
  const labels = [...new Set(attempts.map((attempt) => attempt.label))];
  return labels.flatMap((label) =>
    GAP_BANDS.flatMap(({ label: gapBand }) => {
      const inBand = attempts.filter(
        (attempt) => attempt.label === label && gapBandOf(attempt.gapInSeconds) === gapBand,
      );
      if (inBand.length === 0) return [];
      const share = (ahead: (attempt: CallAttempt) => boolean) =>
        inBand.filter(ahead).length / inBand.length;
      return [
        {
          label,
          gapBand,
          attempts: inBand.length,
          successShare: share((attempt) => attempt.aheadWithCall),
          controlShare: share((attempt) => attempt.aheadWithoutCall),
        },
      ];
    }),
  );
}
