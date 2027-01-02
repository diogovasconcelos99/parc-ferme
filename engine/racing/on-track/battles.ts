/**
 * A lap raced as battles at the circuit's overtaking spots. The lap is run a stretch at a time,
 * from each spot to the next and then to the line, and traffic is settled at the end of each. At a
 * spot, a car close enough behind another may pass it or be denied; at the line it can only be
 * held up. Only a car far quicker than the one ahead passes anywhere. A pitting car races like any other up to the last spot, so a pit call made before the
 * pit entry changes nothing that has already happened on the lap.
 */
import { integerPower } from '../../shared';
import type { BattleBalance, CrashBalance, OvertakingBalance } from '../balance';
import {
  contactChanceOf,
  contactOutcomeOf,
  type IncidentOutcome,
  type ContactRolls,
} from './contact';
import type { OvertakingSpot } from './overtakingSpots';
import type { DriverError } from './errors';
import { slowedFinishInSeconds } from './safetyCar';
import { damageLossInSecondsPerLap, withDamage } from './damage';
import type { CarDamage, CarState, Incident, OvertakingMove } from '../schema';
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
  readonly car: Pick<CarState, 'entry' | 'gridSlot' | 'fightBack' | 'damage'>;
  readonly pitting: boolean;
  /** The part of its clean-air lap that cold tyres cost, all of it before the first spot. */
  readonly outLapLossInSeconds: number;
  /** The stop's pit loss if it pits on the lap, else 0. */
  readonly pitLossInSeconds: number;
  /** The time it loses to blue flags on the lap, each where it does, from 0 to 1 round the lap. */
  readonly blueFlagLosses?:
    readonly { readonly at: number; readonly lostTimeInSeconds: number }[] | undefined;
}

/* The least of a stretch a car takes to catch the one ahead. */
const EARLIEST_CATCH_SHARE = 0.001;

/* A lap without contact costs no car any time. */
const NO_LOST_TIMES: ReadonlyMap<number, number> = new Map();

/** How moves can end in contact on a lap. */
export interface BattleCrashes<Run> {
  readonly balance: CrashBalance;
  /** A car's rolls for a move at a spot: one for contact itself, then what it does. */
  readonly rollsOf: (run: Run, spotIndex: number) => ContactRolls & { readonly contact: number };
  /**
   * The damage a contact does to a car that carries on, by the attacking car, the spot and which of
   * the two it is. Null when it does none. Without it, contact never damages a car.
   */
  readonly damageOf?:
    | ((attacker: Run, spotIndex: number, role: 'attacker' | 'defender') => CarDamage | null)
    | undefined;
  /**
   * Told of each car damaged on the lap as it reaches the pit entry, with all of its damage. It may
   * change whether the run pits, and what the stop costs.
   */
  readonly onDamageToPitEntry?: ((run: Run, damage: CarDamage) => void) | undefined;
}

/** The errors drivers make on their own on a lap. */
export interface BattleErrors<Run> {
  /** The spot a car errs at on the lap and the error it makes, or null when it makes none. */
  readonly errorOf: (
    run: Run,
  ) => { readonly spotIndex: number; readonly error: DriverError } | null;
}

/** The safety car being called part way through a lap. */
export interface SafetyCarCall<Run> {
  readonly calledAtInSeconds: number;
  /** What the yellow flag pace multiplies a lap by. */
  readonly yellowLapMultiplier: number;
  /** How far round the lap the pit entry is, from 0 to 1: after the last spot. */
  readonly pitEntryAt: number;
  /**
   * Told of each car as it reaches the pit entry, before the call or after it, with the time it
   * does. It may change whether the run pits, and what the stop costs.
   */
  readonly onPitEntry: (run: Run, reachedInSeconds: number) => void;
  /**
   * A crash of the lap as it was without the call, that happens after it all the same: one bad enough
   * to stop the race. Its cars get to the spot later than they would have, at the yellow flag pace.
   */
  readonly laterCrash?: Incident | undefined;
}

/** A lap once its battles are settled. */
export interface BattleLap<Run extends BattleRun> {
  /** The cars still running: those not pitting, in their order at the line, then those pitting. */
  readonly finishers: readonly Run[];
  /** Each car's race time at each spot, by grid slot. Undefined for a car not on the lap. */
  readonly spotTimesInSeconds: readonly (readonly number[] | undefined)[];
  /** Every pass and denied pass of the lap, in the order they happened. */
  readonly moves: readonly OvertakingMove[];
  /** The lap's contacts and errors, in the order they happened. */
  readonly incidents: readonly Incident[];
  /** The cars contact or an error retired on the lap. Their spot times end where they retired. */
  readonly crashed: readonly Run[];
  /**
   * The time contact and errors cost each car that carries on, by grid slot, with what damage from
   * the lap's contacts then cost it up to the line.
   */
  readonly lostTimesInSeconds: ReadonlyMap<number, number>;
  /** The fight-backs still on after the lap, by grid slot. */
  readonly fightBacks: readonly (FightBack | undefined)[];
}

