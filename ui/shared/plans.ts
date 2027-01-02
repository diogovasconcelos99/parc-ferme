/**
 * The player's plans for a race: how they are edited, compared and written on screen. One made
 * while the race is suspended is for the laps left: `lapsBefore` is how many were raced before it,
 * 0 for a whole race, and its starting compound is the one it restarts on.
 */
import { stintsOf, type Stint, type Strategy, type TyreCompound } from '../../engine';
import { COMPOUND_LETTERS, COMPOUND_NAMES } from './compounds';

/** The most stops the player may plan. The AI never plans more than two. */
export const MOST_PLANNED_STOPS = 3;

/** A suggested plan. */
export interface StrategyOptionRow {
  readonly strategy: Strategy;
  /** The plan in words, such as "start on Soft, box on lap 26 for Medium". */
  readonly summary: string;
  readonly stops: number;
  /** How much longer than the fastest option the plan takes in the tyre model, in seconds. */
  readonly timeBehindFastestInSeconds: number;
}

/** What the player's car can expect of a compound. */
export interface TyreRow {
  readonly compound: TyreCompound;
  /** The first lap on a new set, for the player's car in clean air: "1:36.872". */
  readonly newTyreLap: string;
  /** What each lap after it adds until the cliff: "+0.120 s". */
  readonly lossPerLap: string;
  /** How many laps a set runs before its cliff, or "None" when the race has no more than that. */
  readonly cliffAfter: string;
}

/** What is wrong with a plan, and how it compares to the fastest option. */
export interface PlanCheck {
  /** Sentences on why the plan may not be raced: empty for a plan that may be. */
  readonly problems: readonly string[];
  /** In the tyre model, in seconds. Null for a plan with problems, which cannot be timed. */
  readonly timeBehindFastestInSeconds: number | null;
}

/**
 * A plan in words: its starting compound, then each stop by the lap it boxes on, such as
 * "start on Soft, box on lap 26 for Medium", or "restart on Soft, no stops" after a suspension.
 */
export function strategySummary({ startingCompound, stops }: Strategy, lapsBefore = 0): string {
  const boxing = stops.map(
    ({ lap, compound }) => `box on lap ${lap} for ${COMPOUND_NAMES[compound]}`,
  );
  return [
    `${lapsBefore > 0 ? 'restart' : 'start'} on ${COMPOUND_NAMES[startingCompound]}`,
    ...(boxing.length === 0 ? ['no stops'] : boxing),
  ].join(', ');
}

/** The plan with another starting compound. */
export function withStartingCompound(plan: Strategy, compound: TyreCompound): Strategy {
  return { ...plan, startingCompound: compound };
}

/** The plan with one stop, by its index, changed. Its place in the list stays as it was. */
export function withStopChanged(
  plan: Strategy,
  stopIndex: number,
  change: Partial<Strategy['stops'][number]>,
): Strategy {
  return {
    ...plan,
    stops: plan.stops.map((stop, index) => (index === stopIndex ? { ...stop, ...change } : stop)),
  };
}

/**
 * Whether the plan has room for another stop: fewer than `MOST_PLANNED_STOPS`, and a lap to pit on
 * between its last stop and the flag. A last stop with no lap yet has to be given one first.
 */
export function canAddStop({ stops }: Strategy, laps: number, lapsBefore = 0): boolean {
  const lastStopLap = stops[stops.length - 1]?.lap ?? lapsBefore;
  return stops.length < MOST_PLANNED_STOPS && lastStopLap < laps - 1;
}

/**
 * The plan with a stop added after its last one: halfway between that stop (or the start) and the
 * flag, onto the compound the car would be on. The pit rules may then need the compound changed.
 * The plan comes back unchanged when `canAddStop` says no.
 */
export function withStopAdded(plan: Strategy, laps: number, lapsBefore = 0): Strategy {
  if (!canAddStop(plan, laps, lapsBefore)) return plan;
  const lastStop = plan.stops[plan.stops.length - 1];
  const fromLap = lastStop?.lap ?? lapsBefore;
  const lap = fromLap + Math.max(1, Math.floor((laps - fromLap) / 2));
  const compound = lastStop?.compound ?? plan.startingCompound;
  return { ...plan, stops: [...plan.stops, { lap, compound }] };
}

/** The plan without one stop, by its index. */
export function withStopRemoved(plan: Strategy, stopIndex: number): Strategy {
  return { ...plan, stops: plan.stops.filter((_, index) => index !== stopIndex) };
}

/** Whether a plan's stops fall in order within the race, so that its stints can be drawn. */
export function isDrivable({ stops }: Strategy, laps: number, lapsBefore = 0): boolean {
  return stops.every(
    ({ lap }, index) =>
      Number.isInteger(lap) && lap > (stops[index - 1]?.lap ?? lapsBefore) && lap < laps,
  );
}

/**
 * The stints of a plan, from the start or the restart to the flag. Throws for one not `isDrivable`.
 */
export function plannedStints(
  { startingCompound, stops }: Strategy,
  laps: number,
  lapsBefore = 0,
): readonly Stint[] {
  const stopsFromRestart = stops.map((stop) => ({ ...stop, lap: stop.lap - lapsBefore }));
  return stintsOf({ startingCompound, stops: stopsFromRestart }, laps - lapsBefore);
}

export function isSamePlan(one: Strategy, other: Strategy): boolean {
  return (
    one.startingCompound === other.startingCompound &&
    one.stops.length === other.stops.length &&
    one.stops.every(
      (stop, index) =>
        stop.lap === other.stops[index]?.lap && stop.compound === other.stops[index]?.compound,
    )
  );
}

/**
 * A plan in few words, its compounds by letter so that they do not rest on colour alone:
 * "S-S-M · box laps 20, 39".
 */
export function shortPlan({ startingCompound, stops }: Strategy): string {
  const compounds = [startingCompound, ...stops.map(({ compound }) => compound)]
    .map((compound) => COMPOUND_LETTERS[compound])
    .join('-');
  if (stops.length === 0) return `${compounds} · no stops`;
  const laps = stops.map(({ lap }) => lap).join(', ');
  return `${compounds} · box ${stops.length === 1 ? 'lap' : 'laps'} ${laps}`;
}
