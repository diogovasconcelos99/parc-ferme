/**
 * A lap raced as battles at the circuit's overtaking spots. The lap is run a stretch at a time,
 * from each spot to the next and then to the line, and traffic is settled at the end of each. At a
 * spot, a car close enough behind another may pass it or be denied; at the line it can only be
 * held up. Only a car far quicker than the one ahead passes anywhere. A pitting car races like any other up to the last spot, so a pit call made before the
 * pit entry changes nothing that has already happened on the lap.
 */
import { integerPower } from '../shared';
import type { BattleBalance, OvertakingBalance } from './balance';
import type { OvertakingSpot } from './overtakingSpots';
import type { CarState, OvertakingMove } from './schema';
import {
  gapShareOf,
  outOfReachGapInSeconds,
  paceChanceOf,
  settleTraffic,
  spotAdvantageInSeconds,
  type TrafficRun,
} from './traffic';

type FightBack = NonNullable<CarState['fightBack']>;

/** One car's lap as the battles need it. */
export interface BattleRun extends TrafficRun {
  readonly car: Pick<CarState, 'entry' | 'gridSlot' | 'fightBack'>;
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
  /** The fight-backs still on after the lap, by grid slot. */
  readonly fightBacks: ReadonlyMap<number, FightBack>;
}

/* A car over one stretch: one object a car for the whole lap, set again for each stretch. */
interface Stretch<Run> extends TrafficRun {
  readonly run: Run;
  startInSeconds: number;
  /** Its clean-air lap less the out-lap and pit losses, which the stretches share out. */
  readonly drivingInSeconds: number;
  /** Its race time at the end of each stretch up to a spot. */
  readonly spotTimesInSeconds: number[];
  /** The fight-back it is on, if any, and whether it started on this lap. */
  fightBack: FightBack | undefined;
  isFightBackNew: boolean;
}

/**
 * The fight-back a car starts once it has been passed: one against the car that passed it, when it
 * is the quicker of the two and is not pitting on the lap, in a race with fight-backs.
 */
export function fightBackStartedByPass({
  attackerDriverId,
  isDefenderQuicker,
  isDefenderPitting,
  battles,
}: {
  readonly attackerDriverId: string;
  readonly isDefenderQuicker: boolean;
  readonly isDefenderPitting: boolean;
  readonly battles: Pick<BattleBalance, 'fightBack'>;
}): FightBack | undefined {
  if (!battles.fightBack || !isDefenderQuicker || isDefenderPitting) return undefined;
  return { againstDriverId: attackerDriverId, lapsLeft: battles.fightBack.laps };
}

