/** The time a car that carries on loses to contact or to its driver's own error. */
import type { CrashBalance } from '../balance';

/** The least and the most time an incident can cost, as the crashes and errors balance have them. */
type LostTimeRange = Pick<CrashBalance, 'minimumLostTimeInSeconds' | 'maximumLostTimeInSeconds'>;

/**
 * How much time a car loses, in seconds, from a roll uniform in [0, 1). The more time it is, the
 * less likely: the likelihood falls in a straight line from the least time to nothing at the most,
 * so the average is a third of the way between them.
 */
export function lostTimeInSecondsOf(
  roll: number,
  { minimumLostTimeInSeconds, maximumLostTimeInSeconds }: LostTimeRange,
): number {
  const share = 1 - Math.sqrt(1 - roll);
  return minimumLostTimeInSeconds + share * (maximumLostTimeInSeconds - minimumLostTimeInSeconds);
}
