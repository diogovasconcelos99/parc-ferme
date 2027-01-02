/**
 * What damage from contact does over a race: how many cars carry on from contact, what it leaves them
 * with, and the stops that follow from it.
 */
import { pitStopsOf, type CarDamage, type RaceState } from '../engine/racing';

export interface DamageOutcomes {
  /** Cars contact did not retire. One hit twice counts twice, here and for the damage. */
  readonly carsCarryingOn: number;
  /** Those of them it damaged, each with one kind of damage. */
  readonly carsDamaged: number;
  readonly permanent: number;
  readonly frontWing: number;
  readonly blownTyre: number;
  /**
   * Stops on the very lap a car was damaged on that it had not planned as the lap started. With a
   * safety car out as well, damage may not be the only reason for them.
   */
  readonly unplannedStops: number;
  /** Pit stops that changed a damaged front wing. */
  readonly newFrontWings: number;
}

/** The damage of a race and the stops it led to. `laps[i]` is the race after i laps. */
export function damageOutcomesOf(laps: readonly RaceState[]): DamageOutcomes {
  const carryingOn = laps.flatMap(({ lastLapIncidents = [] }) =>
    lastLapIncidents
      .filter(({ kind }) => kind === 'contact')
      .flatMap(({ cars }) => cars.filter(({ retired }) => !retired)),
  );
  const damages = carryingOn.flatMap(({ damage }) => (damage ? [damage] : []));
  const countOf = (kind: keyof CarDamage) => damages.filter((damage) => damage[kind] > 0).length;

  let unplannedStops = 0;
  let newFrontWings = 0;
  laps.slice(1).forEach((after, index) => {
    const carsBefore = new Map(laps[index]?.cars.map((car) => [car.entry.driverId, car]));
    for (const car of after.cars) {
      const { driverId } = car.entry;
      const before = carsBefore.get(driverId);
      const madeStop =
        before && pitStopsOf(car.stopsMade).length > pitStopsOf(before.stopsMade).length;
      if (!madeStop) continue;
      const damageOnLap = damageOnLastLapOf(after, driverId);
      const isPlanned = before.plannedStops.some(({ lap }) => lap === after.lapsCompleted);
      if (damageOnLap.length > 0 && !isPlanned) unplannedStops += 1;
      const hadDamagedWing = [before.damage, ...damageOnLap].some(
        (damage) => damage !== null && damage.frontWingInSecondsPerLap > 0,
      );
      const hasDamagedWing = car.damage !== null && car.damage.frontWingInSecondsPerLap > 0;
      if (hadDamagedWing && !hasDamagedWing) newFrontWings += 1;
    }
  });

  return {
    carsCarryingOn: carryingOn.length,
    carsDamaged: damages.length,
    permanent: countOf('permanentInSecondsPerLap'),
    frontWing: countOf('frontWingInSecondsPerLap'),
    blownTyre: countOf('blownTyreInSecondsPerLap'),
    unplannedStops,
    newFrontWings,
  };
}

/** The damage contact did to a car on the last lap run, one entry for each hit that did any. */
export function damageOnLastLapOf(
  { lastLapIncidents = [] }: Pick<RaceState, 'lastLapIncidents'>,
  driverId: string,
): readonly CarDamage[] {
  return lastLapIncidents.flatMap(({ cars }) =>
    cars.flatMap((car) => (car.driverId === driverId && car.damage ? [car.damage] : [])),
  );
}
