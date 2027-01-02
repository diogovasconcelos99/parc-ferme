/**
 * Who is fighting back on a lap still under way, for the pass chance column: the race records its
 * passes and incidents, and this replays the ones the clock has reached.
 */
import {
  endsFightBack,
  fightBackStartedByPass,
  lapIncidentsOf,
  isRestartLap,
  passOddsOnNextLap,
  wetnessOnLap,
  type Career,
  type CarState,
  type Circuit,
} from '../../../../engine';
import type { RaceTimeline } from './raceTimeline';

export type FightBack = CarState['fightBack'];

/**
 * Each car's fight-back on the lap after `lapsCompleted`, by driver id, at `raceTimeInSeconds` on
 * the race clock: the one it started the lap with, as the passes and incidents since have left it. A
 * car without one maps to undefined. A car that boxes on the lap keeps its own until the line, though
 * in the race its stop ends it at the pit entry.
 */
export function fightBacksOf({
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
  readonly balance: Career['world']['balance'];
}): ReadonlyMap<string, FightBack> {
  const lap = lapsCompleted + 1;
  const lineStates = new Map(
    timeline.cars
      .flatMap((car) => car.lapStates[lapsCompleted] ?? [])
      .map((car) => [car.entry.driverId, car]),
  );
  const fightBacks = new Map([...lineStates].map(([driverId, car]) => [driverId, car.fightBack]));
  const { battles } = balance.overtaking;
  if (!battles) return fightBacks;

  const passes = timeline.passes.filter(
    (pass) => pass.lap === lap && pass.attackerTimeInSeconds <= raceTimeInSeconds,
  );
  const afterLap = timeline.lapEndStates[lap];
  const incidents = (afterLap ? lapIncidentsOf(afterLap) : []).filter(
    ({ kind, timeInSeconds }) => endsFightBack(kind) && timeInSeconds <= raceTimeInSeconds,
  );
  const before = timeline.raceStates[lapsCompleted];
  const track = {
    circuit,
    wetness: before ? wetnessOnLap(before.weather, lap) : 0,
    isRestartLap: before ? isRestartLap(before, lap) : false,
  };
  const replayPass = ({ attackerDriverId, defenderDriverId }: (typeof passes)[number]) => {
    const attacker = lineStates.get(attackerDriverId);
    const defender = lineStates.get(defenderDriverId);
    if (!attacker || !defender) return;
    if (fightBacks.get(attackerDriverId)?.againstDriverId === defenderDriverId) {
      fightBacks.set(attackerDriverId, undefined);
    }
    const { advantageInSeconds } = passOddsOnNextLap(attacker, defender, track, balance);
    const started = fightBackStartedByPass({
      attackerDriverId,
      /* The attacker's advantage is negative when the car it passed is the quicker one. */
      isDefenderQuicker: advantageInSeconds < 0,
      battles,
    });
    if (started) fightBacks.set(defenderDriverId, started);
  };
  /* These incidents end the fight-backs of the cars they harm, so both are replayed in order. */
  const events = [
    ...passes.map((pass) => ({
      timeInSeconds: pass.attackerTimeInSeconds,
      replay: () => replayPass(pass),
    })),
    ...incidents.map(({ timeInSeconds, harmedCars }) => ({
      timeInSeconds,
      replay: () =>
        harmedCars
          /* Damage alone leaves a car in its fight. */
          .filter(({ retired, lostTimeInSeconds }) => retired || lostTimeInSeconds > 0)
          .forEach(({ driverId }) => fightBacks.set(driverId, undefined)),
    })),
  ].sort((a, b) => a.timeInSeconds - b.timeInSeconds);
  for (const event of events) event.replay();
  return fightBacks;
}
