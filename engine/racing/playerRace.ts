/**
 * The player's race, with their pit calls. The player's planned stops are held outside the race
 * state, in a `PlayerRace`, and each goes into the race as a `pit` action just before its lap. A
 * call says, for one lap, whether the player boxes on it and for which compound; one that changes
 * the plan has the team re-plan the laps left (`replanStops`). The race model is unchanged: a lap
 * reads only the stop planned for it, never when that stop was planned, so a race with no calls
 * is the one its plan gives, and one with calls is the one the plan they leave gives.
 *
 * The live race view and the recording of a race both run it through `playRace`, so the race
 * recorded is always the race watched. Only the player's car takes calls; AI cars keep the plans
 * they started with.
 */
import type { RaceBalance } from './balance';
import {
  applyRaceAction,
  compoundsUsed,
  currentCompound,
  isRaceFinished,
  stepLap,
} from './raceState';
import type { PlannedStop, RaceState, TyreCompound } from './schema';
import { replanStops } from './strategyOptions';
import { lastLapBeforeCliff } from './tyres';

/** The race with the player's car, and its stops still to come held beside it. */
export interface PlayerRace {
  /** The race, with the player's car carrying no planned stops. */
  readonly race: RaceState;
  readonly playerDriverId: string;
  /** The player's stops still to come, in lap order: each goes into the race just before its lap. */
  readonly playerStops: readonly PlannedStop[];
}

/** The player's choice for one lap: box on it for a compound, or stay out (null). */
export interface RaceCall {
  readonly lap: number;
  readonly boxFor: TyreCompound | null;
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
 * How many laps the team waits, after the player stays out on tyres already past their cliff,
 * before it plans the next stop: one lap after another would ask the player again on every lap.
 */
export const LAPS_TO_WAIT_PAST_CLIFF = 5;

/**
 * The player's stops after a call for the race's next lap. A call that keeps to the plan (boxing
 * for the compound planned on that lap, or staying out on a lap with no stop) changes nothing.
 * Boxing on another lap or for another compound makes that lap a stop for it, and staying out on
 * a planned lap drops that stop; either way the team re-plans every lap after it (`replanStops`).
 * After staying out, the team plans no stop before the tyres' cliff (`lastLapBeforeCliff`), or,
 * for tyres already past it, before `LAPS_TO_WAIT_PAST_CLIFF` laps have gone by: the pit rules
 * still come first. A car that has broken down takes no calls. Throws for a call that is not for
 * the next lap, or that boxes on the last lap, where no stop can be made.
 */
export function stopsAfterCall(
  playerRace: PlayerRace,
  call: RaceCall,
  balance: RaceBalance,
): readonly PlannedStop[] {
  const { race, playerDriverId, playerStops } = playerRace;
  if (call.lap !== race.lapsCompleted + 1) {
    throw new RangeError(`A call for lap ${call.lap} comes after lap ${race.lapsCompleted}`);
  }
  if (call.boxFor !== null && call.lap >= race.circuit.laps) {
    throw new RangeError(`No stop can be made on the last lap, ${call.lap}`);
  }
  const car = race.cars.find((candidate) => candidate.entry.driverId === playerDriverId);
  if (!car) throw new RangeError(`${playerDriverId} is not in this race`);
  const compound = currentCompound(car);
  if (car.retiredOnLap !== null || compound === null) return playerStops;

  const planned = playerStops[0]?.lap === call.lap ? playerStops[0] : undefined;
  if (call.boxFor === (planned?.compound ?? null)) return playerStops;
  const used = compoundsUsed(car);
  const nextLap = call.lap + 1;
  if (call.boxFor !== null) {
    const stop: PlannedStop = { lap: call.lap, compound: call.boxFor };
    if (nextLap > race.circuit.laps) return [stop];
    const tyresOn = { compound: call.boxFor, tyreAge: 0 };
    return [stop, ...replanStops(tyresOn, nextLap, [...used, call.boxFor], race.circuit, balance)];
  }
  if (nextLap > race.circuit.laps) return [];
  const tyresOn = { compound, tyreAge: car.tyreAge + 1 };
  const cliffLap = lastLapBeforeCliff(car, race.lapsCompleted, race.circuit, balance.tyres);
  const earliestStopLap =
    cliffLap !== null && cliffLap >= nextLap ? cliffLap : call.lap + LAPS_TO_WAIT_PAST_CLIFF;
  return replanStops(tyresOn, nextLap, used, race.circuit, balance, earliestStopLap);
}

/**
 * The race after each lap from here to the flag, with the player's calls: before each lap, the
 * call for it, if any, changes the player's stops (`stopsAfterCall`), then the stop planned for
 * it, if any, goes into the race. Calls for laps already run are left out, so the calls made so
 * far can be given whole. Throws for calls out of lap order or two for one lap.
 */
export function playRace(
  playerRace: PlayerRace,
  balance: RaceBalance,
  calls: readonly RaceCall[],
): PlayerRace[] {
  for (const [index, call] of calls.entries()) {
    const previous = calls[index - 1];
    if (previous && previous.lap >= call.lap) {
      throw new RangeError(`The call for lap ${call.lap} is out of lap order`);
    }
  }
  const laps: PlayerRace[] = [];
  let current = playerRace;
  let nextCall = calls.findIndex((call) => call.lap > current.race.lapsCompleted);
  if (nextCall < 0) nextCall = calls.length;
  while (!isRaceFinished(current.race)) {
    const call = calls[nextCall];
    if (call?.lap === current.race.lapsCompleted + 1) {
      current = { ...current, playerStops: stopsAfterCall(current, call, balance) };
      nextCall += 1;
    }
    current = runLap(current, balance);
    laps.push(current);
  }
  return laps;
}

/**
 * The race at the flag with the player's calls, as `playRace` runs it. With no calls it is the
 * race the plan gives.
 */
export function runRace(
  playerRace: PlayerRace,
  balance: RaceBalance,
  calls: readonly RaceCall[],
): RaceState {
  return (playRace(playerRace, balance, calls).at(-1) ?? playerRace).race;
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
