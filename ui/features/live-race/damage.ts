/**
 * Damage as the live race tells of it: when each car was damaged, what a car has at a moment on the
 * race clock, and the words and figure for it.
 */
import {
  damageLossInSecondsPerLap,
  lapIncidentsOf,
  withDamage,
  type CarDamage,
  type RaceState,
} from '../../../engine';
import type { CarTimeline, RaceTimeline, TimelineDamage } from './raceTimeline';

const KINDS = [
  'frontWingInSecondsPerLap',
  'blownTyreInSecondsPerLap',
  'permanentInSecondsPerLap',
] as const;

/* As a toast says it beside a driver, where there is no label to say what it is about. */
const TOAST_NAMES: Readonly<Record<keyof CarDamage, string>> = {
  frontWingInSecondsPerLap: 'front wing',
  blownTyreInSecondsPerLap: 'blown tyre',
  permanentInSecondsPerLap: 'permanent damage',
};
/* Under the pit wall's own label. */
const PIT_WALL_NAMES: Readonly<Record<keyof CarDamage, string>> = {
  ...TOAST_NAMES,
  permanentInSecondsPerLap: 'permanent',
};

const namesIn = (names: Readonly<Record<keyof CarDamage, string>>, damage: CarDamage) =>
  KINDS.filter((kind) => damage[kind] > 0)
    .map((kind) => names[kind])
    .join(', ');

/** What a contact damaged on a car, such as "front wing". */
export function damageNameOf(damage: CarDamage): string {
  return namesIn(TOAST_NAMES, damage);
}

/** Every time a car was damaged in a race, lap by lap in the order it happened. */
export function damagesOf(raceStates: readonly RaceState[]): readonly TimelineDamage[] {
  return raceStates.flatMap((state) =>
    lapIncidentsOf(state).flatMap(({ timeInSeconds, harmedCars }) =>
      harmedCars.flatMap(({ driverId, damage }) =>
        damage ? [{ driverId, damage, timeInSeconds, lap: state.lapsCompleted }] : [],
      ),
    ),
  );
}

/**
 * The damage a car has at `raceTimeInSeconds`: what it last crossed the line with, and any from the
 * lap it is on now, up to then. A stop puts it right as the car next crosses the line.
 */
export function damageAt(
  { damages }: Pick<RaceTimeline, 'damages'>,
  { car, lapsCompleted }: { readonly car: CarTimeline; readonly lapsCompleted: number },
  raceTimeInSeconds: number,
): CarDamage | null {
  return damages
    .filter(
      ({ driverId, lap, timeInSeconds }) =>
        driverId === car.entry.driverId &&
        lap === lapsCompleted + 1 &&
        timeInSeconds <= raceTimeInSeconds,
    )
    .reduce<CarDamage | null>(
      (total, { damage }) => withDamage(total, damage),
      car.lapStates[lapsCompleted]?.damage ?? null,
    );
}

/** The pit wall's figure for damage: what it is expected to cost the player's car on every lap. */
export interface DamageFigure {
  /** "0.6 s", or "None". */
  readonly lossPerLap: string;
  /** "front wing, permanent". Null without any damage. */
  readonly kinds: string | null;
  /** A blown tyre costs far too much to stay out with; the others may be worth living with. */
  readonly severity: 'none' | 'damaged' | 'critical';
}

export function damageFigureOf(damage: CarDamage | null): DamageFigure {
  if (!damage) return { lossPerLap: 'None', kinds: null, severity: 'none' };
  return {
    lossPerLap: `${damageLossInSecondsPerLap(damage).toFixed(1)} s`,
    kinds: namesIn(PIT_WALL_NAMES, damage),
    severity: damage.blownTyreInSecondsPerLap > 0 ? 'critical' : 'damaged',
  };
}
