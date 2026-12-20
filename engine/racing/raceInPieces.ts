/**
 * A race worked out in pieces, from one decision point to the next, for a race the player makes
 * calls in. The player's planned stops are held outside the race state, in a `PlayerRace`, and each
 * goes into the race as a `pit` action just before its lap. Staying out is then no action at all,
 * and the race model is unchanged: a lap reads only the stop planned for it, never when that stop
 * was planned, so a stop held back to its lap gives the same race as one planned before the start.
 *
 * The live race view runs a race piece by piece, and `runRace` runs it whole from the calls the
 * player made, through the same functions, so the race recorded is always the race watched.
 */
import type { RaceBalance } from './balance';
import {
  nextDecisionPoint,
  planAnswer,
  stopsAfterAnswer,
  type DecisionAnswer,
  type DecisionPoint,
  type PlayerRace,
  type RaceCall,
} from './decisionPoints';
import { applyRaceAction, isRaceFinished, stepLap } from './raceState';
import type { RaceState } from './schema';

/** A stretch of a race: the laps run, and where it stopped. */
export interface RacePiece {
  /**
   * The race after each lap run, in order, as `raceWithPlayerStops` shows it: the player's car
   * carries its stops still to come, as a race planned before the start does.
   */
  readonly laps: readonly RaceState[];
  /** The race where the piece ends. */
  readonly playerRace: PlayerRace;
  /** The decision point the piece stopped at, or null at the flag. */
  readonly decisionPoint: DecisionPoint | null;
}

/**
 * A race with the player's planned stops taken off their car and held beside it, to go into the
 * race lap by lap. Throws when the player's car is not in the race.
 */
export function playerRaceOf(race: RaceState, playerDriverId: string): PlayerRace {
  const index = race.cars.findIndex((car) => car.entry.driverId === playerDriverId);
  const car = race.cars[index];
  if (!car) throw new RangeError(`${playerDriverId} is not in this race`);
  const cars = [...race.cars];
  cars[index] = { ...car, plannedStops: [] };
  return { race: { ...race, cars }, playerDriverId, playerStops: car.plannedStops };
}

/**
 * The race with the player's stops still to come back on their car: the state a race planned
 * whole before the start would be in, for showing it.
 */
export function raceWithPlayerStops({ race, playerDriverId, playerStops }: PlayerRace): RaceState {
  return {
    ...race,
    cars: race.cars.map((car) =>
      car.entry.driverId === playerDriverId ? { ...car, plannedStops: playerStops } : car,
    ),
  };
}

/**
 * The race from here to the next decision point or the flag: laps run while no decision is due.
 * A race already at a decision point runs no lap.
 */
export function runToDecisionPoint(playerRace: PlayerRace, balance: RaceBalance): RacePiece {
  const laps: RaceState[] = [];
  let current = playerRace;
  let decisionPoint = nextDecisionPoint(current, balance);
  while (!decisionPoint && !isRaceFinished(current.race)) {
    current = runLap(current, balance);
    laps.push(raceWithPlayerStops(current));
    decisionPoint = nextDecisionPoint(current, balance);
  }
  return { laps, playerRace: current, decisionPoint };
}

/**
 * The race after the lap a decision point is for, run on the player's answer. Throws when the
 * point is not the one due now, or the answer is not one it allows.
 */
export function runDecisionLap(
  playerRace: PlayerRace,
  point: DecisionPoint,
  answer: DecisionAnswer,
  balance: RaceBalance,
): PlayerRace {
  const due = nextDecisionPoint(playerRace, balance);
  if (!due || due.lap !== point.lap || due.kind !== point.kind) {
    throw new RangeError(`No ${point.kind} decision is due before lap ${point.lap}`);
  }
  const playerStops = stopsAfterAnswer(
    due,
    answer,
    playerRace.playerStops,
    playerRace.race.circuit.laps,
  );
  return runLap({ ...playerRace, playerStops }, balance);
}

/**
 * The race after the player answers a decision point: the lap it is for, then on to the next
 * decision point or the flag. Throws as `runDecisionLap` does.
 */
export function answerDecisionPoint(
  playerRace: PlayerRace,
  point: DecisionPoint,
  answer: DecisionAnswer,
  balance: RaceBalance,
): RacePiece {
  const afterLap = runDecisionLap(playerRace, point, answer, balance);
  const piece = runToDecisionPoint(afterLap, balance);
  return { ...piece, laps: [raceWithPlayerStops(afterLap), ...piece.laps] };
}

/**
 * The race at the flag, run piece by piece with the player's calls: each decision point takes the
 * call made for its lap, and one with no call keeps to the plan (`planAnswer`), as after Sim to
 * flag. With no calls at all the race is the one its plan gives. Throws when a call is for a lap
 * with no decision point, or comes out of lap order.
 */
export function runRace(
  playerRace: PlayerRace,
  balance: RaceBalance,
  calls: readonly RaceCall[],
): RaceState {
  let piece = runToDecisionPoint(playerRace, balance);
  let nextCall = 0;
  while (piece.decisionPoint) {
    const point = piece.decisionPoint;
    const call = calls[nextCall];
    let answer = planAnswer(point);
    if (call && call.lap === point.lap) {
      answer = call.answer;
      nextCall += 1;
    } else if (call && call.lap < point.lap) {
      throw new RangeError(`A call for lap ${call.lap} meets no decision point`);
    }
    piece = answerDecisionPoint(piece.playerRace, point, answer, balance);
  }
  const unused = calls[nextCall];
  if (unused) throw new RangeError(`A call for lap ${unused.lap} meets no decision point`);
  return piece.playerRace.race;
}

/*
 * The race after its next lap, with the player's stop for that lap, if any, put into the race
 * just before it. A car that has broken down makes no more stops.
 */
function runLap(playerRace: PlayerRace, balance: RaceBalance): PlayerRace {
  const { race, playerDriverId } = playerRace;
  const [stop, ...laterStops] = playerRace.playerStops;
  const lap = race.lapsCompleted + 1;
  const player = race.cars.find((car) => car.entry.driverId === playerDriverId);
  let ready = race;
  let playerStops = playerRace.playerStops;
  if (stop?.lap === lap && player?.retiredOnLap === null) {
    ready = applyRaceAction(race, {
      type: 'pit',
      driverId: playerDriverId,
      lap,
      compound: stop.compound,
    });
    playerStops = laterStops;
  }
  return { ...playerRace, race: stepLap(ready, balance), playerStops };
}
