/**
 * Cars on track getting in each other's way: who is held up behind whom, and the chance of getting
 * past. The race settles traffic once at the line, or at every overtaking spot (see battles.ts).
 */
import { integerPower, portableExp, square } from '../shared';
import type { BattleBalance, OvertakingBalance } from './balance';
import { STRONGEST_SPOT, type OvertakingSpot } from './overtakingSpots';
import type { CarState } from './schema';

/* Halved this often, a share is under 1 in 8000 and counts as none. */
const NEGLIGIBLE_HALVINGS = 13;
/*
 * The bell curve, worked out ahead: every car needs its share at every spot. Reading it between two
 * steps is within a millionth of the curve.
 */
const STEPS_PER_HALVING = 256;
const SHARES = Array.from({ length: NEGLIGIBLE_HALVINGS * STEPS_PER_HALVING + 2 }, (_, step) =>
  portableExp((-Math.LN2 * step) / STEPS_PER_HALVING),
);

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
  /**
   * How close behind the car ahead this car ends a stretch when it is held up on this lap, in
   * seconds. Without it, the following gap.
   */
  readonly followingGapInSeconds?: number;
}

/**
 * The cars on track over a stretch, from the front, in their order at the end of it, with their
 * finish times settled. Each car is weighed against the car now ahead of it only, so it passes at
 * most one car a stretch, though a slow car can be passed by several. `getsPast` says whether a car
 * passes the one ahead; it may delay either of them first.
 *
 * It answers `'contact'` when the two hit each other. Then neither passes, and `isOutOfQueue` says
 * which of them leave the queue, retired or delayed, so that nobody is held up behind them: those
 * are left out of the result. A car that stays in is held up only by the car now ahead of it.
 */
export function settleTraffic<Run extends TrafficRun>(
  runs: readonly Run[],
  followingGapInSeconds: number,
  getsPast: (run: Run, ahead: Run) => boolean | 'contact',
  isOutOfQueue: (run: Run) => boolean = () => false,
): Run[] {
  /* Settled in one array: the battles do this at every spot of every lap. */
  const placed = runs.slice();
  const gapOf = (follower: Run) => follower.followingGapInSeconds ?? followingGapInSeconds;
  for (let index = 1; index < placed.length; index++) {
    const run = placed[index] as Run;
    const ahead = placed[index - 1] as Run;
    const outcome = getsPast(run, ahead);
    if (outcome === 'contact') {
      const staying = [ahead, run].filter((car) => !isOutOfQueue(car));
      let front = placed[index - 2];
      for (const car of [ahead, run]) {
        /* The car ahead is already settled, unless the car it was behind has now changed. */
        if (car === ahead && !isOutOfQueue(ahead)) {
          front = ahead;
          continue;
        }
        car.finishInSeconds = Math.max(
          car.cleanAirFinishInSeconds,
          front ? front.finishInSeconds + gapOf(car) : -Infinity,
        );
        if (!isOutOfQueue(car)) front = car;
      }
      placed.splice(index - 1, 2, ...staying);
      /* With both gone from the very front, the loop carries on from the new leader. */
      index = Math.max(index + staying.length - 2, 0);
    } else if (outcome) {
      const front = placed[index - 2];
      /* It ends no later than the car it passed would have, and never past the next. */
      run.finishInSeconds = Math.min(run.cleanAirFinishInSeconds, ahead.finishInSeconds);
      if (front) {
        run.finishInSeconds = Math.max(run.finishInSeconds, front.finishInSeconds + gapOf(run));
      }
      ahead.finishInSeconds = Math.max(ahead.finishInSeconds, run.finishInSeconds + gapOf(ahead));
      placed[index - 1] = run;
      placed[index] = ahead;
    } else {
      run.finishInSeconds = Math.max(
        run.cleanAirFinishInSeconds,
        ahead.finishInSeconds + gapOf(run),
      );
    }
  }
  return placed;
}

/**
 * The share of its pass chance a car keeps at a gap behind the car ahead: all of it up to the
 * following gap, half at `halfPassChanceGapInSeconds`, and next to nothing from twice that on,
 * along a bell curve. In saves with a gap threshold instead, all of it up to the threshold and null
 * beyond it.
 */
