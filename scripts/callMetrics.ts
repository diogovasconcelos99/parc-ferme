/**
 * How much a player's pit calls change their race, against staying on the team plan.
 *
 * Every race of the simulated seasons is raced again once for each classified car and call policy
 * (see callPolicies.ts): that car takes the policy's calls on its team plan, the team re-planning
 * after each as it does in the game, and every other car keeps its AI strategy, with the same race
 * seed. AI cars never react, so the gains are the most a player could make against them. A car
 * that retired is left out, as in the strategy metrics.
 */
import type { World } from '../engine';
import {
  lapsToFlag,
  playerRaceOf,
  raceOnGrid,
  raceResultOf,
  type PlayerRace,
  type PointsSystem,
} from '../engine/racing';
import {
  CALL_POLICIES,
  playerCar,
  runPolicy,
  type AimedCall,
  type CallPolicy,
  type CallPolicyKind,
} from './callPolicies';
import { seasonRaces } from './seasonRaces';
import {
  GRID_BANDS,
  gridBandOf,
  strategyGains,
  type CarRaceSample,
  type GridBand,
  type StrategyGains,
} from './strategyMetrics';

/** The gaps the undercut and overcut successes are broken down by, in seconds: up to each. */
export const GAP_BANDS: readonly { readonly label: string; readonly upToInSeconds: number }[] = [
  { label: '0-1s', upToInSeconds: 1 },
  { label: '1-3s', upToInSeconds: Infinity },
];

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
  /** Over the policies, as the strategy metrics are over the options. */
  readonly all: StrategyGains;
  readonly byGridBand: readonly { readonly band: GridBand; readonly gains: StrategyGains }[];
  /** By circuit, in calendar order. */
  readonly byCircuit: readonly { readonly circuitId: string; readonly gains: StrategyGains }[];
  readonly byPolicy: readonly { readonly label: string; readonly gains: PolicyGains }[];
  /** The undercut and overcut policies, by gap to the target. */
  readonly attempts: readonly AttemptSuccess[];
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
  let races = 0;

  for (const { seasonIndex, raceInput, result } of seasonRaces(world, seasons, firstSeed)) {
    races += 1;
    const plannedStates = lapsToFlag(raceOnGrid(raceInput), world.balance);
    result.classified.forEach(({ driverId }, teamPlanFinish) => {
      const plannedLaps = plannedStates.map((state) => playerRaceOf(state, driverId));
      const outcomes = policies.map((policy) => {
        const run = runPolicy(plannedLaps, world.balance, policy);
        const atFlag = run.laps.at(-1);
        if (!atFlag) throw new RangeError('A race has at least its start');
        const [aimed] = run.aimedCalls;
        if (aimed && (policy.kind === 'undercut' || policy.kind === 'overcut')) {
          const attempt = attemptOf(policy, aimed, run.laps, plannedLaps);
          if (attempt) attempts.push(attempt);
        }
        const finished = raceResultOf(
          atFlag.race,
          raceInput.qualifyingFailures,
          world.balance.pitRules,
        );
        return outcomeOf(
          finished.classified,
          finished.disqualified ?? [],
          driverId,
          run.calls.length > 0,
          world.points,
        );
      });
      if (outcomes[0]?.finish !== teamPlanFinish) {
        throw new Error(`The first policy did not replay the team plan of ${driverId}`);
      }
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

  const circuitIds = [...new Set(samples.map((sample) => sample.circuitId))];
  return {
    races,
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
  };
}

/* A car's outcome from a race's classified and disqualified cars. */
function outcomeOf(
  classified: readonly { readonly driverId: string }[],
  disqualified: readonly { readonly driverId: string }[],
  driverId: string,
  called: boolean,
  points: PointsSystem,
): CallOutcome {
  const finish = [...classified, ...disqualified].findIndex((entry) => entry.driverId === driverId);
  if (finish < 0) throw new RangeError(`${driverId} did not take the flag`);
  const isDisqualified = finish >= classified.length;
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
  const aheadWithCall = aheadOnceBothStopped(calledLaps, lap, targetDriverId);
  const aheadWithoutCall = aheadOnceBothStopped(plannedLaps, lap, targetDriverId);
  if (aheadWithCall === null || aheadWithoutCall === null) return null;
  return { kind, label, gapInSeconds, aheadWithCall, aheadWithoutCall };
}

/**
 * Whether the player's car is ahead of the target at the end of the first lap, from `callLap` on,
 * by which both have made one more stop than the player had before it. If they never both do, it
 * is judged at the flag. Null when either car breaks down first. `laps[i]` is the race after i
 * laps.
 */
export function aheadOnceBothStopped(
  laps: readonly PlayerRace[],
  callLap: number,
  targetDriverId: string,
): boolean | null {
  const before = laps[callLap - 1];
  if (!before) throw new RangeError(`The race has no lap ${callLap}`);
  const stopsBefore = playerCar(before).stopsMade.length;
  let ahead: boolean | null = null;
  for (const playerRace of laps.slice(callLap)) {
    const { cars } = playerRace.race;
    const player = playerCar(playerRace);
    const target = cars.find((car) => car.entry.driverId === targetDriverId);
    if (!target) throw new RangeError(`${targetDriverId} is not in this race`);
    if (player.retiredOnLap !== null || target.retiredOnLap !== null) return null;
    ahead = cars.indexOf(player) < cars.indexOf(target);
    if (player.stopsMade.length > stopsBefore && target.stopsMade.length > stopsBefore) break;
  }
  return ahead;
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
        (attempt) =>
          attempt.label === label &&
          GAP_BANDS.find((band) => attempt.gapInSeconds <= band.upToInSeconds)?.label === gapBand,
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
