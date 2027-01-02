/**
 * Red flags: which crashes stop the race, and when.
 *
 * From the moment of the crash every car keeps to the yellow flag pace, and nobody passes, errs or has
 * contact. The safety car may be out already, for an earlier incident of the same lap: a crash later on
 * that lap still happens if it is bad enough to stop the race, and the red flag takes over. At the end of the lap the leader is then on, the cars drive into the pit lane and queue there
 * in the order they arrive, which is the grid for the restart. A car well behind can crash when the
 * leader has already started the next lap: the race then stops at the end of that one. What happens
 * while the race is suspended is in lap/redFlagLap.ts.
 */
import type { RedFlagBalance } from '../balance';
import type { Incident, RaceState, RedFlagCalled } from '../schema';
import { firstToTakeEffect } from './safetyCar';

/** Contact or a driver's own error that retired at least one car. */
export interface RetiringCrash {
  readonly happenedAtInSeconds: number;
  readonly carsRetired: number;
  readonly incident: Incident;
}

/** What tells on which lap the leader is at a moment of a lap just run, or after it. */
export interface LeaderProgress {
  /** The lap just run. */
  readonly lap: number;
  /** When the first car ended it, in seconds. */
  readonly leaderFinishInSeconds: number;
  readonly referenceLapInSeconds: number;
  readonly raceLaps: number;
}

/**
 * The red flag the crashes of a lap bring out, from one roll uniform in [0, 1), or undefined when none
 * does. A crash while the leader is on the last lap, or home, never does, as nothing would be left to
 * restart for.
 */
export function redFlagBroughtOut(
  crashes: readonly RetiringCrash[],
  roll: number,
  leader: LeaderProgress,
  { chanceWhenOneCarRetires, chanceWhenBothCarsRetire }: RedFlagBalance,
): RedFlagCalled | undefined {
  const causes = crashes
    .filter(({ happenedAtInSeconds }) => leavesLapsAfter(happenedAtInSeconds, leader))
    .map(({ happenedAtInSeconds, carsRetired }) => ({
      happenedAtInSeconds,
      chance: carsRetired > 1 ? chanceWhenBothCarsRetire : chanceWhenOneCarRetires,
    }));
  const cause = firstToTakeEffect(causes, roll);
  return cause && { calledOnLap: leader.lap, calledAtInSeconds: cause.happenedAtInSeconds };
}

/** Whether the race has a lap left to restart for, if it stops for a crash at this race time. */
export function leavesLapsAfter(timeInSeconds: number, leader: LeaderProgress): boolean {
  return leaderLapAt(timeInSeconds, leader) < leader.raceLaps;
}

/**
 * From when every car keeps to the yellow flag pace before a stoppage, in seconds: the crash, or the
 * call of the safety car that was out by then.
 */
export function slowsFromInSeconds(
  { safetyCar }: Pick<RaceState, 'safetyCar'>,
  redFlag: RedFlagCalled,
): number {
  return Math.min(safetyCar?.calledAtInSeconds ?? Infinity, redFlag.calledAtInSeconds);
}

/*
 * The lap the leader is on at a race time, no earlier than the one just run. The laps after that one are
 * taken to be reference laps, the pace the laps between a crash and the stoppage are run at.
 */
function leaderLapAt(
  timeInSeconds: number,
  { lap, leaderFinishInSeconds, referenceLapInSeconds }: LeaderProgress,
): number {
  let leaderLap = lap;
  let endInSeconds = leaderFinishInSeconds;
  while (endInSeconds <= timeInSeconds) {
    leaderLap += 1;
    endInSeconds += referenceLapInSeconds;
  }
  return leaderLap;
}

/** Whether a lap is the first after a race suspension: a standing start, with no out-lap loss. */
export function isRestartLap({ redFlags }: Pick<RaceState, 'redFlags'>, lap: number): boolean {
  return redFlags.length > 0 && redFlags.some(({ stoppedAfterLap }) => stoppedAfterLap === lap - 1);
}
