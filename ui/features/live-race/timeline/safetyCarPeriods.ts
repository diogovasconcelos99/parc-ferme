/**
 * When the safety car is out, on the race clock. The engine runs it a lap at a time, so on screen
 * the cars queue up behind it, and racing starts again, as the leader crosses the line.
 */
import { isSlowedBySafetyCar, type RaceState, type SafetyCar } from '../../../../engine';

export interface SafetyCarPeriod extends SafetyCar {
  /**
   * When the leader starts its first lap behind the safety car, in seconds: until then every car
   * keeps to the yellow flag pace, so the gaps hold.
   */
  readonly queueStartsAtInSeconds: number;
  /** When the leader starts the last lap it is out, in seconds. */
  readonly lastLapStartsAtInSeconds: number;
  /** When racing starts again, in seconds, or the end of the race when it stays out to the flag. */
  readonly endsAtInSeconds: number;
  /** True when there is no racing after it. */
  readonly staysToFlag: boolean;
}

/** Every safety car of a race, in order, from the race after every lap. */
export function safetyCarPeriodsOf(
  raceStates: readonly RaceState[],
  finishInSeconds: number,
): readonly SafetyCarPeriod[] {
  const laps = raceStates.length - 1;
  return (raceStates.at(-1)?.safetyCars ?? []).map((safetyCar) => {
    const { joinsOnLap, calledAtInSeconds, lastLap } = safetyCar;
    const startOf = (lap: number) =>
      Math.max(lapEndInSeconds(raceStates, lap - 1) ?? finishInSeconds, calledAtInSeconds);
    const staysToFlag = lastLap >= laps;
    return {
      ...safetyCar,
      queueStartsAtInSeconds: startOf(joinsOnLap),
      lastLapStartsAtInSeconds: startOf(lastLap),
      endsAtInSeconds: staysToFlag ? finishInSeconds : startOf(lastLap + 1),
      staysToFlag,
    };
  });
}

/** The safety car out at a time on the race clock, if any. */
export function safetyCarAt(
  periods: readonly SafetyCarPeriod[],
  raceTimeInSeconds: number,
): SafetyCarPeriod | undefined {
  return periods.find(
    ({ calledAtInSeconds, endsAtInSeconds }) =>
      raceTimeInSeconds >= calledAtInSeconds && raceTimeInSeconds < endsAtInSeconds,
  );
}

/** Whether a safety car slowed any part of the lap a car ended at `endedAtInSeconds`. */
export function isSlowedLap(
  periods: readonly SafetyCarPeriod[],
  lap: number,
  endedAtInSeconds: number,
): boolean {
  return periods.some((period) => isSlowedBySafetyCar(period, { lap, endedAtInSeconds }));
}

/** When the first car crosses the line at the end of a lap, in seconds. Null when none does. */
export function lapEndInSeconds(raceStates: readonly RaceState[], lap: number): number | null {
  const first = raceStates[lap]?.cars[0];
  return first?.retiredOnLap === null ? first.raceTimeInSeconds : null;
}
