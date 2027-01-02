/**
 * The player's race, with their pit calls. The player's planned stops are held outside the race
 * state, in a `PlayerRace`, and each goes into the race as a `pit` action just before its lap. A
 * call says, for one lap, whether the player boxes on it and for which compound; one that changes
 * the plan has the team re-plan the laps left (`replanStops`). The race model is unchanged: a lap
 * reads only the stop planned for it, never when that stop was planned, so a race with no calls is
 * the one its plan gives, and one with calls is the one the plan they leave gives.
 *
 * The live race view and the recording of a race both run it through `playRace`, so the race
 * recorded is always the race watched. Only the player's car takes calls; AI cars keep the plans
 * they started with, unless a safety car changes them.
 *
 * With the safety car out, the player's team weighs a stop as every AI team does, and changes the
 * player's stops to match. A call for a lap always comes before the team's choice for it, and one
 * made about the safety car itself takes the place of that choice. The same goes for the weather:
 * while the track is wet or rain is ahead, the team plans the player's stops as the AI teams plan
 * theirs. In a race suspension it plans the player's restart and stops as AI teams do theirs, in place
 * of the ones left.
 */
import type { RaceBalance } from './balance';
import { damageAfterStop } from './on-track/damage';
import { forecastOf } from './weather/forecast';
import { stopsForWeather } from './lap/teamStops';
import { isRaceFinished, lapsToSettledFinish } from './finish';
import type { FinishOptions } from './lap/lapRun';
import { stepLap } from './raceState';
import type { PlannedStop, RaceState, TyreCompound } from './schema';
import { stopsAfterStayingOut } from './strategy/stayingOut';
import { replanStops } from './strategy/strategyOptions';
import { compoundsUsed, currentCompound } from './strategy/tyres';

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
  /**
   * The lap the safety car was called on, for the call that takes the place of what the player's
   * team would do about it: the lap it is for is the car's first past the pit entry since. Null for
   * any other call. A lap may have one of each, as the safety car can come out after a usual call.
   */
  readonly safetyCarCalledOnLap: number | null;
}

/* The order calls come in: by lap, a usual call before one about the safety car. */
function compareCalls(a: RaceCall, b: RaceCall): number {
  const isAboutSafetyCar = (call: RaceCall) => (call.safetyCarCalledOnLap === null ? 0 : 1);
  return a.lap - b.lap || isAboutSafetyCar(a) - isAboutSafetyCar(b);
}

/** The calls with one more, in order, in place of the one it changes, if any. */
export function withCall(calls: readonly RaceCall[], call: RaceCall): readonly RaceCall[] {
  const { lap, safetyCarCalledOnLap } = call;
  const others = calls.filter(
    (other) => other.safetyCarCalledOnLap !== safetyCarCalledOnLap || other.lap !== lap,
  );
  return [...others, call].sort(compareCalls);
}

/**
 * The first lap a call can change: the one it is for, or, for one about the safety car, the lap that
 * was called on, as the team weighs its stops from then.
 */
