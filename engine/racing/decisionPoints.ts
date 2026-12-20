/**
 * Decision points: the moments a race stops for the player to choose, before the lap the choice is
 * for. For now each is about the player's next planned stop: when their car's pit window opens,
 * and on the lap the stop is planned for. The player boxes now or stays out, and the answer moves
 * that stop and never any later one. The player's stops are held outside the race (see
 * raceInPieces.ts), so staying out puts nothing into the race at all.
 *
 * Other kinds, such as a safety car or the weather, can join `DecisionPoint` later with answers of
 * their own: an answer only ever changes the player's stops still to come.
 */
import type { RaceBalance } from './balance';
import { pitWindowOf, type PitWindow } from './pitWindow';
import { currentCompound, isRaceFinished } from './raceState';
import type { PlannedStop, RaceState, TyreCompound } from './schema';

/** What the player may answer at a decision point. */
export type DecisionAnswer = 'boxNow' | 'stayOut';

/** One answer the player gave, by the lap it was for: what a race is recorded with. */
export interface RaceCall {
  /** The lap the decision point came before. */
  readonly lap: number;
  readonly answer: DecisionAnswer;
}

/** The race as the decision points see it: the race, the player's car and its stops still to come. */
export interface PlayerRace {
  readonly race: RaceState;
  readonly playerDriverId: string;
  /** The player's stops still to come, in lap order. */
  readonly playerStops: readonly PlannedStop[];
}

/** A moment the race stops for the player, before `lap` is run. */
export interface DecisionPoint {
  /**
   * `pitWindowOpens`: the first lap of the car's pit window, with its stop planned later.
   * `plannedStop`: the lap the stop is planned for, or moved to by staying out.
   */
  readonly kind: 'pitWindowOpens' | 'plannedStop';
  /** The lap the answer is for: boxing now makes it the in-lap. */
  readonly lap: number;
  /** The player's next planned stop, the one the answer moves. */
  readonly stop: PlannedStop;
  /** The pit window of the set the car is on, if the race has room for one. */
  readonly pitWindow: PitWindow | null;
  /** The compound the car is on, and the laps it has done. */
  readonly compound: TyreCompound;
  readonly tyreAge: number;
  /** The answers the player may give, `boxNow` first. */
  readonly answers: readonly DecisionAnswer[];
}

/**
 * The decision point due before the race's next lap, or null when the race runs on: the player's
 * car must be running with a stop still planned, on lap 2 or later, since lap 1 is the pre-race
 * plan's call. On the lap its stop is planned for, the player is asked whether to box as planned;
 * on the first lap of its pit window, with the stop planned later, whether to box early.
 */
export function nextDecisionPoint(
  { race, playerDriverId, playerStops }: PlayerRace,
  balance: Pick<RaceBalance, 'tyres' | 'pitRules'>,
): DecisionPoint | null {
  if (isRaceFinished(race)) return null;
  const lap = race.lapsCompleted + 1;
  const car = race.cars.find((candidate) => candidate.entry.driverId === playerDriverId);
  if (!car) throw new RangeError(`${playerDriverId} is not in this race`);
  const [stop] = playerStops;
  if (lap < 2 || car.retiredOnLap !== null || !stop) return null;

  const pitWindow = pitWindowOf(car, race.lapsCompleted, race.circuit, balance);
  let kind: DecisionPoint['kind'];
  if (stop.lap === lap) kind = 'plannedStop';
  else if (pitWindow?.opensOnLap === lap && stop.lap > lap) kind = 'pitWindowOpens';
  else return null;

  const compound = currentCompound(car);
  if (compound === null || car.startingCompound === null) {
    throw new RangeError(`${playerDriverId} has no starting tyre`);
  }
  const usedCompounds = [car.startingCompound, ...car.stopsMade.map((made) => made.compound)];
  const point = { kind, lap, stop, pitWindow, compound, tyreAge: car.tyreAge };
  return {
    ...point,
    answers: canStayOut(point, playerStops, usedCompounds, race.circuit.laps, balance)
      ? ['boxNow', 'stayOut']
      : ['boxNow'],
  };
}

/**
 * The answer that keeps to the plan: box on the lap the stop is planned for, stay out when the
 * window opens. A decision the player never answered, as after Sim to flag, gets this answer.
 */
export function planAnswer(point: Pick<DecisionPoint, 'kind'>): DecisionAnswer {
  return point.kind === 'plannedStop' ? 'boxNow' : 'stayOut';
}

/**
 * The player's stops after an answer. Boxing now moves the next stop to this lap, on its planned
 * compound. Staying out when the window opens changes nothing; staying out on the stop's lap moves
 * it a lap later, or drops it on the last lap a stop can be made, which `answers` allows only when
 * the stops left still meet the pit rules. Later stops never move. Throws for an answer the point
 * does not allow.
 */
export function stopsAfterAnswer(
  point: Pick<DecisionPoint, 'kind' | 'lap' | 'answers'>,
  answer: DecisionAnswer,
  playerStops: readonly PlannedStop[],
  laps: number,
): PlannedStop[] {
  if (!point.answers.includes(answer)) {
    throw new RangeError(`"${answer}" is not an answer on lap ${point.lap}`);
  }
  const [stop, ...laterStops] = playerStops;
  if (!stop) throw new RangeError('There is no stop to answer for');
  if (answer === 'boxNow') return [{ lap: point.lap, compound: stop.compound }, ...laterStops];
  if (point.kind === 'pitWindowOpens') return [...playerStops];
  const nextLap = stop.lap + 1;
  return nextLap < laps ? [{ lap: nextLap, compound: stop.compound }, ...laterStops] : laterStops;
}

/*
 * Whether the player may stay out. When the window opens, always: the plan stands. On the stop's
 * lap, if the stop can move a lap later without landing on the next stop's lap; on the last lap a
 * stop can be made, only if the stops left still use enough compounds for the pit rules, as in a
 * race whose rules ask for fewer.
 */
function canStayOut(
  point: Pick<DecisionPoint, 'kind' | 'lap'>,
  playerStops: readonly PlannedStop[],
  usedCompounds: readonly TyreCompound[],
  laps: number,
  balance: Pick<RaceBalance, 'pitRules'>,
): boolean {
  if (point.kind === 'pitWindowOpens') return true;
  const laterStops = playerStops.slice(1);
  const nextLap = point.lap + 1;
  if (nextLap < laps) return laterStops[0]?.lap !== nextLap;
  const compounds = new Set([...usedCompounds, ...laterStops.map((stop) => stop.compound)]);
  return compounds.size >= balance.pitRules.minimumDryCompounds;
}
