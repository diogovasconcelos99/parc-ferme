/**
 * How passes go back and forth in races with battles: how often a quicker car passed by a slower
 * one takes the place back, and how often the same two cars swap places in a way nobody wants.
 * A pass whose two cars had no fair chance to fight it out, because contact harmed one of them,
 * is left out of the retakes.
 */
import { isRestartLap, passOddsOnNextLap, wetnessOnLap, type RaceState } from '../engine/racing';

/** A retake counts when it comes this many laps after the pass, at most. */
export const RETAKE_LAPS = 3;
/* Passes between the same two cars this close together are one fight. */
const FIGHT_LAPS = 5;
/** The pace advantages of the passed car, in seconds, that its retakes are reported by. */
export const RETAKE_PACE_BANDS = [
  { label: 'under 0.1 s', maximumInSeconds: 0.1 },
  { label: '0.1-0.25 s', maximumInSeconds: 0.25 },
  { label: '0.25-0.5 s', maximumInSeconds: 0.5 },
  { label: 'over 0.5 s', maximumInSeconds: Infinity },
] as const;

/** One pass of a race, from lap 2 on. */
export interface RacePass {
  readonly lap: number;
  readonly attackerDriverId: string;
  readonly defenderDriverId: string;
  /**
   * How much quicker a lap the passed car was than the one that passed it, on pace and tyres, in
   * seconds: negative when it was slower.
   */
  readonly defenderAdvantageInSeconds: number;
}

/** A contact of a race, as the retakes need it. */
export interface RaceContact {
  readonly lap: number;
  /** The cars it retired, cost time or damaged: a car that came out of it unharmed is not one. */
  readonly harmedDriverIds: readonly string[];
}

export interface Retakes {
  /**
   * Passes of a quicker car by a slower one, and how many of those places it took back in time.
   * One it did not take back is left out when contact harmed either car in that time.
   */
  readonly chances: number;
  readonly retaken: number;
  readonly byPaceBand: readonly { readonly chances: number; readonly retaken: number }[];
  /**
   * Passes that carry on a fight in an unwanted way: a slower car taking a place back, or any
   * third pass or later between the two.
   */
  readonly unwantedSwaps: number;
}

/** Every pass of a race from lap 2 on. `laps[i]` is the race after i laps. */
export function passesOf(
  laps: readonly RaceState[],
  balance: Parameters<typeof passOddsOnNextLap>[3],
): RacePass[] {
  return laps.slice(2).flatMap((after, index) => {
    const before = laps[index + 1];
    if (!before) return [];
    const track = {
      circuit: after.circuit,
      wetness: wetnessOnLap(after.weather, after.lapsCompleted),
      isRestartLap: isRestartLap(after, after.lapsCompleted),
    };
    const cars = new Map(before.cars.map((car) => [car.entry.driverId, car]));
    return (after.lastLapMoves ?? []).flatMap(({ passed, attackerDriverId, defenderDriverId }) => {
      const attacker = cars.get(attackerDriverId);
      const defender = cars.get(defenderDriverId);
      if (!passed || !attacker || !defender) return [];
      const { advantageInSeconds } = passOddsOnNextLap(attacker, defender, track, balance);
      return [
        {
          lap: after.lapsCompleted,
          attackerDriverId,
          defenderDriverId,
          defenderAdvantageInSeconds: -advantageInSeconds,
        },
      ];
    });
  });
}

/** Every contact of a race. `laps[i]` is the race after i laps. */
export function contactsOf(laps: readonly RaceState[]): RaceContact[] {
  return laps.flatMap(({ lapsCompleted, lastLapIncidents = [] }) =>
    lastLapIncidents.map(({ cars }) => ({
      lap: lapsCompleted,
      harmedDriverIds: cars
        .filter((car) => car.retired || car.lostTimeInSeconds > 0 || car.damage !== undefined)
        .map((car) => car.driverId),
    })),
  );
}

/** What became of the passes of one race, given in the order they happened, and its contacts. */
export function retakesOf(passes: readonly RacePass[], contacts: readonly RaceContact[]): Retakes {
  const byPaceBand = RETAKE_PACE_BANDS.map(() => ({ chances: 0, retaken: 0 }));
  let unwantedSwaps = 0;
  passes.forEach((pass, index) => {
    const reverses = (other: RacePass) =>
      other.attackerDriverId === pass.defenderDriverId &&
      other.defenderDriverId === pass.attackerDriverId;
    const isSamePair = (other: RacePass) =>
      reverses(other) ||
      (other.attackerDriverId === pass.attackerDriverId &&
        other.defenderDriverId === pass.defenderDriverId);
    const earlier = passes
      .slice(0, index)
      .filter((other) => other.lap >= pass.lap - FIGHT_LAPS && isSamePair(other));
    const [first] = earlier;
    /* The second pass of a fight is unwanted only when the car taking the place back is slower. */
    const isSlowerTakingBack =
      first !== undefined && reverses(first) && pass.defenderAdvantageInSeconds > 0;
    if (earlier.length > 1 || isSlowerTakingBack) unwantedSwaps += 1;

    if (pass.defenderAdvantageInSeconds <= 0) return;
    const band =
      byPaceBand[
        RETAKE_PACE_BANDS.findIndex(
          ({ maximumInSeconds }) => pass.defenderAdvantageInSeconds <= maximumInSeconds,
        )
      ];
    if (!band) return;
    const lastRetakeLap = pass.lap + RETAKE_LAPS;
    const isRetaken = passes
      .slice(index + 1)
      .some((other) => other.lap <= lastRetakeLap && reverses(other));
    const isCutShort = contacts.some(
      ({ lap, harmedDriverIds }) =>
        lap >= pass.lap &&
        lap <= lastRetakeLap &&
        harmedDriverIds.some(
          (driverId) => driverId === pass.attackerDriverId || driverId === pass.defenderDriverId,
        ),
    );
    if (!isRetaken && isCutShort) return;
    band.chances += 1;
    if (isRetaken) band.retaken += 1;
  });
  return {
    chances: byPaceBand.reduce((total, band) => total + band.chances, 0),
    retaken: byPaceBand.reduce((total, band) => total + band.retaken, 0),
    byPaceBand,
    unwantedSwaps,
  };
}
