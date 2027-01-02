/**
 * The safety car: which incidents bring it out and for how long, and what cars do while it is out.
 *
 * It is called the moment an incident happens. From then on every car keeps to the yellow flag pace,
 * so the gaps hold, and each team weighs a stop as its car next reaches the pit entry. The safety
 * car joins on the lap after the leader does so, and the cars queue up behind it, slower still, while
 * those further back catch up. It stays out until the last of them is in the queue, and racing starts
 * again on the lap after its last. Nobody passes, errs or has contact meanwhile, though cars still
 * break down, and stops cost less.
 */
import type { SafetyCarBalance, TyreBalance } from '../balance';
import type { CarState, RaceState, SafetyCar } from '../schema';

/** Something on a lap that may bring out the safety car, or a red flag. */
export interface SafetyCarCause {
  readonly happenedAtInSeconds: number;
  /** The chance that it does. */
  readonly chance: number;
}

/** The rolls a lap takes for the safety car, each uniform in [0, 1). */
export interface SafetyCarRolls {
  readonly call: number;
  /** Two rolls for how long it stays: the lower one counts, so short periods are likelier. */
  readonly laps: readonly [number, number];
}

/** A safety car as it is called, before the lap it is called on has settled when it joins. */
export type SafetyCarCalled = Pick<SafetyCar, 'calledOnLap' | 'calledAtInSeconds' | 'lastLap'>;

/**
 * The safety car a lap's incidents bring out, or undefined when none does. The laps it
 * stays out count the one it is called on, and it stays to the flag when the race has fewer left. The
 * last lap never gets one.
 */
export function safetyCarBroughtOut(
  causes: readonly SafetyCarCause[],
  rolls: SafetyCarRolls,
  { lap, raceLaps }: { readonly lap: number; readonly raceLaps: number },
  { shortestStayInLaps, longestStayInLaps }: SafetyCarBalance,
): SafetyCarCalled | undefined {
  if (lap >= raceLaps) return undefined;
  const cause = firstToTakeEffect(causes, rolls.call);
  if (!cause) return undefined;
  const extraLaps = Math.floor(
    Math.min(...rolls.laps) * (longestStayInLaps - shortestStayInLaps + 1),
  );
  return {
    calledOnLap: lap,
    calledAtInSeconds: cause.happenedAtInSeconds,
    lastLap: Math.min(lap + shortestStayInLaps + extraLaps - 1, raceLaps),
  };
}

/**
 * The first of a lap's causes to take effect, or undefined when none does. The one roll, uniform in
 * [0, 1), is shared out between them in the order they happened, so each keeps its own chance.
 */
export function firstToTakeEffect(
  causes: readonly SafetyCarCause[],
  roll: number,
): SafetyCarCause | undefined {
  const inOrder = [...causes].sort((a, b) => a.happenedAtInSeconds - b.happenedAtInSeconds);
  let chanceOfNone = 1;
  return inOrder.find(({ chance }) => {
    chanceOfNone *= 1 - chance;
    return roll < 1 - chanceOfNone;
  });
}

/** A car at the end of the lap the safety car was called on. */
export interface CarAfterCall {
  readonly driverId: string;
  /** When it reached the pit entry on that lap, in seconds. */
  readonly pitEntryInSeconds: number;
  /** When it ended that lap, in seconds. */
  readonly finishInSeconds: number;
}

/**
 * A safety car once the lap it is called on has been run: the lap each car first reaches the pit
 * entry on after the call, and the one it joins on, right after the last of them. It stays out long
 * enough to lead the queue for a lap, unless the race ends first.
 *
 * A car that had passed the pit entry gets there again on the next lap, or on a later one when it
 * was so far ahead of the incident that it had passed that one too.
 */
export function safetyCarAfterCall(
  called: SafetyCarCalled,
  cars: readonly CarAfterCall[],
  {
    pitEntryAt,
    referenceLapInSeconds,
    raceLaps,
  }: {
    readonly pitEntryAt: number;
    readonly referenceLapInSeconds: number;
    readonly raceLaps: number;
  },
): SafetyCar {
  const { calledOnLap, calledAtInSeconds } = called;
  const firstPitEntryLaps: Record<string, number> = {};
  let joinsOnLap = calledOnLap + 1;
  for (const { driverId, pitEntryInSeconds, finishInSeconds } of cars) {
    let lap = calledOnLap;
    let reachedInSeconds = pitEntryInSeconds;
    let lapStartInSeconds = finishInSeconds;
    while (reachedInSeconds <= calledAtInSeconds) {
      lap += 1;
      reachedInSeconds = lapStartInSeconds + referenceLapInSeconds * pitEntryAt;
      lapStartInSeconds += referenceLapInSeconds;
    }
    firstPitEntryLaps[driverId] = lap;
    joinsOnLap = Math.max(joinsOnLap, lap + 1);
  }
  const lastLap = Math.min(Math.max(called.lastLap, joinsOnLap), raceLaps);
  return { ...called, lastLap, firstPitEntryLaps, joinsOnLap };
}

