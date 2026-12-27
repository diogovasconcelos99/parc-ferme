/**
 * Overtakes as they happen on the race clock, for whatever wants to show them. What the screen
 * shows of the race comes from the clock's time alone, so missing one changes no order.
 */
import { useEffect, useState } from 'react';
import type { PreciseRaceTime } from './raceClock';
import type { TimelinePass } from './raceTimeline';

/** How long a car that has overtaken stays highlighted, in milliseconds of screen time. */
export const OVERTAKE_HIGHLIGHT_IN_MILLISECONDS = 1500;

/**
 * Calls `onOvertake` for each pass the clock moves over, until the function it returns is called.
 * Passes already behind the clock, or skipped over, are not told.
 */
export function subscribeToOvertakes(
  time: PreciseRaceTime,
  passes: readonly TimelinePass[],
  onOvertake: (pass: TimelinePass) => void,
): () => void {
  let previousInSeconds = time.raceTimeInSeconds();
  return time.subscribe((skipped) => {
    const nowInSeconds = time.raceTimeInSeconds();
    for (const pass of passes) {
      const { attackerTimeInSeconds } = pass;
      if (
        !skipped &&
        attackerTimeInSeconds > previousInSeconds &&
        attackerTimeInSeconds <= nowInSeconds
      ) {
        onOvertake(pass);
      }
    }
    previousInSeconds = nowInSeconds;
  });
}

/** The drivers who have just overtaken, to highlight them for a moment. */
export function useOvertakingDriverIds(
  time: PreciseRaceTime,
  passes: readonly TimelinePass[],
): ReadonlySet<string> {
  const [driverIds, setDriverIds] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    /* One timer a driver, so a second overtake starts its highlight's time again. */
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const show = () => setDriverIds(new Set(timers.keys()));
    const unsubscribe = subscribeToOvertakes(time, passes, ({ attackerDriverId }) => {
      clearTimeout(timers.get(attackerDriverId));
      timers.set(
        attackerDriverId,
        setTimeout(() => {
          timers.delete(attackerDriverId);
          show();
        }, OVERTAKE_HIGHLIGHT_IN_MILLISECONDS),
      );
      show();
    });
    return () => {
      unsubscribe();
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, [time, passes]);

  return driverIds;
}
