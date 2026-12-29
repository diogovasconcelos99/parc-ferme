/**
 * The safety car: which incidents bring it out and for how long, and what cars do while it is out.
 *
 * It is called the moment an incident happens. For the rest of that lap and the whole of the next
 * one, every car keeps to the yellow flag pace, so the gaps hold. The cars then queue up behind the
 * safety car, which is slower still, until racing starts again on the lap after its last. Nobody
 * passes, errs or has contact meanwhile, though cars still break down, and stops cost less.
 */
import type { SafetyCarBalance, TyreBalance } from './balance';
import type { CarState, RaceState, SafetyCar } from './schema';

/** Something on a lap that may bring out the safety car. */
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

/**
 * The safety car a lap's incidents bring out, or undefined when none does. The one roll is shared
 * out between them in the order they happened, so each keeps its own chance. The laps it stays out
 * count the one it is called on, and it stays to the flag when the race has fewer left. The last lap
 * never gets one.
 */
export function safetyCarBroughtOut(
  causes: readonly SafetyCarCause[],
  rolls: SafetyCarRolls,
  { lap, raceLaps }: { readonly lap: number; readonly raceLaps: number },
  { shortestStayInLaps, longestStayInLaps }: SafetyCarBalance,
): SafetyCar | undefined {
  if (lap >= raceLaps) return undefined;
  const inOrder = [...causes].sort((a, b) => a.happenedAtInSeconds - b.happenedAtInSeconds);
  let chanceOfNone = 1;
  const cause = inOrder.find(({ chance }) => {
    chanceOfNone *= 1 - chance;
    return rolls.call < 1 - chanceOfNone;
  });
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
  { calledOnLap, calledAtInSeconds, lastLap }: SafetyCar,
  { lap, endedAtInSeconds }: { readonly lap: number; readonly endedAtInSeconds: number },
): boolean {
  return lap >= calledOnLap && lap <= lastLap && endedAtInSeconds > calledAtInSeconds;
}

/** A running car on a whole lap with the safety car out. */
export interface SafetyCarRun {
  readonly startInSeconds: number;
  /** The stop's pit loss if it pits on the lap, else 0. */
  readonly pitLossInSeconds: number;
  finishInSeconds: number;
}

/**
 * The cars on a lap after the one the safety car was called on, in their order at the end of it,
 * with their finish times set. `runs` come in running order. Only a stop changes the order.
 *
 * On the first such lap the gaps hold. From the second the leader is behind the safety car, and
 * every other car keeps to the yellow flag pace until it catches the queue.
 */
export function settleSafetyCarLap<Run extends SafetyCarRun>(
  runs: readonly Run[],
  { lap, safetyCar }: { readonly lap: number; readonly safetyCar: SafetyCar },
  referenceLapInSeconds: number,
  balance: SafetyCarBalance,
): Run[] {
  const { yellowLapMultiplier, queueLapMultiplier, queueGapInSeconds } = balance;
  const isQueueing = lap > safetyCar.calledOnLap + 1;
  let aheadInSeconds = -Infinity;
  for (const [place, run] of runs.entries()) {
    const { startInSeconds } = run;
    let onTrackInSeconds = slowedFinishInSeconds(
      { startInSeconds, finishInSeconds: startInSeconds + referenceLapInSeconds },
      safetyCar.calledAtInSeconds,
      isQueueing && place === 0 ? queueLapMultiplier : yellowLapMultiplier,
    );
    if (isQueueing) {
      onTrackInSeconds = Math.max(onTrackInSeconds, aheadInSeconds + queueGapInSeconds);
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
        ahead.finishInSeconds + queueGapInSeconds,
      );
    }
  }
  return inOrder;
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
 * was out as the car reached the pit entry, which comes after the last overtaking spot.
 */
export function lastLapPitLossInSeconds(
  { circuit, lapsCompleted, safetyCar }: Pick<RaceState, 'circuit' | 'lapsCompleted' | 'safetyCar'>,
  car: Pick<CarState, 'lastLapSpotTimesInSeconds'>,
  balance: SafetyCarBalance,
): number {
  const reachedPitEntryInSeconds = car.lastLapSpotTimesInSeconds?.at(-1) ?? 0;
  const wasSafetyCarOut =
    safetyCar !== undefined &&
    (lapsCompleted > safetyCar.calledOnLap ||
      reachedPitEntryInSeconds > safetyCar.calledAtInSeconds);
  return wasSafetyCarOut ? safetyCarPitLossInSeconds(circuit, balance) : circuit.pitLossInSeconds;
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