/* A car over one stretch: one object a car for the whole lap, set again for each stretch. */
interface Stretch<Run> extends TrafficRun {
  readonly run: Run;
  startInSeconds: number;
  /** Its clean-air lap less the out-lap and pit losses, which the stretches share out. */
  drivingInSeconds: number;
  /** As `TrafficRun` has it. Damage on the lap adds to it. */
  lapWithoutNoiseInSeconds: number;
  /** Its race time at the end of each stretch up to a spot. */
  readonly spotTimesInSeconds: number[];
  /** The fight-back it is on, if any, and whether it started on this lap. */
  fightBack: FightBack | undefined;
  isFightBackNew: boolean;
  isCrashedOut: boolean;
  /* The time a contact has just cost it, until it takes its new place. */
  delayInSeconds: number;
  lostTimeInSeconds: number;
  damage: CarDamage | null;
  isNewlyDamaged: boolean;
}

/**
 * The fight-back a car starts once it has been passed: one against the car that passed it, when it
 * is the quicker of the two, in a race with fight-backs.
 */
export function fightBackStartedByPass({
  attackerDriverId,
  isDefenderQuicker,
  battles,
}: {
  readonly attackerDriverId: string;
  readonly isDefenderQuicker: boolean;
  readonly battles: Pick<BattleBalance, 'fightBack'>;
}): FightBack | undefined {
  if (!battles.fightBack || !isDefenderQuicker) return undefined;
  return { againstDriverId: attackerDriverId, lapsLeft: battles.fightBack.laps };
}

/**
 * Whether an incident ends the fight-back of the cars it harms. A wide moment does not: it costs so
 * little that the car is often still in the fight.
 */