export function gapShareOf(gapInSeconds: number, overtaking: OvertakingBalance): number | null {
  const {
    halfPassChanceGapInSeconds,
    gapThresholdInSeconds = 0,
    followingGapInSeconds,
  } = overtaking;
  if (halfPassChanceGapInSeconds === undefined) {
    return gapInSeconds > gapThresholdInSeconds ? null : 1;
  }
  if (gapInSeconds <= followingGapInSeconds) return 1;
  const halvings = square(
    (gapInSeconds - followingGapInSeconds) / (halfPassChanceGapInSeconds - followingGapInSeconds),
  );
  /* Most cars are this far apart: a share that changes nothing is not worth working out. */
  if (halvings > NEGLIGIBLE_HALVINGS) return 0;
  const step = halvings * STEPS_PER_HALVING;
  const below = Math.floor(step);
  const low = SHARES[below] as number;
  return low + ((SHARES[below + 1] as number) - low) * (step - below);
}

/**
 * A gap from beyond which a car has no chance to pass, whatever its pace, in seconds: a little past
 * where its share first counts as none, so no gap short of it is ever mistaken for one beyond.
 */
export function outOfReachGapInSeconds(overtaking: OvertakingBalance): number {
  const {
    halfPassChanceGapInSeconds,
    gapThresholdInSeconds = 0,
    followingGapInSeconds,
  } = overtaking;
  if (halfPassChanceGapInSeconds === undefined) return gapThresholdInSeconds;
  const halvingDistanceInSeconds = halfPassChanceGapInSeconds - followingGapInSeconds;
  return followingGapInSeconds + halvingDistanceInSeconds * Math.sqrt(NEGLIGIBLE_HALVINGS + 1);
}

/*
 * The chance that a car passes the car ahead on a lap, from the gap between them at its start and
 * how much quicker the car is on it (negative when slower): the chance its pace gives it, times the
 * share its gap leaves it (see `gapShareOf`), so null outside an older save's gap threshold and 0 for
 * a car that is no quicker. The pace's chance climbs along an S-shaped curve, through an even chance
 * at `evenPassChanceDeltaInSeconds`, always short of 1. Both cars are weighed on their clean-air laps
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
  /* A save with a gap threshold has no chance to give beyond it, whatever the pace. */
  const { halfPassChanceGapInSeconds } = overtaking;
  if (halfPassChanceGapInSeconds === undefined) {
    return gapShareOf(gapInSeconds, overtaking) === null
      ? null
      : paceChanceOf(advantageInSeconds, overtaking);
  }
  const paceChance = paceChanceOf(advantageInSeconds, overtaking);
  return paceChance === 0 ? 0 : paceChance * (gapShareOf(gapInSeconds, overtaking) ?? 0);
}

/** The pass chance the pace advantage gives a car right behind. */
export function paceChanceOf(advantageInSeconds: number, overtaking: OvertakingBalance): number {
  const { evenPassChanceDeltaInSeconds, certainPassAdvantageInSeconds } = overtaking;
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

/**
 * The pace advantage a car is judged on at an overtaking spot, in seconds: its own, helped by the
 * spot's tow and, against a car it is fighting back against, by the fight-back. The tow makes up
 * the whole of it for a car no quicker, and is the least a quicker car counts as, so more pace
 * never means less of a chance.
 */
export function spotAdvantageInSeconds({
  paceAdvantageInSeconds,
  spot,
  battles,
  isFightingBack,
}: {
  readonly paceAdvantageInSeconds: number;
  readonly spot: OvertakingSpot;
  readonly battles: BattleBalance;
  readonly isFightingBack: boolean;
}): number {
  const towInSeconds = (battles.towInSeconds * spot.strength) / STRONGEST_SPOT;
  const towedInSeconds =
    paceAdvantageInSeconds > 0
      ? Math.max(paceAdvantageInSeconds, towInSeconds)
      : paceAdvantageInSeconds + towInSeconds;
  const fightsBack = isFightingBack && paceAdvantageInSeconds > 0;
  return towedInSeconds + (fightsBack ? (battles.fightBack?.advantageInSeconds ?? 0) : 0);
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
