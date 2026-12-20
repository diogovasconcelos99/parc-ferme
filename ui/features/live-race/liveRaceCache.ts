import {
  answerDecisionPoint,
  planAnswer,
  playerRaceOf,
  raceAtStart,
  raceWithPlayerStops,
  runDecisionLap,
  runToDecisionPoint,
  stopsAfterAnswer,
  type DecisionPoint,
  type GameState,
  type PlayerRace,
  type RaceCall,
  type RaceState,
  type Strategy,
} from '../../../engine';
import { raceTimelineOf, type RaceTimeline } from './raceTimeline';

/** The player's race as far as it has been worked out: up to the decision it waits on, or the flag. */
export interface LiveRaceSoFar {
  readonly timeline: RaceTimeline;
  /** The decision the race waits on, or null once it runs to the flag. */
  readonly decisionPoint: DecisionPoint | null;
}

/* A race worked out up to a decision point or the flag, with the calls it was answered with. */
interface WorkedOutRace {
  readonly plan: Strategy;
  readonly calls: readonly RaceCall[];
  /** The race after each lap worked out, from the grid, as the view shows it. */
  readonly laps: readonly RaceState[];
  readonly playerRace: PlayerRace;
  readonly decisionPoint: DecisionPoint | null;
  readonly soFar: LiveRaceSoFar;
}

/*
 * Game states are immutable, and the next race is fully seeded by the state, the plan and the
 * player's calls, so the race worked out for them never changes. The screen draws many times while
 * the race plays, and this works the race out once per call: started as `advanceRace` would start
 * it, run to the next decision point, and run on from there once the player answers, keeping the
 * laps already worked out. A state no longer referenced drops out with its race.
 */
const cache = new WeakMap<GameState, WorkedOutRace>();

/**
 * The player's next race with their car on `plan` and their `calls` so far, in lap order, worked
 * out up to the next decision point or the flag: the very race `advanceRace` runs with that plan
 * and those calls. Throws as `raceAtStart` does, and for a call that meets no decision point.
 */
export function liveRaceOf(
  game: GameState,
  plan: Strategy,
  calls: readonly RaceCall[],
): LiveRaceSoFar {
  const career = game.career;
  if (!career) throw new RangeError('No career has been started');
  const { balance } = career.world;

  let worked = cache.get(game);
  if (!worked || worked.plan !== plan || !startsWith(calls, worked.calls)) {
    const playerRace = playerRaceOf(raceAtStart(game, plan), career.playerDriverId);
    const piece = runToDecisionPoint(playerRace, balance);
    worked = workedOut(plan, [], [raceWithPlayerStops(playerRace), ...piece.laps], piece);
  }
  for (const call of calls.slice(worked.calls.length)) {
    const point = worked.decisionPoint;
    if (point?.lap !== call.lap)
      throw new RangeError(`A call for lap ${call.lap} meets no decision`);
    /* The lap before the decision shows the plan as the answer leaves it. */
    const playerStops = stopsAfterAnswer(
      point,
      call.answer,
      worked.playerRace.playerStops,
      worked.playerRace.race.circuit.laps,
    );
    const answered = raceWithPlayerStops({ ...worked.playerRace, playerStops });
    const piece = answerDecisionPoint(worked.playerRace, point, call.answer, balance);
    worked = workedOut(
      plan,
      [...worked.calls, call],
      [...worked.laps.slice(0, -1), answered, ...piece.laps],
      piece,
    );
  }
  cache.set(game, worked);
  return worked.soFar;

  function workedOut(
    workedPlan: Strategy,
    workedCalls: readonly RaceCall[],
    laps: readonly RaceState[],
    piece: { readonly playerRace: PlayerRace; readonly decisionPoint: DecisionPoint | null },
  ): WorkedOutRace {
    const { playerRace, decisionPoint } = piece;
    return {
      plan: workedPlan,
      calls: workedCalls,
      laps,
      playerRace,
      decisionPoint,
      soFar: { timeline: timelineOf(laps, playerRace, decisionPoint), decisionPoint },
    };
  }

  /*
   * The race on its clock. While it waits on a decision, the lap the decision is for is laid out
   * on the plan's answer, up to the moment the player's car reaches the line: the cars that cross
   * the line before then are ahead of it on the road, and no answer of the player's changes their
   * lap. The clock stops there, so nothing that the answer changes is shown before it is given.
   */
  function timelineOf(
    laps: readonly RaceState[],
    playerRace: PlayerRace,
    decisionPoint: DecisionPoint | null,
  ): RaceTimeline {
    if (!decisionPoint) return raceTimelineOf(laps);
    const player = playerRace.race.cars.find(
      (car) => car.entry.driverId === playerRace.playerDriverId,
    );
    const onThePlan = runDecisionLap(playerRace, decisionPoint, planAnswer(decisionPoint), balance);
    return raceTimelineOf(
      [...laps, raceWithPlayerStops(onThePlan)],
      player?.raceTimeInSeconds ?? 0,
    );
  }
}

/* Whether `calls` begins with every call of `earlier`, in the same order. */
function startsWith(calls: readonly RaceCall[], earlier: readonly RaceCall[]): boolean {
  return (
    earlier.length <= calls.length &&
    earlier.every(
      (call, index) => calls[index]?.lap === call.lap && calls[index]?.answer === call.answer,
    )
  );
}
