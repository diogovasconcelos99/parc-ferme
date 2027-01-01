/** The rolls for the contacts and driver errors of a lap, and what damage means for a car's lap. */
import { floatAtDraw } from '../../shared';
import type { RaceBalance } from '../balance';
import type { BattleCrashes, BattleErrors } from '../on-track/battles';
import { damageFromContact } from '../on-track/damage';
import { errorOutcomeOf, highestErrorChanceOf } from '../on-track/errors';
import { MOST_SPOTS_PER_CIRCUIT } from '../on-track/overtakingSpots';
import {
  CONTACT_DRAWS_PER_SPOT,
  ERROR_DRAWS_PER_CAR_LAP,
  firstDamageDrawOf,
  firstErrorDraw,
  firstGapDraw,
} from '../raceDraws';
import type { RaceState } from '../schema';
import {
  circuitLapValues,
  currentCompound,
  isPastCliff,
  isWrongTyreForWet,
} from '../strategy/tyres';
import { wetnessOnLap } from '../weather/weather';
import type { LapOptions, LapRun, WorkingRace } from './lapRun';
import { changeLap } from './pitLoss';
import { damagePlansOf, stopsOfPlayerStayingOut } from './teamStops';

/**
 * The contact rolls of a lap's moves, picked by the attacking car's grid slot, lap and spot, and what
 * the damage contact does means for a car's lap.
 */
export function crashesOnLap(
  race: WorkingRace,
  lap: number,
  balance: RaceBalance,
  { calledDriverId }: LapOptions,
): BattleCrashes<LapRun> {
  const { seed, circuit, cars } = race;
  const { crashes, damage: damageBalance, tyres } = balance;
  const carCount = cars.length;
  const drawsPerCar = MOST_SPOTS_PER_CIRCUIT * CONTACT_DRAWS_PER_SPOT;
  const firstDrawOfLap =
    firstGapDraw(carCount, circuit.laps) +
    carCount * circuit.laps +
    (lap - 1) * carCount * drawsPerCar;
  return {
    balance: crashes,
    rollsOf: ({ car }, spotIndex) => {
      const first =
        firstDrawOfLap + car.gridSlot * drawsPerCar + spotIndex * CONTACT_DRAWS_PER_SPOT;
      return {
        contact: floatAtDraw(seed, first),
        outcome: floatAtDraw(seed, first + 1),
        retiringCar: floatAtDraw(seed, first + 2),
        attackerLostTime: floatAtDraw(seed, first + 3),
        defenderLostTime: floatAtDraw(seed, first + 4),
      };
    },
    damageOf: ({ car }, spotIndex, role) => {
      const first = firstDamageDrawOf(race, lap, car, spotIndex) + (role === 'attacker' ? 0 : 2);
      return damageFromContact(
        { kind: floatAtDraw(seed, first), size: floatAtDraw(seed, first + 1) },
        circuitLapValues(circuit, tyres).referenceLapInSeconds,
        damageBalance,
      );
    },
    onDamageToPitEntry: (run, damage) => {
      const plans = damagePlansOf(race, lap, run.car, damage, balance);
      let { plannedStops } = run;
      if (plans) {
        const { boxing, stayingOut, isBoxingQuicker } = plans;
        const answer = { stayingOut, wouldBox: isBoxingQuicker };
        if (run.car.entry.driverId === calledDriverId) {
          plannedStops = stopsOfPlayerStayingOut(race, lap, { ...run, damage }, answer, balance);
        } else {
          plannedStops = isBoxingQuicker ? boxing : (stayingOut ?? plannedStops);
        }
      }
      changeLap(run, { plannedStops, damage }, race, lap, balance);
    },
  };
}

/**
 * The errors of a lap, rolled by the erring car's grid slot and the lap. Undefined when the balance
 * has none, so such a race draws nothing for them.
 */
export function errorsOnLap(
  { seed, circuit, cars, weather }: Pick<RaceState, 'seed' | 'circuit' | 'cars' | 'weather'>,
  lap: number,
  spotCount: number,
  { errors, tyres }: Pick<RaceBalance, 'errors' | 'tyres'>,
): BattleErrors<LapRun> | undefined {
  const { wideMomentChancePerRace, spinChancePerRace, retirementChancePerRace } = errors;
  if (wideMomentChancePerRace === 0 && spinChancePerRace === 0 && retirementChancePerRace === 0) {
    return undefined;
  }
  const carCount = cars.length;
  const firstDrawOfLap =
    firstErrorDraw(carCount, circuit.laps) + (lap - 1) * carCount * ERROR_DRAWS_PER_CAR_LAP;
  const { circuitWearMultiplier } = circuitLapValues(circuit, tyres);
  const wetness = wetnessOnLap(weather, lap);
  const isWet = wetness >= tyres.wetTrack.wetFrom;
  return {
    errorOf: ({ car }) => {
      const first = firstDrawOfLap + car.gridSlot * ERROR_DRAWS_PER_CAR_LAP;
      const outcomeRoll = floatAtDraw(seed, first);
      const chances = {
        wideMoment: car.wideMomentChancePerLap,
        spin: car.spinChancePerLap,
        retirement: car.retiringErrorChancePerLap,
      };
      /* Nearly every lap ends here, which keeps races fast. */
      if (outcomeRoll >= highestErrorChanceOf(chances, isWet, errors)) return null;
      const compound = currentCompound(car);
      const error = errorOutcomeOf(
        { outcome: outcomeRoll, lostTime: floatAtDraw(seed, first + 2) },
        chances,
        {
          isPastCliff:
            compound !== null &&
            isPastCliff({ compound, tyreAge: car.tyreAge }, circuitWearMultiplier, tyres),
          isWet,
          isOnWrongTyre: compound !== null && isWrongTyreForWet(compound, wetness, tyres),
        },
        errors,
      );
      if (!error) return null;
      return { spotIndex: Math.floor(floatAtDraw(seed, first + 1) * spotCount), error };
    },
  };
}
