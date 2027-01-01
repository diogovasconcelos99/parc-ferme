/**
 * The end of a race: the winner takes the chequered flag, and every other car finishes on the lap it is
 * on then. A lap is run for the whole field at once, so a lap that a lapped car would start after the
 * flag comes up before the winner has taken it. The last laps are therefore run on a prediction of when
 * that is, and run again from where they began when it turns out wrong.
 */
import type { RaceBalance } from './balance';
import { lapNoiseInSeconds } from './lap/lapNoise';
import { type FinishOptions, isStoppingOn, startsNextLap } from './lap/lapRun';
import { nextLapWithoutNoiseInSeconds } from './lap/passOdds';
import { racedPitLossInSeconds } from './lap/pitLoss';
import type { CarState, RaceState } from './schema';
import { circuitLapValues } from './strategy/tyres';
import { wetnessOnLap } from './weather/weather';

/**
 * How much further ahead than it takes to lap a car the finish counts as near, in laps: what happens
 * late on a slow lap can still come after the flag.
 */
const LAPS_OF_MARGIN = 1.5;

/* Settling takes a second run at most in nearly every race. This only keeps a race from never ending. */
const MOST_RUNS = 10;

/** Whether the race is over: the leaders have run every lap. */
export function isRaceFinished(race: Pick<RaceState, 'lapsCompleted' | 'circuit'>): boolean {
  return race.lapsCompleted >= race.circuit.laps;
}

/**
 * Whether the winner's flag could change the next lap: whether the last running car is far enough
 * behind for some of it to come after the flag. No lap before the first such one depends on when that is.
 */
export function isFinishNear(race: RaceState, { tyres }: Pick<RaceBalance, 'tyres'>): boolean {
  const [leader] = race.cars;
  const last = race.cars.findLast((car) => car.retiredOnLap === null);
  if (!leader || !last) return false;
  const lapsLeft = race.circuit.laps - race.lapsCompleted;
  const { referenceLapInSeconds } = circuitLapValues(race.circuit, tyres);
  return (
    last.raceTimeInSeconds - leader.raceTimeInSeconds >=
    (lapsLeft - LAPS_OF_MARGIN) * referenceLapInSeconds
  );
}

/**
 * The states of a race after each lap from `start` to the flag, the finish settled. `runLap` runs one
 * lap, and `raceOf` gives the race in a state, as the player's race holds more than that.
 */
export function lapsToSettledFinish<State>(
  start: State,
  {
    raceOf,
    runLap,
  }: {
    readonly raceOf: (state: State) => RaceState;
    readonly runLap: (state: State, finish?: FinishOptions) => State;
  },
  balance: RaceBalance,
): State[] {
  const laps: State[] = [];
  let current = start;
  while (!isRaceFinished(raceOf(current)) && !isFinishNear(raceOf(current), balance)) {
    current = runLap(current);
    laps.push(current);
  }
  const lastLaps = runLastLaps((state) => ({
    flagAtInSeconds: predictedFlagInSeconds(raceOf(state), balance),
    noSafetyCarFromInSeconds: Infinity,
  }));
  return [...laps, ...lastLaps];

  function runLastLaps(finishOf: (state: State) => FinishOptions): State[] {
    let run = runFrom(finishOf);
    let noSafetyCarFromInSeconds = Infinity;
    for (let runs = 1; runs < MOST_RUNS && !run.isSettled; runs++) {
      const { flagAtInSeconds } = run;
      /* Only ever earlier, so that a safety car taken back never comes out again. */
      noSafetyCarFromInSeconds = Math.min(noSafetyCarFromInSeconds, flagAtInSeconds);
      const finish = { flagAtInSeconds, noSafetyCarFromInSeconds };
      run = runFrom(() => finish);
    }
    return run.states;
  }

  function runFrom(finishOf: (state: State) => FinishOptions) {
    const states: State[] = [];
    const starts: { readonly race: RaceState; readonly finish: FinishOptions }[] = [];
    let state = current;
    while (!isRaceFinished(raceOf(state))) {
      const finish = finishOf(state);
      starts.push({ race: raceOf(state), finish });
      state = runLap(state, finish);
      states.push(state);
    }
    const atFlag = raceOf(state);
    const flagAtInSeconds = flagInSeconds(atFlag);
    const isSettled =
      starts.every(({ race, finish }) =>
        race.cars.every(
          (car) =>
            startsNextLap(race, car, finish) === startsNextLap(race, car, { flagAtInSeconds }),
        ),
      ) && atFlag.safetyCars.every((safetyCar) => safetyCar.calledAtInSeconds < flagAtInSeconds);
    return { states, flagAtInSeconds, isSettled };
  }
}

/* When the winner took the flag, in seconds. Never, when no car ran every lap. */
function flagInSeconds({ cars, circuit }: RaceState): number {
  const [winner] = cars;
  return winner?.lapsCompleted === circuit.laps ? winner.raceTimeInSeconds : Infinity;
}

/**
 * When the winner will take the flag, in seconds, as far as anyone can tell before the next lap: the
 * first car there if they all race to it in clean air, with the stops they plan.
 */
export function predictedFlagInSeconds(race: RaceState, balance: RaceBalance): number {
  const { circuit, lapsCompleted } = race;
  let flagAtInSeconds = Infinity;
  for (const car of race.cars) {
    if (!startsNextLap(race, car)) continue;
    let ahead = car;
    for (let lap = lapsCompleted + 1; lap <= circuit.laps; lap++) {
      ahead = afterLapInCleanAir(race, ahead, lap, balance);
    }
    flagAtInSeconds = Math.min(flagAtInSeconds, ahead.raceTimeInSeconds);
  }
  return flagAtInSeconds;
}

/** A car after a lap with nobody in its way, its lap noise and any stop planned on it included. */
function afterLapInCleanAir(
  race: RaceState,
  car: CarState,
  lap: number,
  balance: RaceBalance,
): CarState {
  const lapValues = circuitLapValues(race.circuit, balance.tyres);
  const [stop, ...laterStops] = car.plannedStops;
  const isPitting = stop !== undefined && isStoppingOn(car, lap);
  return {
    ...car,
    raceTimeInSeconds:
      car.raceTimeInSeconds +
      nextLapWithoutNoiseInSeconds(car, lapValues, wetnessOnLap(race.weather, lap), balance.tyres) +
      lapNoiseInSeconds(race, lap, car, lapValues.referenceLapInSeconds) +
      (isPitting ? racedPitLossInSeconds(race, lap, car, balance) : 0),
    tyreAge: isPitting ? 0 : car.tyreAge + 1,
    stopsMade: isPitting ? [...car.stopsMade, stop] : car.stopsMade,
    plannedStops: isPitting ? laterStops : car.plannedStops,
  };
}
