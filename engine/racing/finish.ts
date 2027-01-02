/**
 * The end of a race: the winner takes the chequered flag, and every other car finishes on the lap it is
 * on then. A lap is run for the whole field at once, so a lap that a lapped car would start after the
 * flag comes up before the winner has taken it. The last laps are therefore run on a prediction of when
 * that is, and run again from where they began when it turns out wrong.
 *
 * A red flag is never called once the leader is on the last lap (see redFlag.ts), but one earlier in
 * the race makes the winner finish later. No car can have finished before the race stops for it, so
 * every car still running runs up to the stoppage, however far behind.
 */
import type { RaceBalance } from './balance';
import { lapInCleanAir } from './lap/cleanAirLap';
import { type FinishOptions, startsNextLap } from './lap/lapRun';
import type { RaceState } from './schema';
import { circuitLapValues } from './strategy/tyres';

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
      const { flagAtInSeconds, lastStoppageLap } = run;
      /* Only ever earlier, so that a safety car taken back never comes out again. */
      noSafetyCarFromInSeconds = Math.min(noSafetyCarFromInSeconds, flagAtInSeconds);
      const finish = { flagAtInSeconds, noSafetyCarFromInSeconds };
      const beforeStoppage = { flagAtInSeconds: Infinity, noSafetyCarFromInSeconds };
      run = runFrom((state) =>
        raceOf(state).lapsCompleted < lastStoppageLap ? beforeStoppage : finish,
      );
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
    /* The leader was still to start the last lap when the race stopped, so no car had finished by then. */
    const lastStoppageLap = atFlag.redFlags.at(-1)?.stoppedAfterLap ?? 0;
    const isSettled =
      starts.every(({ race, finish }) => {
        const actual = {
          flagAtInSeconds: race.lapsCompleted < lastStoppageLap ? Infinity : flagAtInSeconds,
        };
        return race.cars.every(
          (car) => startsNextLap(race, car, finish) === startsNextLap(race, car, actual),
        );
      }) && atFlag.safetyCars.every((safetyCar) => safetyCar.calledAtInSeconds < flagAtInSeconds);
    return { states, flagAtInSeconds, lastStoppageLap, isSettled };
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
  const lapValues = circuitLapValues(circuit, balance.tyres);
  let flagAtInSeconds = Infinity;
  for (const car of race.cars) {
    if (!startsNextLap(race, car)) continue;
    let ahead: Parameters<typeof lapInCleanAir>[1] = car;
    for (let lap = lapsCompleted + 1; lap <= circuit.laps; lap++) {
      ahead = lapInCleanAir(race, ahead, lap, lapValues, balance).carAfter;
    }
    flagAtInSeconds = Math.min(flagAtInSeconds, ahead.raceTimeInSeconds);
  }
  return flagAtInSeconds;
}
