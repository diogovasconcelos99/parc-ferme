/**
 * The randomness of each lap of a race. Both amounts are the engine's own rather than balance
 * values, so every career races with them, saved ones included.
 */

/**
 * The standard deviation of a lap's noise, as a share of the circuit's reference lap (0.167%), so
 * longer laps vary by more.
 */
const LAP_NOISE_SHARE_OF_REFERENCE_LAP = 0.00167;

/* How far either side of the following gap a held-up car can end a lap, in seconds. */
const FOLLOWING_GAP_NOISE_IN_SECONDS = 0.1;

/** The standard deviation of the noise of a lap at a circuit, in seconds. */
export function lapNoiseDeviationInSeconds(referenceLapInSeconds: number): number {
  return LAP_NOISE_SHARE_OF_REFERENCE_LAP * referenceLapInSeconds;
}

/**
 * How far behind the car ahead a held-up car ends a lap, in seconds: the following gap, moved up to
 * the noise either way by a roll uniform in [0, 1), and never past the car ahead.
 */
export function noisyFollowingGapInSeconds(followingGapInSeconds: number, roll: number): number {
  return Math.max(0, followingGapInSeconds + (2 * roll - 1) * FOLLOWING_GAP_NOISE_IN_SECONDS);
}