/**
 * Runs one lap's battles. `runs` are the cars still running, in running order, and `rollOf` gives
 * a car's roll at a spot, uniform in [0, 1). Sets each run's `finishInSeconds`.
 *
 * At a spot, a car's chance is its chance over a whole lap, on its pace advantage as the tow and
 * any fight-back help it (see `spotAdvantageInSeconds`), shared out by the spot's strength: two
 * cars alone that meet at every spot pass about as often as over an unshared lap. A car passed by
 * a slower one fights back against it, until it is past it again, pits, or runs out of laps. A car that does not get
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
  const { followingGapInSeconds, gapThresholdInSeconds, halfPassChanceGapInSeconds } = overtaking;
  const totalStrength = spots.reduce((sum, spot) => sum + spot.strength, 0);
  const moves: OvertakingMove[] = [];
  /* Most pairs of cars are further apart than this, or too slow even with the strongest tow. */
  const outOfReachInSeconds = outOfReachGapInSeconds(overtaking);
  let order = runs.map((run): Stretch<Run> => ({
    run,
    car: run.car,
    startInSeconds: run.startInSeconds,
    drivingInSeconds:
      run.cleanAirFinishInSeconds -
      run.startInSeconds -
      run.outLapLossInSeconds -
      run.pitLossInSeconds,
    cleanAirFinishInSeconds: run.startInSeconds,
    finishInSeconds: run.startInSeconds,
    lapWithoutNoiseInSeconds: run.lapWithoutNoiseInSeconds,
    followingGapInSeconds: run.followingGapInSeconds ?? followingGapInSeconds,
    spotTimesInSeconds: [],
    /* A stop ends the fight: the two are no longer racing from where the pass left them. */
    fightBack: run.pitting ? undefined : run.car.fightBack,
    isFightBackNew: false,
  }));

  /* Moves every car on to the next stretch, with the dirty air of a car it starts close behind. */
  const startStretch = (from: number, to: number) => {
    let aheadStartInSeconds = -Infinity;
    for (const stretch of order) {
      const { run } = stretch;
      /* Where the last stretch ended: the start of the lap, on the first. */
      const startInSeconds = stretch.finishInSeconds;
      const gapInSeconds = startInSeconds - aheadStartInSeconds;
      const dirtyAirShare =
        gapInSeconds > outOfReachInSeconds ? 0 : (gapShareOf(gapInSeconds, overtaking) ?? 0);
      stretch.startInSeconds = startInSeconds;
      stretch.cleanAirFinishInSeconds =
        startInSeconds +
        stretch.drivingInSeconds * (to - from) +
        (from === 0 ? run.outLapLossInSeconds : 0) +
        battles.dirtyAirInSecondsPerLap * dirtyAirShare * (to - from);
      stretch.finishInSeconds = stretch.cleanAirFinishInSeconds;
      aheadStartInSeconds = startInSeconds;
    }
  };

  const isFightingBack = (attacker: Stretch<Run>, defender: Stretch<Run>) =>
    attacker.fightBack?.againstDriverId === defender.car.entry.driverId;

  /* A pass settles the attacker's fight-back, and starts one for a quicker car it has passed. */
  const recordPass = (attacker: Stretch<Run>, defender: Stretch<Run>) => {
    if (isFightingBack(attacker, defender)) attacker.fightBack = undefined;
    const isDefenderQuicker = defender.lapWithoutNoiseInSeconds < attacker.lapWithoutNoiseInSeconds;
    const started = fightBackStartedByPass({
      attackerDriverId: attacker.car.entry.driverId,
      isDefenderQuicker,
      isDefenderPitting: defender.run.pitting,
      battles,
    });
    if (started) {
      defender.fightBack = started;
      defender.isFightBackNew = true;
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
      attacker.cleanAirFinishInSeconds <
      defender.finishInSeconds + (attacker.run.followingGapInSeconds ?? followingGapInSeconds);
    if (advantageInSeconds < passAnywhereAdvantageInSeconds || !catches) return false;
    moves.push({
      at,
      attackerDriverId: attacker.car.entry.driverId,
      defenderDriverId: defender.car.entry.driverId,
      passed: true,
    });
    recordPass(attacker, defender);
    return true;
  };

  let from = 0;
  for (const [spotIndex, spot] of spots.entries()) {
    startStretch(from, spot.at);
    order = settleTraffic(order, followingGapInSeconds, (attacker, defender) => {
      if (breezesPast(attacker, defender, spot.at)) return true;
      const gapInSeconds = attacker.startInSeconds - defender.startInSeconds;
      if (gapInSeconds > outOfReachInSeconds) return false;
      const paceAdvantageInSeconds =
        defender.lapWithoutNoiseInSeconds - attacker.lapWithoutNoiseInSeconds;
      if (paceAdvantageInSeconds + battles.towInSeconds <= 0) return false;
      const share = gapShareOf(gapInSeconds, overtaking);
      if (!share) return false;
      const lapChance =
        share *
        paceChanceOf(
          spotAdvantageInSeconds({
            paceAdvantageInSeconds,
            spot,
            battles,
            isFightingBack: isFightingBack(attacker, defender),
          }),
          overtaking,
        );
      if (lapChance <= 0) return false;
      /* How close it is, from 1 right behind towards 0: it sets how often it is denied. */
      const closeness =
        halfPassChanceGapInSeconds === undefined && gapThresholdInSeconds
          ? 1 - gapInSeconds / gapThresholdInSeconds
          : share;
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
      if (passed) recordPass(attacker, defender);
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
  /* A fight-back that started on an earlier lap has used up one of its laps. */
  const fightBacks = new Map<number, FightBack>();
  for (const { car, fightBack, isFightBackNew } of order) {
    if (!fightBack) continue;
    const lapsLeft = isFightBackNew ? fightBack.lapsLeft : fightBack.lapsLeft - 1;
    if (lapsLeft > 0) fightBacks.set(car.gridSlot, { ...fightBack, lapsLeft });
  }
  return {
    fightBacks,
    finishers: [...onTrack, ...pitting].map(({ run }) => run),
    spotTimesInSeconds: new Map(
      order.map(({ car, spotTimesInSeconds }) => [car.gridSlot, spotTimesInSeconds]),
    ),
    moves,
  };
}
