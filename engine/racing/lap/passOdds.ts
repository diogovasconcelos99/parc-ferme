/** How a car stands against the car ahead on a lap: its pace in clean air, and its odds of passing. */
import { floatAtDraw, integerPower, wholeRoot } from '../../shared';
import type { OvertakingBalance, RaceBalance, TyreBalance } from '../balance';
import { damageLossInSecondsPerLap } from '../on-track/damage';
import { overtakingSpotsOf } from '../on-track/overtakingSpots';
import {
  gapShareOf,
  passChanceOf,
  spotAdvantageInSeconds,
  type TrafficRun,
} from '../on-track/traffic';
import { firstGapDraw } from '../raceDraws';
import { noisyFollowingGapInSeconds } from '../raceNoise';
import type { CarState, Circuit, RaceState } from '../schema';
import {
  type CircuitLapValues,
  circuitLapValues,
  currentCompound,
  lapTime,
} from '../strategy/tyres';

/**
 * How far behind the car ahead a car ends a lap of a race if it is held up on it, in seconds: the
 * following gap with that car's noise for that lap.
 */
export function followingGapOf(
  { seed, circuit, cars }: Pick<RaceState, 'seed' | 'circuit' | 'cars'>,
  lap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
  { followingGapInSeconds }: Pick<OvertakingBalance, 'followingGapInSeconds'>,
): number {
  const carCount = cars.length;
  const draw = firstGapDraw(carCount, circuit.laps) + (lap - 1) * carCount + gridSlot;
  const roll = floatAtDraw(seed, draw);
  return noisyFollowingGapInSeconds(followingGapInSeconds, roll);
}

/** What a lap is like for every car. */
export interface LapConditions {
  /** How wet the track is, from 0 (dry) to 1 (see `wetnessOnLap`). */
  readonly wetness: number;
  /** Whether it is the first after a race suspension (see `isRestartLap`). */
  readonly isRestartLap: boolean;
}

/**
 * A car's next lap in clean air, without the lap's noise or a stop, in seconds: its pace on the day,
 * its tyres on a track this wet and its damage, with the out-lap loss on the lap after a stop, unless
 * that is a restart. Throws for a car with no tyres.
 */
export function nextLapWithoutNoiseInSeconds(
  car: Pick<
    CarState,
    'entry' | 'racePace' | 'startingCompound' | 'tyreAge' | 'stopsMade' | 'damage'
  >,
  lapValues: CircuitLapValues,
  { wetness, isRestartLap }: LapConditions,
  tyres: TyreBalance,
): number {
  const compound = currentCompound(car);
  if (compound === null) throw new RangeError(`${car.entry.driverId} has no starting tyre`);
  const { racePace: pace, tyreAge, stopsMade } = car;
  const { referenceLapInSeconds, circuitWearMultiplier } = lapValues;
  const isOutLap = tyreAge === 0 && stopsMade.length > 0 && !isRestartLap;
  return (
    /* Named one by one: every car does this on every lap, and spreading the values is slower. */
    lapTime(
      { pace, compound, tyreAge, wetness, referenceLapInSeconds, circuitWearMultiplier, noise: 0 },
      tyres,
    ) +
    (isOutLap ? (tyres.outLapLossInSeconds ?? 0) : 0) +
    damageLossInSecondsPerLap(car.damage)
  );
}

/** A car's roll for passing the car ahead this lap, uniform in [0, 1). */
export type PassRoll = (car: Pick<CarState, 'gridSlot'>) => number;

/** Whether a car gets past the car ahead on the lap: whether its roll is under its pass chance. */
export function overtakes(
  run: TrafficRun,
  ahead: TrafficRun,
  overtaking: OvertakingBalance,
  passRollOf: PassRoll,
): boolean {
  const passChance = passChanceOf(
    run.startInSeconds - ahead.startInSeconds,
    ahead.lapWithoutNoiseInSeconds - run.lapWithoutNoiseInSeconds,
    overtaking,
  );
  return passChance !== null && passChance > 0 && passRollOf(run.car) < passChance;
}

/** How a car stands to pass the car ahead of it on their next lap. */
export interface PassOdds {
  /**
   * How much quicker than the car ahead it is on the lap in clean air, without the lap noise, in
   * seconds: negative when it is slower.
   */
  readonly advantageInSeconds: number;
  /**
   * Its chance of passing, from 0 to 1, with the tow and any fight-back in a race with battles.
   * Null when it is too far behind to try.
   */
  readonly passChance: number | null;
}

/**
 * A car's odds of passing the car ahead of it on their next lap if neither stops on it, worked out
 * as the race works them out, unless a car stopping, breaking down or changing places ahead of
 * them leaves it another car to pass. With battles they are the chance of passing at one of the
 * circuit's spots or another, from the gap the lap starts with.
 */
export function passOddsOnNextLap(
  car: CarState,
  ahead: CarState,
  {
    circuit,
    ...conditions
  }: LapConditions & {
    readonly circuit: Pick<Circuit, 'id' | 'tyreStress' | 'referenceLapInSeconds'>;
  },
  { overtaking, tyres }: Pick<RaceBalance, 'overtaking' | 'tyres'>,
): PassOdds {
  const lapValues = circuitLapValues(circuit, tyres);
  const advantageInSeconds =
    nextLapWithoutNoiseInSeconds(ahead, lapValues, conditions, tyres) -
    nextLapWithoutNoiseInSeconds(car, lapValues, conditions, tyres);
  const gapInSeconds = car.raceTimeInSeconds - ahead.raceTimeInSeconds;
  const { battles } = overtaking;
  const spots = battles ? overtakingSpotsOf(circuit.id) : [];
  if (!battles || spots.length === 0) {
    return {
      advantageInSeconds,
      passChance: passChanceOf(gapInSeconds, advantageInSeconds, overtaking),
    };
  }
  if (gapShareOf(gapInSeconds, overtaking) === null) {
    return { advantageInSeconds, passChance: null };
  }
  const { passAnywhereAdvantageInSeconds = Infinity } = battles;
  /* Passing anywhere takes catching the car ahead on the lap. */
  const catches = gapInSeconds < advantageInSeconds + overtaking.followingGapInSeconds;
  if (advantageInSeconds >= passAnywhereAdvantageInSeconds && catches) {
    return { advantageInSeconds, passChance: 1 };
  }
  const isFightingBack = car.fightBack?.againstDriverId === ahead.entry.driverId;
  const totalStrength = spots.reduce((sum, spot) => sum + spot.strength, 0);
  /* The chances of missing at each spot, all to the power of the total strength. */
  let missPower = 1;
  for (const spot of spots) {
    const chanceOverALap = passChanceOf(
      gapInSeconds,
      spotAdvantageInSeconds({
        paceAdvantageInSeconds: advantageInSeconds,
        spot,
        battles,
        isFightingBack,
      }),
      overtaking,
    );
    missPower *= integerPower(1 - (chanceOverALap ?? 0), spot.strength);
  }
  return { advantageInSeconds, passChance: 1 - wholeRoot(missPower, totalStrength) };
}
