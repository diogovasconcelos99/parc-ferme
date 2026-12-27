/**
 * Who is chasing whom once cars have overtaken on a lap still under way, for the pass chance
 * column: the race records its passes, and this replays the ones the clock has reached.
 */
import {
  fightBackStartedByPass,
  passOddsOnNextLap,
  timeAtSpotInSeconds,
  type Career,
  type CarState,
  type Circuit,
} from '../../../engine';
import type { RaceTimeline } from './raceTimeline';

type RaceBalance = Career['world']['balance'];

/** A car and the car now ahead of it, as they stood where the pass between them happened. */
export interface PassPair {
  /** The car's state at the line, with its race time where the pass happened and its fight-back. */
  readonly car: CarState;
  /** The same for the car ahead. Null for a car that has passed into the lead. */
  readonly ahead: CarState | null;
}

/**
 * The cars whose pair a pass has changed on the lap after `lapsCompleted`, by driver id, at
 * `raceTimeInSeconds` on the race clock: both cars of each pass, and the car just behind them,
 * which has a new car ahead. A later pass replaces what an earlier one left. Cars not in the map
 * still chase the car that was ahead of them at the line.
 */
export function passPairsOf({
  timeline,
  lapsCompleted,
  raceTimeInSeconds,
  circuit,
  balance,
}: {
  readonly timeline: RaceTimeline;
  readonly lapsCompleted: number;
  readonly raceTimeInSeconds: number;
  readonly circuit: Circuit;
  readonly balance: RaceBalance;
}): ReadonlyMap<string, PassPair> {
  const pairs = new Map<string, PassPair>();
  const lap = lapsCompleted + 1;
  const passes = timeline.passes.filter(
    (pass) => pass.lap === lap && pass.attackerTimeInSeconds <= raceTimeInSeconds,
  );
  const { battles } = balance.overtaking;
  if (passes.length === 0 || !battles) return pairs;

  const statesAfterLap = new Map(
    timeline.raceStates[lap]?.cars.map((car) => [car.entry.driverId, car]),
  );
  const isPitting = (driverId: string) =>
    statesAfterLap.get(driverId)?.stopsMade.some((stop) => stop.lap === lap) ?? false;

  /* Every car's state at the line the lap started from, in running order there. */
  const lineStates = timeline.cars
    .flatMap((car) => car.lapStates[lapsCompleted] ?? [])
    .sort((a, b) => a.raceTimeInSeconds - b.raceTimeInSeconds);
  const lineStatesById = new Map(lineStates.map((car) => [car.entry.driverId, car]));
  const order = lineStates.map((car) => car.entry.driverId);
  /* The fight-backs as the passes so far leave them: a stop ends a car's, as in the race. */
  const fightBacks = new Map(
    lineStates.map((car) => [
      car.entry.driverId,
      isPitting(car.entry.driverId) ? undefined : car.fightBack,
    ]),
  );
  const aheadOfEach = () => new Map(order.map((driverId, index) => [driverId, order[index - 1]]));

  /* A car as it was `share` of the way round the lap, if the race has a time for it there. */
  const stateAt = (driverId: string, share: number): CarState | undefined => {
    const lineState = lineStatesById.get(driverId);
    const afterLap = statesAfterLap.get(driverId);
    const raceTime = afterLap && timeAtSpotInSeconds(afterLap, circuit.id, share);
    if (!lineState || raceTime === undefined) return undefined;
    return { ...lineState, raceTimeInSeconds: raceTime, fightBack: fightBacks.get(driverId) };
  };

  for (const { attackerDriverId, defenderDriverId, share } of passes) {
    const attacker = lineStatesById.get(attackerDriverId);
    const defender = lineStatesById.get(defenderDriverId);
    if (!attacker || !defender) continue;
    const aheadBefore = aheadOfEach();
    const attackerIndex = order.indexOf(attackerDriverId);
    const defenderIndex = order.indexOf(defenderDriverId);
    if (attackerIndex > defenderIndex) {
      order.splice(defenderIndex, 0, ...order.splice(attackerIndex, 1));
    }

    if (fightBacks.get(attackerDriverId)?.againstDriverId === defenderDriverId) {
      fightBacks.set(attackerDriverId, undefined);
    }
    const { advantageInSeconds } = passOddsOnNextLap(attacker, defender, circuit, balance);
    const started = fightBackStartedByPass({
      attackerDriverId,
      /* The attacker's advantage is negative when the car it passed is the quicker one. */
      isDefenderQuicker: advantageInSeconds < 0,
      isDefenderPitting: isPitting(defenderDriverId),
      battles,
    });
    if (started) fightBacks.set(defenderDriverId, started);

    for (const [driverId, aheadId] of aheadOfEach()) {
      const isInThePass = driverId === attackerDriverId || driverId === defenderDriverId;
      if (!isInThePass && aheadId === aheadBefore.get(driverId)) continue;
      const car = stateAt(driverId, share);
      const ahead = aheadId === undefined ? null : stateAt(aheadId, share);
      if (car && ahead !== undefined) pairs.set(driverId, { car, ahead });
    }
  }
  return pairs;
}
