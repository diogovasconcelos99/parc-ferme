/**
 * A lap raced as battles at the circuit's overtaking spots. The lap is run a stretch at a time,
 * from each spot to the next and then to the line, and traffic is settled at the end of each. At a
 * spot, a car close enough behind another may pass it or be denied; at the line it can only be
 * held up. Only a car far quicker than the one ahead passes anywhere. A pitting car races like any other up to the last spot, so a pit call made before the
 * pit entry changes nothing that has already happened on the lap.
 */
import { integerPower } from '../shared';
import type { BattleBalance, OvertakingBalance } from './balance';
import { STRONGEST_SPOT, type OvertakingSpot } from './overtakingSpots';
import type { OvertakingMove } from './schema';
import { passChanceOf, settleTraffic, type TrafficRun } from './traffic';

/** One car's lap as the battles need it. */
export interface BattleRun extends TrafficRun {
  readonly pitting: boolean;
  /** The part of its clean-air lap that cold tyres cost, all of it before the first spot. */
  readonly outLapLossInSeconds: number;
  /** The stop's pit loss if it pits on the lap, else 0. */
  readonly pitLossInSeconds: number;
}

/** A lap once its battles are settled. */
export interface BattleLap<Run extends BattleRun> {
  /** The cars not pitting, in their order at the line, then those pitting. */
  readonly finishers: readonly Run[];
  /** Each car's race time at each spot, by grid slot. */
  readonly spotTimesInSeconds: ReadonlyMap<number, readonly number[]>;
  /** Every pass and denied pass of the lap, in the order they happened. */
  readonly moves: readonly OvertakingMove[];
}

/* A car over one stretch: one object a car for the whole lap, set again for each stretch. */
interface Stretch<Run> extends TrafficRun {
  readonly run: Run;
  startInSeconds: number;
  /** Its race time at the end of each stretch up to a spot. */
  readonly spotTimesInSeconds: number[];
}

/**
 * Runs one lap's battles. `runs` are the cars still running, in running order, and `rollOf` gives
 * a car's roll at a spot, uniform in [0, 1). Sets each run's `finishInSeconds`.
 *
 * At a spot, a car's chance is its chance over a whole lap, with the tow added to its pace
 * advantage (all of it at the strongest spot), shared out by the spot's strength: two cars alone
 * that meet at every spot pass about as often as over an unshared lap. A car that does not get
 * past may have tried and been denied, more often the closer it is. A move costs both cars
 * `fightLossInSeconds`, and a car close behind another at the start of a stretch loses its share
 * of `dirtyAirInSecondsPerLap` on it.
 */
