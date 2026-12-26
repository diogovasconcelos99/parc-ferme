/**
 * Cars on track getting in each other's way: who is held up behind whom, and the chance of getting
 * past. The race settles traffic once at the line, or at every overtaking spot (see battles.ts).
 */
import { integerPower, square } from '../shared';
import type { OvertakingBalance } from './balance';
import type { CarState } from './schema';

/* How sharply the pass chance climbs around an even chance: 3 keeps small advantages worth little. */
const PASS_CHANCE_STEEPNESS = 3;

/** One car over a stretch of track: a whole lap, or the way from one spot to the next. */
export interface TrafficRun {
  readonly car: Pick<CarState, 'entry' | 'gridSlot'>;
  /** The car's race time when the stretch starts, in seconds. */
  readonly startInSeconds: number;
  /** When it would end the stretch with nobody in its way, in seconds. */
  cleanAirFinishInSeconds: number;
  /** When it does end it, once traffic is settled, in seconds. */
  finishInSeconds: number;
  /**
   * The lap the car would run in clean air without the lap's noise or a stop, in seconds: its pace
   * on the day and its tyres, cold ones included. Passing is judged on this.
   */
  readonly lapWithoutNoiseInSeconds: number;
}

/**
 * The cars on track over a stretch, from the front, in their order at the end of it, with their
 * finish times settled. Each car is weighed against the car now ahead of it only, so it passes at
 * most one car a stretch, though a slow car can be passed by several. `getsPast` says whether a car
 * passes the one ahead; it may delay either of them first.
 */
export function settleTraffic<Run extends TrafficRun>(
  runs: readonly Run[],
  followingGapInSeconds: number,
  getsPast: (run: Run, ahead: Run) => boolean,
): Run[] {
  const placed: Run[] = [];
  for (const run of runs) {
    const ahead = placed[placed.length - 1];
    if (!ahead) {
      placed.push(run);
    } else if (getsPast(run, ahead)) {
      placed.pop();
      const front = placed[placed.length - 1];
      /* It ends no later than the car it passed would have, and never past the next. */
      run.finishInSeconds = Math.min(run.cleanAirFinishInSeconds, ahead.finishInSeconds);
      if (front) {
        run.finishInSeconds = Math.max(
          run.finishInSeconds,
          front.finishInSeconds + followingGapInSeconds,
        );
      }
      ahead.finishInSeconds = Math.max(
        ahead.finishInSeconds,
        run.finishInSeconds + followingGapInSeconds,
      );
      placed.push(run, ahead);
    } else {
      run.finishInSeconds = Math.max(
        run.cleanAirFinishInSeconds,
        ahead.finishInSeconds + followingGapInSeconds,
      );
      placed.push(run);
    }
  }
  return placed;
}

/*
 * The chance that a car passes the car ahead on a lap, from the gap between them at its start and
 * how much quicker the car is on it (negative when slower): null outside the gap threshold and 0 for
 * a car that is no quicker. From there it climbs along an S-shaped curve, through an even chance at
 * `evenPassChanceDeltaInSeconds`, always short of 1. Both cars are weighed on their clean-air laps
 * without the lap noise, so only a car with more pace on the day, from its car, its driver or its
 * tyres, gets by: never one that is only quicker through the lap's noise, or one behind a car held
 * up by another car's unlucky lap.
 *
 * With `certainPassAdvantageInSeconds` the curve still passes through the even chance, and reaches
 * 1 at that advantage.
 */
export function passChanceOf(
  gapInSeconds: number,
  advantageInSeconds: number,
  overtaking: OvertakingBalance,
): number | null {
  const { gapThresholdInSeconds, evenPassChanceDeltaInSeconds, certainPassAdvantageInSeconds } =
    overtaking;
  if (gapInSeconds > gapThresholdInSeconds) return null;
  if (evenPassChanceDeltaInSeconds === undefined) {
    return paceDeltaPassChance(advantageInSeconds, overtaking);
  }
  if (advantageInSeconds <= 0) return 0;
  /* The odds of passing against not passing: 1 to 1 at the even chance's advantage. */
  let odds = integerPower(advantageInSeconds / evenPassChanceDeltaInSeconds, PASS_CHANCE_STEEPNESS);
  if (certainPassAdvantageInSeconds !== undefined) {
    if (advantageInSeconds >= certainPassAdvantageInSeconds) return 1;
    odds *=
      (certainPassAdvantageInSeconds - evenPassChanceDeltaInSeconds) /
      (certainPassAdvantageInSeconds - advantageInSeconds);
  }
  return odds / (1 + odds);
}

/*
 * The pass chance in saves from before the even pass chance: 1 above the pace delta, and up to it
 * the balance's pass chance, 0 for a slower car or without one.
 */
function paceDeltaPassChance(
  advantageInSeconds: number,
  { paceDeltaInSeconds = Infinity, passChanceDeltaInSeconds }: OvertakingBalance,
): number {
  if (advantageInSeconds > paceDeltaInSeconds) return 1;
  if (passChanceDeltaInSeconds === undefined || advantageInSeconds <= 0) return 0;
  return square(Math.min(1, advantageInSeconds / passChanceDeltaInSeconds));
}