/** When a car ends a stretch it would end at `finishInSeconds`, slowed from `slowFromInSeconds` on. */
export function slowedFinishInSeconds(
  {
    startInSeconds,
    finishInSeconds,
  }: { readonly startInSeconds: number; readonly finishInSeconds: number },
  slowFromInSeconds: number,
  lapMultiplier: number,
): number {
  if (finishInSeconds <= slowFromInSeconds) return finishInSeconds;
  const slowStartInSeconds = Math.max(startInSeconds, slowFromInSeconds);
  return slowStartInSeconds + (finishInSeconds - slowStartInSeconds) * lapMultiplier;
}

/** Whether the safety car slowed a car on any part of the lap it ended at `endedAtInSeconds`. */
export function isSlowedBySafetyCar(
  { calledOnLap, calledAtInSeconds, lastLap }: SafetyCarCalled,
  { lap, endedAtInSeconds }: { readonly lap: number; readonly endedAtInSeconds: number },
): boolean {
  return lap >= calledOnLap && lap <= lastLap && endedAtInSeconds > calledAtInSeconds;
}

/** A running car on a whole lap with the safety car out. */
export interface SafetyCarRun {
  readonly startInSeconds: number;
  /** The stop's pit loss if it pits on the lap, else 0. */
  readonly pitLossInSeconds: number;
  /** How far behind the car ahead it queues on the lap. */
  readonly queueGapInSeconds: number;
  finishInSeconds: number;
}

/**
 * The cars on a lap after the one the safety car was called on, in their order at the end of it,
 * with their finish times set. `runs` come in running order. Only a stop changes the order.
 *
 * The gaps hold until the lap it joins on. From then the leader is behind the safety car, and every
 * other car drives faster until it catches the queue.
 */
export function settleSafetyCarLap<Run extends SafetyCarRun>(
  runs: readonly Run[],
  {
    lap,
    safetyCar,
  }: {
    readonly lap: number;
    readonly safetyCar: Pick<SafetyCar, 'calledAtInSeconds' | 'joinsOnLap'>;
  },
  referenceLapInSeconds: number,
  balance: SafetyCarBalance,
): Run[] {
  const { yellowLapMultiplier, queueLapMultiplier, catchUpLapMultiplier } = balance;
  const isQueueing = lap >= safetyCar.joinsOnLap;
  let aheadInSeconds = -Infinity;
  for (const [place, run] of runs.entries()) {
    const { startInSeconds } = run;
    const queueingLapMultiplier = place === 0 ? queueLapMultiplier : catchUpLapMultiplier;
    let onTrackInSeconds = slowedFinishInSeconds(
      { startInSeconds, finishInSeconds: startInSeconds + referenceLapInSeconds },
      safetyCar.calledAtInSeconds,
      isQueueing ? queueingLapMultiplier : yellowLapMultiplier,
    );
    if (isQueueing) {
      onTrackInSeconds = Math.max(onTrackInSeconds, aheadInSeconds + run.queueGapInSeconds);
    }
    aheadInSeconds = onTrackInSeconds;
    run.finishInSeconds = onTrackInSeconds + run.pitLossInSeconds;
  }
  const inOrder = [...runs].sort((a, b) => a.finishInSeconds - b.finishInSeconds);
  if (isQueueing) {
    /* A car that rejoins from the pits takes a place in the queue of its own. */
    for (const [place, run] of inOrder.entries()) {
      const ahead = inOrder[place - 1];
      if (!ahead) continue;
      run.finishInSeconds = Math.max(
        run.finishInSeconds,
        ahead.finishInSeconds + run.queueGapInSeconds,
      );
    }
  }
  return inOrder;
}

/* Leeway for the rounding of adding up the gaps of a queue, in seconds. */
const QUEUE_ROUNDING_IN_SECONDS = 1e-6;

/**
 * The safety car at the end of a lap. On the lap before its last it looks ahead: when some car would
 * end that last lap still short of the queue, it stays out a lap more, unless the race ends first.
 * `runs` are the cars still running as they start the next lap, in running order.
 */