export function runBattleLap<Run extends BattleRun>({
  runs,
  spots,
  overtaking,
  battles,
  rollOf,
}: {
  readonly runs: readonly Run[];
  readonly spots: readonly OvertakingSpot[];
  readonly overtaking: OvertakingBalance;
  readonly battles: BattleBalance;
  readonly rollOf: (run: Run, spotIndex: number) => number;
}): BattleLap<Run> {
  const { followingGapInSeconds, gapThresholdInSeconds } = overtaking;
  const totalStrength = spots.reduce((sum, spot) => sum + spot.strength, 0);
  const moves: OvertakingMove[] = [];
  let order = runs.map((run): Stretch<Run> => ({
    run,
    car: run.car,
    startInSeconds: run.startInSeconds,
    cleanAirFinishInSeconds: run.startInSeconds,
    finishInSeconds: run.startInSeconds,
    lapWithoutNoiseInSeconds: run.lapWithoutNoiseInSeconds,
    spotTimesInSeconds: [],
  }));

  /* Moves every car on to the next stretch, with the dirty air of a car it starts close behind. */
  const startStretch = (from: number, to: number) => {
    let aheadStartInSeconds = -Infinity;
    for (const stretch of order) {
      const { run } = stretch;
      /* Where the last stretch ended: the start of the lap, on the first. */
      const startInSeconds = stretch.finishInSeconds;
      const isInDirtyAir = startInSeconds - aheadStartInSeconds <= gapThresholdInSeconds;
      const drivingInSeconds =
        run.cleanAirFinishInSeconds -
        run.startInSeconds -
        run.outLapLossInSeconds -
        run.pitLossInSeconds;
      stretch.startInSeconds = startInSeconds;
      stretch.cleanAirFinishInSeconds =
        startInSeconds +
        drivingInSeconds * (to - from) +
        (from === 0 ? run.outLapLossInSeconds : 0) +
        (isInDirtyAir ? battles.dirtyAirInSecondsPerLap * (to - from) : 0);
      stretch.finishInSeconds = stretch.cleanAirFinishInSeconds;
      aheadStartInSeconds = startInSeconds;
    }
  };

  /*
   * Whether a car is so much quicker that it goes past as it catches the car ahead, wherever that
   * is: one that would otherwise be held up, at a spot or between them. It takes no roll, costs
   * neither car time and cannot be denied.
   */
  const breezesPast = (attacker: Stretch<Run>, defender: Stretch<Run>, at: number) => {
    const { passAnywhereAdvantageInSeconds = Infinity } = battles;
    const advantageInSeconds =
      defender.lapWithoutNoiseInSeconds - attacker.lapWithoutNoiseInSeconds;
    const catches =
      attacker.cleanAirFinishInSeconds < defender.finishInSeconds + followingGapInSeconds;
    if (advantageInSeconds < passAnywhereAdvantageInSeconds || !catches) return false;
    moves.push({
      at,
      attackerDriverId: attacker.car.entry.driverId,
      defenderDriverId: defender.car.entry.driverId,
      passed: true,
    });
    return true;
  };

  let from = 0;
  for (const [spotIndex, spot] of spots.entries()) {
    const towInSeconds = (battles.towInSeconds * spot.strength) / STRONGEST_SPOT;
    startStretch(from, spot.at);
    order = settleTraffic(order, followingGapInSeconds, (attacker, defender) => {
      if (breezesPast(attacker, defender, spot.at)) return true;
      const gapInSeconds = attacker.startInSeconds - defender.startInSeconds;
      const lapChance = passChanceOf(
        gapInSeconds,
        defender.lapWithoutNoiseInSeconds - attacker.lapWithoutNoiseInSeconds + towInSeconds,
        overtaking,
      );
      if (lapChance === null || lapChance <= 0) return false;
      const closeness = gapThresholdInSeconds > 0 ? 1 - gapInSeconds / gapThresholdInSeconds : 1;
      const movesPerPass = 1 + battles.deniedMovesPerPass * closeness;
      const roll = rollOf(attacker.run, spotIndex);
      /*
       * The spot's pass chance is 1 - (1 - lapChance) ^ (strength / totalStrength). Raising both
       * sides to the total strength compares a roll with it without taking a root.
       */
      const missAtSpot = integerPower(1 - lapChance, spot.strength);
      const isUnder = (value: number) => integerPower(1 - value, totalStrength) > missAtSpot;
      if (!isUnder(roll / movesPerPass)) return false;

      const passed = isUnder(roll);
      attacker.cleanAirFinishInSeconds += battles.fightLossInSeconds;
      attacker.finishInSeconds += battles.fightLossInSeconds;
      defender.finishInSeconds += battles.fightLossInSeconds;
      moves.push({
        at: spot.at,
        attackerDriverId: attacker.car.entry.driverId,
        defenderDriverId: defender.car.entry.driverId,
        passed,
      });
      return passed;
    });
    for (const stretch of order) stretch.spotTimesInSeconds.push(stretch.finishInSeconds);
    from = spot.at;
  }

  /*
   * The last stretch, to the line: pitting cars leave the track, and the others can only be held up,
   * unless they are quick enough to pass anywhere.
   */
  startStretch(from, 1);
  const onTrack = settleTraffic(
    order.filter(({ run }) => !run.pitting),
    followingGapInSeconds,
    (attacker, defender) => breezesPast(attacker, defender, 1),
  );
  const pitting = order.filter(({ run }) => run.pitting);
  for (const { run, finishInSeconds } of onTrack) run.finishInSeconds = finishInSeconds;
  for (const { run, finishInSeconds } of pitting) {
    run.finishInSeconds = finishInSeconds + run.pitLossInSeconds;
  }
  return {
    finishers: [...onTrack, ...pitting].map(({ run }) => run),
    spotTimesInSeconds: new Map(
      order.map(({ car, spotTimesInSeconds }) => [car.gridSlot, spotTimesInSeconds]),
    ),
    moves,
  };
}
