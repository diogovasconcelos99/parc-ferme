/**
 * Damage as the live race tells of it: when each car was damaged, what a car has at a moment on the
 * race clock, and the words and figure for it.
 */
import {
  damageLossInSecondsPerLap,
  lapIncidentsOf,
  wingChangeInSeconds,
  withDamage,
  type CarDamage,
  type Career,
  type RaceState,
} from '../../../../engine';
import {
  carStateAt,
  type CarTimeline,
  type RaceTimeline,
  type TimelineDamage,
} from './raceTimeline';

type DamageBalance = Career['world']['balance']['damage'];

const KINDS = [
  'frontWingInSecondsPerLap',
  'blownTyreInSecondsPerLap',
  'permanentInSecondsPerLap',
] as const;

/* As a toast says it beside a driver, where there is no label to say what it is about. */
const TOAST_NAMES: Readonly<Record<keyof CarDamage, string>> = {
  frontWingInSecondsPerLap: 'front wing',
  blownTyreInSecondsPerLap: 'blown tyre',
  permanentInSecondsPerLap: 'floor damage',
};
/* Under the pit wall's own label. */
const PIT_WALL_NAMES: Readonly<Record<keyof CarDamage, string>> = {
  ...TOAST_NAMES,
  permanentInSecondsPerLap: 'floor',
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
export function damagesOf(
  raceStates: readonly RaceState[],
  balance: DamageBalance,
): readonly TimelineDamage[] {
  return raceStates.flatMap((state) => {
    const { lapsCompleted: lap, circuit } = state;
    return lapIncidentsOf(state).flatMap(({ timeInSeconds, share, harmedCars }) =>
      harmedCars.flatMap(({ driverId, damage, lostTimeInSeconds }) => {
        if (!damage) return [];
        /* No stop can be made on the last lap. */
        const isWorthBoxingFor =
          lap < circuit.laps &&
          (damage.blownTyreInSecondsPerLap > 0 ||
            wingChangeInSeconds(damage, circuit.laps - lap, balance) > 0);
        return [
          { driverId, lap, timeInSeconds, share, damage, lostTimeInSeconds, isWorthBoxingFor },
        ];
      }),
    );
  });
}

/**
 * The damage the player has a choice to make about on a lap: done to their car on it by
 * `raceTimeInSeconds`, and worth boxing for at once. The last, when there are more.
 */
export function damageToAnswerAt(
  { damages }: Pick<RaceTimeline, 'damages'>,
  driverId: string,
  lap: number,
  raceTimeInSeconds: number,
): TimelineDamage | undefined {
  return damages.findLast(
    (damage) =>
      damage.driverId === driverId &&
      damage.lap === lap &&
      damage.isWorthBoxingFor &&
      damage.timeInSeconds <= raceTimeInSeconds,
  );
}

/**
 * What damage costs a car that stays out on `lap`, over the laps after it until its next stop puts it
 * right: "Est. loss 4.2 s by lap 19", or "by the flag" for a front wing no stop changes. Floor
 * damage is left out, as boxing would not save that.
 */
export function stayingOutLossOf(
  damage: CarDamage,
  { lap, nextStopLap, laps }: StayingOutLaps,
  balance: DamageBalance,
): string {
  const { frontWingInSecondsPerLap: wingLoss, blownTyreInSecondsPerLap: tyreLoss } = damage;
  const lastLapOnTyres = nextStopLap ?? laps;
  const isWingChanged =
    nextStopLap !== null && wingChangeInSeconds(damage, laps - nextStopLap, balance) > 0;
  const lastLapWithWing = isWingChanged ? nextStopLap : laps;
  const seconds = tyreLoss * (lastLapOnTyres - lap) + wingLoss * (lastLapWithWing - lap);
  const until = wingLoss > 0 ? lastLapWithWing : lastLapOnTyres;
  return `Est. loss ${seconds.toFixed(1)} s by ${until === laps ? 'the flag' : `lap ${until}`}`;
}

interface StayingOutLaps {
  readonly lap: number;
  /** The lap of the car's next stop, or null when it plans no more. */
  readonly nextStopLap: number | null;
  /** The race's laps. */
  readonly laps: number;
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
      carStateAt(car, lapsCompleted, raceTimeInSeconds)?.damage ?? null,
    );
}

/** The pit wall's figure for damage: what it is expected to cost the player's car on every lap. */
export interface DamageFigure {
  /** "0.6 s", or "None". */
  readonly lossPerLap: string;
  /** "front wing, floor". Null without any damage. */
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