export function safetyCarUntilQueueCloses(
  safetyCar: SafetyCar,
  runs: readonly SafetyCarRun[],
  {
    lapsCompleted,
    raceLaps,
    referenceLapInSeconds,
  }: {
    readonly lapsCompleted: number;
    readonly raceLaps: number;
    readonly referenceLapInSeconds: number;
  },
  balance: SafetyCarBalance,
): SafetyCar {
  const { lastLap } = safetyCar;
  if (lapsCompleted !== lastLap - 1 || lastLap >= raceLaps) return safetyCar;
  const atEndOfLastLap = settleSafetyCarLap(
    runs.map((run) => ({ ...run })),
    { lap: lastLap, safetyCar },
    referenceLapInSeconds,
    balance,
  );
  const [first] = atEndOfLastLap;
  const last = atEndOfLastLap.at(-1);
  if (!first || !last) return safetyCar;
  const closedQueueInSeconds = atEndOfLastLap
    .slice(1)
    .reduce((total, run) => total + run.queueGapInSeconds, 0);
  const isClosed =
    last.finishInSeconds - first.finishInSeconds <=
    closedQueueInSeconds + QUEUE_ROUNDING_IN_SECONDS;
  return isClosed ? safetyCar : { ...safetyCar, lastLap: lastLap + 1 };
}

/** What a stop costs in the pit lane with the safety car out, in seconds. */
export function safetyCarPitLossInSeconds(
  { pitLossInSeconds }: RaceState['circuit'],
  { pitLossShare }: SafetyCarBalance,
): number {
  return pitLossInSeconds * pitLossShare;
}

/**
 * What a stop with the safety car out costs a car over the race, in seconds, where one in racing
 * costs `stopCostInSeconds`: the cheaper pit lane, and what the new set loses on its out-lap, which
 * is nothing unless racing starts again on it.
 */
export function safetyCarStopCostInSeconds(
  circuit: RaceState['circuit'],
  {
    safetyCar,
    tyres: { outLapLossInSeconds = 0 },
  }: {
    readonly safetyCar: SafetyCarBalance;
    readonly tyres: Pick<TyreBalance, 'outLapLossInSeconds'>;
  },
  { isOutLapRaced }: { readonly isOutLapRaced: boolean },
): number {
  return safetyCarPitLossInSeconds(circuit, safetyCar) + (isOutLapRaced ? outLapLossInSeconds : 0);
}

/**
 * What a stop on the last lap run cost a car in the pit lane, in seconds: less when the safety car
 * was out as the car reached the pit entry, and more for a new front wing or a penalty, which take as
 * long either way.
 */
export function lastLapPitLossInSeconds(
  {
    circuit,
    safetyCar,
  }: {
    readonly circuit: RaceState['circuit'];
    readonly safetyCar?: Pick<SafetyCar, 'calledAtInSeconds'> | undefined;
  },
  {
    lastLapPitEntryInSeconds = Infinity,
    lastLapExtraStopInSeconds = 0,
  }: Pick<CarState, 'lastLapPitEntryInSeconds' | 'lastLapExtraStopInSeconds'>,
  balance: SafetyCarBalance,
): number {
  const wasSafetyCarOut =
    safetyCar !== undefined && lastLapPitEntryInSeconds > safetyCar.calledAtInSeconds;
  const pitLossInSeconds = wasSafetyCarOut
    ? safetyCarPitLossInSeconds(circuit, balance)
    : circuit.pitLossInSeconds;
  return pitLossInSeconds + lastLapExtraStopInSeconds;
}

/**
 * How much time over the rest of the race a team must gain from a stop with the safety car out to
 * make it, in seconds, from a roll uniform in [0, 1): some teams are bolder than others.
 */
export function gainToBoxInSeconds(
  roll: number,
  { leastGainToBoxInSeconds, mostGainToBoxInSeconds }: SafetyCarBalance,
): number {
  return leastGainToBoxInSeconds + roll * (mostGainToBoxInSeconds - leastGainToBoxInSeconds);
}

/**
 * How much time over the rest of the race a team wants from a stop for the weather behind the
 * safety car, in seconds, by its roll. What the stop costs is already taken off what it gains.
 */
export function gainToBoxForWeatherInSeconds(
  roll: number,
  { leastGainToBoxForWeatherInSeconds, mostGainToBoxForWeatherInSeconds }: SafetyCarBalance,
): number {
  return (
    leastGainToBoxForWeatherInSeconds +
    roll * (mostGainToBoxForWeatherInSeconds - leastGainToBoxForWeatherInSeconds)
  );
}

/**
 * The lap teams expect to race again from, on a lap the safety car is out: the one after its
 * shortest stay, or the next one once it has stayed that long.
 */
export function racingAgainFromLap(
  { calledOnLap }: Pick<SafetyCar, 'calledOnLap'>,
  lap: number,
  { shortestStayInLaps }: SafetyCarBalance,
): number {
  return Math.max(calledOnLap + shortestStayInLaps, lap + 1);
}