export function firstLapChangedBy({ lap, safetyCarCalledOnLap }: RaceCall): number {
  return safetyCarCalledOnLap ?? lap;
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
 * The player's stops after a call for the race's next lap. A call that keeps to the plan (boxing
 * for the compound planned on that lap, or staying out on a lap with no stop) changes nothing.
 * Boxing on another lap or for another compound makes that lap a stop for it, and staying out on
 * a planned lap drops that stop; either way the team re-plans every lap after it (`replanStops`).
 * After staying out, the team waits before it plans the next stop (`stopsAfterStayingOut`). While the
 * track is wet or rain is ahead, the plan after a stop is the one the team makes as the car rejoins
 * (`stopsForWeather`). A usual call comes before the team's answer to a safety car, so it changes the
 * plan from before that answer. A car that has broken down takes no calls. Throws for a call that is not for
 * the next lap, or that boxes on the last lap, where no stop can be made.
 */
export function stopsAfterCall(
  playerRace: PlayerRace,
  call: RaceCall,
  balance: RaceBalance,
): readonly PlannedStop[] {
  const { race, playerDriverId } = playerRace;
  if (call.lap !== race.lapsCompleted + 1) {
    throw new RangeError(`A call for lap ${call.lap} comes after lap ${race.lapsCompleted}`);
  }
  if (call.boxFor !== null && call.lap >= race.circuit.laps) {
    throw new RangeError(`No stop can be made on the last lap, ${call.lap}`);
  }
  const car = race.cars.find((candidate) => candidate.entry.driverId === playerDriverId);
  if (!car) throw new RangeError(`${playerDriverId} is not in this race`);
  /* A plan made for the weather as the lap starts has already taken the place of that answer. */
  const playerStops =
    car.stopsBeforeSafetyCar &&
    call.safetyCarCalledOnLap === null &&
    !stopsForWeather(race, car, balance)
      ? car.stopsBeforeSafetyCar
      : playerRace.playerStops;
  const compound = currentCompound(car);
  if (car.retiredOnLap !== null || compound === null) return playerStops;

  const planned = playerStops[0]?.lap === call.lap ? playerStops[0] : undefined;
  if (call.boxFor === (planned?.compound ?? null)) return playerStops;
  const used = compoundsUsed(car);
  const nextLap = call.lap + 1;
  const forecast = forecastOf(race.weather);
  if (call.boxFor !== null) {
    const stop: PlannedStop = { lap: call.lap, compound: call.boxFor };
    const { circuit, lapsCompleted } = race;
    const afterStop = {
      ...car,
      stopsMade: [...car.stopsMade, stop],
      tyreAge: 0,
      damage: damageAfterStop(car.damage, circuit.laps - call.lap, balance.damage),
    };
    const forWeather = stopsForWeather(
      { ...race, lapsCompleted: lapsCompleted + 1 },
      afterStop,
      balance,
    );
    if (forWeather) return [stop, ...forWeather];
    const tyresOn = { compound: call.boxFor, tyreAge: 0 };
    const usedAfterStop = [...used, call.boxFor];
    return [
      stop,
      ...replanStops(tyresOn, nextLap, usedAfterStop, race.circuit, balance, { forecast }),
    ];
  }
  const { circuit } = race;
  return stopsAfterStayingOut(
    { circuit, lap: call.lap, car, damage: car.damage, forecast },
    balance,
  );
}

/**
 * The race with the player's stops as their team plans them for the weather before the next lap, when
 * it plans them again then (`stopsForWeather`). The race plans them just the same as it runs the
 * lap: this is for what comes before that, the player's call for the lap and the screen.
 */
export function withWeatherPlan(playerRace: PlayerRace, balance: RaceBalance): PlayerRace {
  const { race, playerDriverId, playerStops } = playerRace;
  const car = race.cars.find((candidate) => candidate.entry.driverId === playerDriverId);
  const forWeather = car && !isRaceFinished(race) ? stopsForWeather(race, car, balance) : null;
  return { ...playerRace, playerStops: forWeather ?? playerStops };
}

/**
 * The race after each lap from here to the flag, with the player's calls: before each lap, the
 * call for it, if any, changes the player's stops (`stopsAfterCall`), then the stop planned for
 * it, if any, goes into the race. A call about a safety car on the very lap it is called on waits
 * until the car reaches the pit entry, so it cannot change the lap before the safety car came out.
 * Calls for laps already run are left out, so the calls made so far can be given whole. A late call can
 * change when the winner takes the flag, so once the finish is near (`isFinishNear`) the race is only
 * right from the first lap it was. Throws for
 * calls out of order (see `withCall`) or two of the same kind for one lap.
 */
export function playRace(
  playerRace: PlayerRace,
  balance: RaceBalance,
  calls: readonly RaceCall[],
): PlayerRace[] {
  for (const [index, call] of calls.entries()) {
    const previous = calls[index - 1];
    if (previous && compareCalls(previous, call) >= 0) {
      throw new RangeError(`The call for lap ${call.lap} is out of lap order`);
    }
  }
  return lapsToSettledFinish(
    playerRace,
    {
      raceOf: ({ race }) => race,
      runLap: (before, finish) => runLap(before, balance, calls, finish),
    },
    balance,
  );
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
 * The race after its next lap, with the calls for it. The player's stops go into the race for the
 * lap, as a safety car may change them on it, and come back off their car after it.
 */
function runLap(
  playerRace: PlayerRace,
  balance: RaceBalance,
  calls: readonly RaceCall[],
  finish: FinishOptions | undefined,
): PlayerRace {
  const { playerDriverId, race } = playerRace;
  const lap = race.lapsCompleted + 1;
  const isCalled = calls.some((call) => call.lap === lap && call.safetyCarCalledOnLap === null);
  /* In force from the lap the safety car is called on to the one the call is for. */
  const safetyCarCall = calls.find(
    (call) =>
      call.safetyCarCalledOnLap !== null && call.safetyCarCalledOnLap <= lap && lap <= call.lap,
  );
  const waitsForPitEntry = safetyCarCall?.lap === lap && safetyCarCall.safetyCarCalledOnLap === lap;

  let beforeLap = withWeatherPlan(playerRace, balance);
  for (const call of calls) {
    if (call.lap !== lap || (call === safetyCarCall && waitsForPitEntry)) continue;
    beforeLap = { ...beforeLap, playerStops: stopsAfterCall(beforeLap, call, balance) };
  }
  const after = stepLap(raceWithPlayerStops(beforeLap), balance, {
    finish,
    calledDriverId: isCalled ? playerDriverId : undefined,
    safetyCarCall: safetyCarCall && {
      driverId: playerDriverId,
      stopsFromPitEntry: waitsForPitEntry
        ? stopsAfterCall(beforeLap, safetyCarCall, balance)
        : undefined,
    },
  });
  return playerRaceOf(after, playerDriverId);
}