export function endsFightBack(kind: Incident['kind']): boolean {
  return kind !== 'wide-moment';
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
 *
 * From the moment the safety car is called, if it is, every car slows and nothing more happens
 * between them, but for a crash bad enough to stop the race (`laterCrash`): whatever happened before
 * then stays as it is without the call.
 */
export function runBattleLap<Run extends BattleRun>({
  runs,
  spots,
  overtaking,
  battles,
  rollOf,
  crashes,
  errors,
  safetyCar,
}: {
  readonly runs: readonly Run[];
  readonly spots: readonly OvertakingSpot[];
  readonly overtaking: OvertakingBalance;
  readonly battles: BattleBalance;
  readonly rollOf: (run: Run, spotIndex: number) => number;
  /** Without it, no move ends in contact. */
  readonly crashes?: BattleCrashes<Run> | undefined;
  /** Without it, no driver errs. */
  readonly errors?: BattleErrors<Run> | undefined;
  /** Without it, the whole lap is raced. */
  readonly safetyCar?: SafetyCarCall<Run> | undefined;
}): BattleLap<Run> {
  const { followingGapInSeconds, gapThresholdInSeconds, halfPassChanceGapInSeconds } = overtaking;
  const { passAnywhereAdvantageInSeconds = Infinity } = battles;
  const totalStrength = spots.reduce((sum, spot) => sum + spot.strength, 0);
  const moves: OvertakingMove[] = [];
  /* The passes made anywhere on the stretch being run, by their place in `moves`. */
  let caught: { index: number; attacker: Stretch<Run>; defender: Stretch<Run> }[] = [];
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
    fightBack: run.car.fightBack,
    isFightBackNew: false,
    isCrashedOut: false,
    delayInSeconds: 0,
    lostTimeInSeconds: 0,
    damage: run.car.damage,
    isNewlyDamaged: false,
  }));
  const incidents: Incident[] = [];
  const crashed: Stretch<Run>[] = [];
  const isNeutralised = (timeInSeconds: number) =>
    safetyCar !== undefined && timeInSeconds > safetyCar.calledAtInSeconds;
  /*
   * Whether the call comes before a car would get past the one ahead: as it catches it, at the latest
   * where the other ends up.
   */
  const isMeetingNeutralised = (attacker: Stretch<Run>, defender: Stretch<Run>) =>
    safetyCar !== undefined &&
    isNeutralised(Math.min(attacker.cleanAirFinishInSeconds, defender.finishInSeconds));
  const isOutOfQueue = (stretch: Stretch<Run>) =>
    stretch.isCrashedOut || stretch.delayInSeconds > 0;

  /* What contact or an error does to a car: it takes its new place once traffic is settled. */
  const harm = (
    stretch: Stretch<Run>,
    kind: Incident['kind'],
    { retired, lostTimeInSeconds }: IncidentOutcome,
  ) => {
    stretch.isCrashedOut = retired;
    stretch.delayInSeconds = lostTimeInSeconds;
    stretch.lostTimeInSeconds += lostTimeInSeconds;
    if (endsFightBack(kind) && (retired || lostTimeInSeconds > 0)) stretch.fightBack = undefined;
    return { driverId: stretch.car.entry.driverId, retired, lostTimeInSeconds };
  };

  /* Slows a car down from here on, for the damage a contact has just done to it. */
  const addDamage = (stretch: Stretch<Run>, added: CarDamage, at: number) => {
    const damage = withDamage(stretch.damage, added);
    const extraLossInSecondsPerLap =
      damageLossInSecondsPerLap(damage) - damageLossInSecondsPerLap(stretch.damage);
    stretch.damage = damage;
    stretch.isNewlyDamaged = true;
    stretch.drivingInSeconds += extraLossInSecondsPerLap;
    stretch.lapWithoutNoiseInSeconds += extraLossInSecondsPerLap;
    stretch.lostTimeInSeconds += extraLossInSecondsPerLap * (1 - at);
  };

  /* The errors of the lap, by the spot they happen at. Worked out only for a lap that has any. */
  let errorsBySpot: { stretch: Stretch<Run>; error: DriverError }[][] | undefined;
  if (errors) {
    for (const stretch of order) {
      const erring = errors.errorOf(stretch.run);
      if (!erring) continue;
      errorsBySpot ??= spots.map(() => []);
      errorsBySpot[erring.spotIndex]?.push({ stretch, error: erring.error });
    }
  }

  /*
   * Whether a move ends in contact, and if so what it does to the two cars. It takes the place of
   * the pass or the denial.
   */
  const hasContact = (
    attacker: Stretch<Run>,
    defender: Stretch<Run>,
    spotIndex: number,
    at: number,
  ) => {
    if (!crashes) return false;
    const chance = contactChanceOf(
      defender.lapWithoutNoiseInSeconds - attacker.lapWithoutNoiseInSeconds,
      crashes.balance,
    );
    if (chance <= 0) return false;
    const rolls = crashes.rollsOf(attacker.run, spotIndex);
    if (rolls.contact >= chance) return false;
    const outcome = contactOutcomeOf(rolls, crashes.balance);
    const damageOf = (role: 'attacker' | 'defender') =>
      outcome[role].retired ? null : crashes.damageOf?.(attacker.run, spotIndex, role);
    const hit = [
      [attacker, outcome.attacker, damageOf('attacker')],
      [defender, outcome.defender, damageOf('defender')],
    ] as const;
    incidents.push({
      kind: 'contact',
      at,
      cars: hit.map(([stretch, hurt, damage]) => {
        const car = harm(stretch, 'contact', hurt);
        if (!damage) return car;
        addDamage(stretch, damage, at);
        return { ...car, damage };
      }),
    });
    return true;
  };

  /*
   * Has a crash happen again, out of the lap as it was without the safety car. Returns the cars it hit,
   * out of the queue, or none when one of them has had an incident at the spot already.
   */
  const repeatCrash = ({ kind, at, cars }: Incident, hitAlready: readonly Stretch<Run>[]) => {
    const hit = cars.flatMap((car) => {
      const stretch = order.find(({ run }) => run.car.entry.driverId === car.driverId);
      return stretch && !hitAlready.includes(stretch) ? [{ stretch, car }] : [];
    });
    if (hit.length < cars.length) return [];
    for (const { stretch, car } of hit) {
      harm(stretch, kind, car);
      if (car.damage) addDamage(stretch, car.damage, at);
    }
    incidents.push({ kind, at, cars });
    order = order.filter((stretch) => !isOutOfQueue(stretch));
    return hit.map(({ stretch }) => stretch);
  };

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
      if (run.blueFlagLosses) {
        stretch.cleanAirFinishInSeconds += blueFlagLossInSeconds(
          stretch,
          run.blueFlagLosses,
          from,
          to,
        );
      }
      if (safetyCar) {
        stretch.cleanAirFinishInSeconds = slowedFinishInSeconds(
          { startInSeconds, finishInSeconds: stretch.cleanAirFinishInSeconds },
          safetyCar.calledAtInSeconds,
          safetyCar.yellowLapMultiplier,
        );
      }
      stretch.finishInSeconds = stretch.cleanAirFinishInSeconds;
      aheadStartInSeconds = startInSeconds;
    }
  };

  /* What blue flags cost a car on a stretch: nothing once the safety car is called. */
  const blueFlagLossInSeconds = (
    { startInSeconds, drivingInSeconds }: Stretch<Run>,
    losses: NonNullable<BattleRun['blueFlagLosses']>,
    from: number,
    to: number,
  ) => {
    let lostInSeconds = 0;
    for (const { at, lostTimeInSeconds } of losses) {
      if (at <= from || at > to) continue;
      if (isNeutralised(startInSeconds + drivingInSeconds * (at - from))) continue;
      lostInSeconds += lostTimeInSeconds;
    }
    return lostInSeconds;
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
    const advantageInSeconds =
      defender.lapWithoutNoiseInSeconds - attacker.lapWithoutNoiseInSeconds;
    /* Few cars are that much quicker, so nearly every pair ends here. */
    if (advantageInSeconds < passAnywhereAdvantageInSeconds) return false;
    const catches =
      attacker.cleanAirFinishInSeconds <
      defender.finishInSeconds + (attacker.run.followingGapInSeconds ?? followingGapInSeconds);
    if (!catches) return false;
    caught.push({ index: moves.length, attacker, defender });
    moves.push({
      at,
      attackerDriverId: attacker.car.entry.driverId,
      defenderDriverId: defender.car.entry.driverId,
      passed: true,
    });
    recordPass(attacker, defender);
    return true;
  };

  /*
   * Moves the passes made anywhere on a stretch from its end to where the cars met, each at an even
   * speed over the stretch. `queue` is the order the stretch started in. A car with another still
   * between it and the one it passed, such as one that errs at the spot, passes at the end.
   */
  const placeCaught = (queue: readonly Stretch<Run>[], from: number, to: number) => {
    if (caught.length === 0) return;
    const current = [...queue];
    const startOf = ({ run, startInSeconds }: Stretch<Run>) =>
      startInSeconds + (from === 0 ? run.outLapLossInSeconds : 0);
    for (const { index, attacker, defender } of caught) {
      const move = moves[index];
      const place = current.indexOf(defender);
      if (!move || current[place + 1] !== attacker) continue;
      current.splice(place, 2, attacker, defender);
      const gapAtStart = startOf(attacker) - startOf(defender);
      const gapAtEnd = defender.finishInSeconds - attacker.finishInSeconds;
      /* A car on cold tyres may lose its place at once. */
      const along = Math.max(gapAtStart / (gapAtStart + gapAtEnd), EARLIEST_CATCH_SHARE);
      moves[index] = {
        ...move,
        at: from + (to - from) * along,
        timeInSeconds: startOf(attacker) + (attacker.finishInSeconds - startOf(attacker)) * along,
      };
    }
    caught = [];
  };

  /* Puts a delayed car back where its time now places it, holding nobody up on the way. */
  const rejoin = (queue: Stretch<Run>[], stretch: Stretch<Run>) => {
    stretch.finishInSeconds += stretch.delayInSeconds;
    stretch.delayInSeconds = 0;
    const behind = queue.findIndex((other) => other.finishInSeconds > stretch.finishInSeconds);
    const place = behind < 0 ? queue.length : behind;
    const ahead = queue[place - 1];
    if (ahead) {
      const gapInSeconds = stretch.run.followingGapInSeconds ?? followingGapInSeconds;
      stretch.finishInSeconds = Math.max(
        stretch.finishInSeconds,
        ahead.finishInSeconds + gapInSeconds,
      );
    }
    queue.splice(place, 0, stretch);
  };

  let from = 0;
  for (const [spotIndex, spot] of spots.entries()) {
    startStretch(from, spot.at);
    const hitOnThisStretch: Stretch<Run>[] = [];
    /* A car that errs is out of the queue before traffic is settled, so it holds nobody up. */
    for (const { stretch, error } of errorsBySpot?.[spotIndex] ?? []) {
      /* Contact at an earlier spot may have retired it already. */
      if (!order.includes(stretch) || isNeutralised(stretch.finishInSeconds)) continue;
      incidents.push({ kind: error.kind, at: spot.at, cars: [harm(stretch, error.kind, error)] });
      order.splice(order.indexOf(stretch), 1);
      hitOnThisStretch.push(stretch);
    }
    const getsPast = (attacker: Stretch<Run>, defender: Stretch<Run>) => {
      if (isMeetingNeutralised(attacker, defender)) return false;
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
      if (hasContact(attacker, defender, spotIndex, spot.at)) {
        hitOnThisStretch.push(attacker, defender);
        return 'contact';
      }

      const passed = isUnder(roll);
      /* A pass is only made once the car gets to the spot, which may be after the call. */
      if (passed && isNeutralised(attacker.cleanAirFinishInSeconds)) return false;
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
    };
    const queue = order;
    order = settleTraffic(queue, followingGapInSeconds, getsPast, isOutOfQueue);
    placeCaught(queue, from, spot.at);
    if (safetyCar?.laterCrash?.at === spot.at) {
      hitOnThisStretch.push(...repeatCrash(safetyCar.laterCrash, hitOnThisStretch));
    }
    for (const stretch of hitOnThisStretch) {
      if (stretch.isCrashedOut) {
        crashed.push(stretch);
        stretch.spotTimesInSeconds.push(stretch.finishInSeconds);
      } else if (stretch.delayInSeconds > 0) {
        rejoin(order, stretch);
      }
    }
    for (const stretch of order) stretch.spotTimesInSeconds.push(stretch.finishInSeconds);
    from = spot.at;
  }

  /* Contact is rare: nearly every lap has none, and so no car to look for. */
  if (crashes?.onDamageToPitEntry && incidents.length > 0) {
    for (const { run, damage, isNewlyDamaged } of order) {
      if (isNewlyDamaged && damage) crashes.onDamageToPitEntry(run, damage);
    }
  }
  if (safetyCar) {
    const { calledAtInSeconds, yellowLapMultiplier, pitEntryAt, onPitEntry } = safetyCar;
    for (const { run, drivingInSeconds, finishInSeconds: startInSeconds } of order) {
      const finishInSeconds = startInSeconds + drivingInSeconds * (pitEntryAt - from);
      onPitEntry(
        run,
        slowedFinishInSeconds(
          { startInSeconds, finishInSeconds },
          calledAtInSeconds,
          yellowLapMultiplier,
        ),
      );
    }
  }
  /*
   * The last stretch, to the line: pitting cars leave the track, and the others can only be held up,
   * unless they are quick enough to pass anywhere.
   */
  startStretch(from, 1);
  const stayingOut: Stretch<Run>[] = [];
  const pitting: Stretch<Run>[] = [];
  for (const stretch of order) (stretch.run.pitting ? pitting : stayingOut).push(stretch);
  const onTrack = settleTraffic(
    stayingOut,
    followingGapInSeconds,
    (attacker, defender) =>
      !isMeetingNeutralised(attacker, defender) && breezesPast(attacker, defender, 1),
  );
  placeCaught(stayingOut, from, 1);
  const finishers: Run[] = [];
  for (const { run, finishInSeconds } of onTrack) {
    run.finishInSeconds = finishInSeconds;
    finishers.push(run);
  }
  for (const { run, finishInSeconds } of pitting) {
    run.finishInSeconds = finishInSeconds + run.pitLossInSeconds;
    finishers.push(run);
  }
  /* Lists by grid slot, as a map for every lap is slower. */
  let slots = 0;
  for (const { car } of runs) slots = Math.max(slots, car.gridSlot + 1);
  const spotTimesInSeconds = new Array<readonly number[] | undefined>(slots).fill(undefined);
  for (const stretch of order) {
    spotTimesInSeconds[stretch.car.gridSlot] = stretch.spotTimesInSeconds;
  }
  for (const stretch of crashed) {
    spotTimesInSeconds[stretch.car.gridSlot] = stretch.spotTimesInSeconds;
  }
  /*
   * A fight-back that started on an earlier lap has used up one of its laps. A stop ends it, but only
   * from the pit entry: ending it any sooner would change what has already happened on the lap.
   */
  const fightBacks: (FightBack | undefined)[] = [];
  for (const { run, car, fightBack, isFightBackNew } of order) {
    if (!fightBack || run.pitting) continue;
    const lapsLeft = isFightBackNew ? fightBack.lapsLeft : fightBack.lapsLeft - 1;
    if (lapsLeft > 0) fightBacks[car.gridSlot] = { ...fightBack, lapsLeft };
  }
  return {
    fightBacks,
    finishers,
    spotTimesInSeconds,
    moves,
    incidents,
    crashed: crashed.map(({ run }) => run),
    lostTimesInSeconds:
      incidents.length === 0
        ? NO_LOST_TIMES
        : new Map(order.map(({ car, lostTimeInSeconds }) => [car.gridSlot, lostTimeInSeconds])),
  };
}
