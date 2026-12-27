/**
 * Who is fighting back on a lap still under way, for the pass chance column: the race records its
 * passes and contacts, and this replays the ones the clock has reached.
 */
import {
  fightBackStartedByPass,
  lapContactsOf,
  passOddsOnNextLap,
  type Career,
  type CarState,
  type Circuit,
} from '../../../engine';
import type { RaceTimeline } from './raceTimeline';

export type FightBack = CarState['fightBack'];

/**
 * Each car's fight-back on the lap after `lapsCompleted`, by driver id, at `raceTimeInSeconds` on
 * the race clock: the one it started the lap with, as the passes and contacts since have left it. A car without
 * one maps to undefined.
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
  const statesAfterLap = new Map(
    timeline.raceStates[lap]?.cars.map((car) => [car.entry.driverId, car]),
  );
  const isPitting = (driverId: string) =>
    statesAfterLap.get(driverId)?.stopsMade.some((stop) => stop.lap === lap) ?? false;

  const lineStates = new Map(
    timeline.cars
      .flatMap((car) => car.lapStates[lapsCompleted] ?? [])
      .map((car) => [car.entry.driverId, car]),
  );
  /* A stop ends a car's fight-back, as in the race. */
  const fightBacks = new Map(
    [...lineStates].map(([driverId, car]) => [
      driverId,
      isPitting(driverId) ? undefined : car.fightBack,
    ]),
  );
  const { battles } = balance.overtaking;
  if (!battles) return fightBacks;

  const passes = timeline.passes.filter(
    (pass) => pass.lap === lap && pass.attackerTimeInSeconds <= raceTimeInSeconds,
  );
  const afterLap = timeline.raceStates[lap];
  const contacts = (afterLap ? lapContactsOf(afterLap) : []).filter(
    (contact) => contact.timeInSeconds <= raceTimeInSeconds,
  );
  const replayPass = ({ attackerDriverId, defenderDriverId }: (typeof passes)[number]) => {
    const attacker = lineStates.get(attackerDriverId);
    const defender = lineStates.get(defenderDriverId);
    if (!attacker || !defender) return;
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
  };
  /* A car a contact harms drops its fight-back, so passes and contacts go in the order they came. */
  const events = [
    ...passes.map((pass) => ({
      timeInSeconds: pass.attackerTimeInSeconds,
      replay: () => replayPass(pass),
    })),
    ...contacts.map(({ timeInSeconds, harmedDriverIds }) => ({
      timeInSeconds,
      replay: () => harmedDriverIds.forEach((driverId) => fightBacks.set(driverId, undefined)),
    })),
  ].sort((a, b) => a.timeInSeconds - b.timeInSeconds);
  for (const event of events) event.replay();
  return fightBacks;
}
