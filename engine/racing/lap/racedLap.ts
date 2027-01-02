import { floatAtDraw } from '../../shared';
import type { BattleBalance, RaceBalance } from '../balance';
import { type BattleLap, runBattleLap, type SafetyCarCall } from '../on-track/battles';
import {
  MOST_SPOTS_PER_CIRCUIT,
  type OvertakingSpot,
  overtakingSpotsOf,
  pitEntryAtOf,
} from '../on-track/overtakingSpots';
import { isRestartLap } from '../on-track/redFlag';
import { safetyCarAfterCall } from '../on-track/safetyCar';
import { settleTraffic } from '../on-track/traffic';
import {
  DRAWS_PER_CAR_LAP,
  firstBattleDraw,
  PACE_NOISE_DRAWS,
  PASS_DRAWS_PER_CAR_LAP,
} from '../raceDraws';
import { circuitLapValues, type CircuitLapValues } from '../strategy/tyres';
import { wetnessOnLap } from '../weather/weather';
import { firstRaceDraw } from '../weekendDraws';
import { blueFlagsBeforeCall, waveBlueFlags } from './blueFlags';
import { breaksDown } from './breakdowns';
import { completeLap, givePenalties } from './completeLap';
import { crashesOnLap, errorsOnLap } from './incidentRolls';
import { lapNoiseInSeconds } from './lapNoise';
import {
  clearLastStop,
  isStoppingOn,
  type LapOptions,
  type LapRun,
  startsNextLap,
  type WorkingCar,
  type WorkingRace,
} from './lapRun';
import { followingGapOf, nextLapWithoutNoiseInSeconds, overtakes, type PassRoll } from './passOdds';
import { changeLap, racedPitLossInSeconds } from './pitLoss';
import {
  redFlagAfterSafetyCar,
  redFlagCalledOn,
  redFlagCallOf,
  suspendIfStopping,
} from './redFlagLap';
import {
  prepareNextSafetyCarLap,
  retiringCrashesOf,
  safetyCarCalledOn,
  safetyCarCallOf,
} from './safetyCarLap';

/* Nearly every lap has none. */
const NO_CRASHES: ReturnType<typeof retiringCrashesOf> = [];

/* The cars of a lap as it starts: a run for each one running, in running order. */
interface StartedLap {
  readonly runs: readonly LapRun[];
  /* Running at the flag, which the winner took before they could start the lap. */
  readonly finishedBefore: readonly WorkingCar[];
  /* Retiring on the lap. Cars that crash out on it join them. */
  readonly newlyRetired: WorkingCar[];
  readonly retiredBefore: readonly WorkingCar[];
}

/**
 * Runs a whole lap raced from its start, on a working copy. A safety car or a red flag may come out on
 * it.
 */
export function advanceRacedLap(
  race: WorkingRace,
  balance: RaceBalance,
  options: LapOptions,
): void {
  const { circuit } = race;
  const lap = race.lapsCompleted + 1;
  const lapValues = circuitLapValues(circuit, balance.tyres);
  const started = startLap(race, lap, lapValues, balance, options);
  const { battles } = balance.overtaking;
  const spots = battles ? overtakingSpotsOf(circuit.id) : [];
  /* The cars on track, once traffic is settled, then the cars in the pits. */
  const settled =
    battles && spots.length > 0
      ? settleAtSpots(race, lap, started, { spots, battles, lapValues }, balance, options)
      : settleOverTheLap(race, lap, started.runs, balance);

  /* In finishing order. The sort is stable, so on a tie a car on track stays ahead of a pitting one. */
  const finishers = sortByFinish(settled);
  const { finishedBefore, newlyRetired, retiredBefore } = started;
  completeLap(race, { finishers, finishedBefore, newlyRetired, retiredBefore }, balance);
  givePenalties(race, spots, balance);
  if (race.safetyCar && !race.redFlag)
    prepareNextSafetyCarLap(race, race.safetyCar, balance, options);
  suspendIfStopping(race, balance, options);
}

/* Insertion sort: cars on track are in order already, which leaves only the pitting ones to move. */
function sortByFinish(runs: LapRun[]): LapRun[] {
  for (let index = 1; index < runs.length; index++) {
    const run = runs[index] as LapRun;
    let place = index;
    for (; place > 0; place--) {
      const ahead = runs[place - 1] as LapRun;
      if (ahead.finishInSeconds <= run.finishInSeconds) break;
      runs[place] = ahead;
    }
    runs[place] = run;
  }
  return runs;
}

/* Every car's lap before traffic: whether it breaks down, and otherwise its time in clean air. */
function startLap(
  race: WorkingRace,
  lap: number,
  lapValues: CircuitLapValues,
  balance: RaceBalance,
  { finish }: LapOptions,
): StartedLap {
  const conditions = {
    wetness: wetnessOnLap(race.weather, lap),
    isRestartLap: isRestartLap(race, lap),
  };
  const runs: LapRun[] = [];
  const finishedBefore: WorkingCar[] = [];
  const newlyRetired: WorkingCar[] = [];
  const retiredBefore: WorkingCar[] = [];
  for (const car of race.cars) {
    if (car.retiredOnLap !== null) {
      /* A car that crashed out keeps its spot times for the lap it crashed on only. */
      if (car.lastLapSpotTimesInSeconds) car.lastLapSpotTimesInSeconds = undefined;
      retiredBefore.push(car);
      continue;
    }
    clearLastStop(car);
    if (!startsNextLap(race, car, finish)) {
      finishedBefore.push(car);
      continue;
    }
    if (breaksDown(race, car, lap, lapValues.referenceLapInSeconds)) {
      newlyRetired.push(car);
      continue;
    }
    const lapWithoutNoiseInSeconds = nextLapWithoutNoiseInSeconds(
      car,
      lapValues,
      conditions,
      balance.tyres,
    );
    const noise = lapNoiseInSeconds(race, lap, car, lapValues.referenceLapInSeconds);
    const isPitting = isStoppingOn(car, lap);
    const pitLossInSeconds = isPitting ? racedPitLossInSeconds(race, lap, car, balance) : 0;
    const lapInSeconds = lapWithoutNoiseInSeconds + noise + pitLossInSeconds;
    const isOutLap = car.tyreAge === 0 && car.stopsMade.length > 0 && !conditions.isRestartLap;
    const run: LapRun = {
      car,
      startInSeconds: car.raceTimeInSeconds,
      cleanAirFinishInSeconds: car.raceTimeInSeconds + lapInSeconds,
      finishInSeconds: car.raceTimeInSeconds + lapInSeconds,
      pitting: isPitting,
      lapWithoutNoiseInSeconds,
      outLapLossInSeconds: isOutLap ? (balance.tyres.outLapLossInSeconds ?? 0) : 0,
      pitLossInSeconds,
      plannedStops: car.plannedStops,
      damage: car.damage,
      followingGapInSeconds: followingGapOf(race, lap, car, balance.overtaking),
    };
    runs.push(run);
  }
  return { runs, finishedBefore, newlyRetired, retiredBefore };
}

/* Settles traffic at each of the circuit's overtaking spots, with the lap's contacts and errors. */
function settleAtSpots(
  race: WorkingRace,
  lap: number,
  { runs, newlyRetired }: StartedLap,
  {
    spots,
    battles,
    lapValues,
  }: {
    readonly spots: readonly OvertakingSpot[];
    readonly battles: BattleBalance;
    readonly lapValues: CircuitLapValues;
  },
  balance: RaceBalance,
  options: LapOptions,
): LapRun[] {
  const { circuit, seed } = race;
  const carCount = race.cars.length;
  waveBlueFlags(race, lap, runs, lapValues, balance);
  const firstBattleDrawOfLap =
    firstBattleDraw(carCount, circuit.laps) + (lap - 1) * carCount * MOST_SPOTS_PER_CIRCUIT;
  const raceLap = (safetyCar?: SafetyCarCall<LapRun>) =>
    runBattleLap({
      safetyCar,
      runs,
      spots,
      overtaking: balance.overtaking,
      battles,
      rollOf: ({ car }, spotIndex) =>
        floatAtDraw(seed, firstBattleDrawOfLap + car.gridSlot * MOST_SPOTS_PER_CIRCUIT + spotIndex),
      crashes: race.crashesEnabled ? crashesOnLap(race, lap, balance, options) : undefined,
      errors: race.crashesEnabled ? errorsOnLap(race, lap, spots.length, balance) : undefined,
    });
  let battleLap = raceLap();
  const crashes =
    battleLap.incidents.length > 0 ? retiringCrashesOf(race, battleLap, spots) : NO_CRASHES;
  const called = safetyCarCalledOn(race, lap, { crashes, newlyRetired }, balance, options);
  const { finishers } = battleLap;
  const redFlag = redFlagCalledOn(race, lap, { crashes, finishers }, balance);
  const pitEntryAt = pitEntryAtOf(circuit.id);
  if (called || redFlag) {
    for (const run of runs) {
      if (run.damage !== run.car.damage) changeLap(run, run.car, race, lap, balance);
    }
  }
  /*
   * The red flag stands from the start when it is the earliest, or when one crash could bring out both.
   * After a safety car it takes over from it. Either way it is the lap again, with everything before the
   * first call just as it was.
   */
  if (redFlag && redFlag.calledAtInSeconds <= (called?.calledAtInSeconds ?? Infinity)) {
    battleLap = raceLap(redFlagCallOf(redFlag, pitEntryAt, balance));
    race.redFlag = redFlag;
    race.blueFlags = blueFlagsBeforeCall(race.blueFlags, lap, redFlag.calledAtInSeconds);
  } else if (called) {
    const safetyCarCall = safetyCarCallOf(race, called, pitEntryAt, balance, options);
    const laterCrash =
      redFlag && crashes.find((crash) => crash.happenedAtInSeconds === redFlag.calledAtInSeconds);
    const takingOver =
      laterCrash &&
      redFlagAfterSafetyCar(
        race,
        lap,
        laterCrash,
        safetyCarCall,
        { runs, raceLap, crashesOf: (raced) => retiringCrashesOf(race, raced, spots) },
        balance,
      );
    battleLap = raceLap(takingOver?.call ?? safetyCarCall);
    race.redFlag = takingOver?.redFlag;
    race.safetyCar = safetyCarAfterCall(
      called,
      battleLap.finishers.map(({ car, finishInSeconds }) => ({
        driverId: car.entry.driverId,
        pitEntryInSeconds: car.lastLapPitEntryInSeconds ?? finishInSeconds,
        finishInSeconds,
      })),
      {
        pitEntryAt,
        referenceLapInSeconds: lapValues.referenceLapInSeconds,
        raceLaps: circuit.laps,
      },
    );
    race.safetyCars = [...race.safetyCars, race.safetyCar];
    race.blueFlags = blueFlagsBeforeCall(race.blueFlags, lap, called.calledAtInSeconds);
  }
  for (const { car } of runs) {
    const spotTimes = battleLap.spotTimesInSeconds[car.gridSlot];
    if (spotTimes) car.lastLapSpotTimesInSeconds = spotTimes;
    const fightBack = battleLap.fightBacks[car.gridSlot];
    if (fightBack) car.fightBack = fightBack;
    /* Cleared rather than deleted: deleting a property slows the object down for good. */
    else if (car.fightBack) car.fightBack = undefined;
  }
  race.lastLapMoves = battleLap.moves;
  race.lastLapIncidents = battleLap.incidents;
  if (battleLap.incidents.length > 0) {
    retireCrashed(race, lap, battleLap, newlyRetired);
    for (const run of battleLap.finishers) {
      run.cleanAirFinishInSeconds += battleLap.lostTimesInSeconds.get(run.car.gridSlot) ?? 0;
    }
  }
  if (race.safetyCar || race.redFlag) {
    for (const run of battleLap.finishers) run.cleanAirFinishInSeconds = run.finishInSeconds;
  }
  return [...battleLap.finishers];
}

/* Retires the cars that crashed out on a lap, adding them to the others that retired on it. */
function retireCrashed(
  race: WorkingRace,
  lap: number,
  { crashed, incidents }: Pick<BattleLap<LapRun>, 'crashed' | 'incidents'>,
  newlyRetired: WorkingCar[],
): void {
  for (const run of crashed) {
    run.car.retiredOnLap = lap;
    const retiring = incidents.find(({ cars }) =>
      cars.some((car) => car.retired && car.driverId === run.car.entry.driverId),
    );
    run.car.retirementCause = retiring?.kind === 'error' ? 'error' : 'crash';
    run.car.fightBack = undefined;
    newlyRetired.push(run.car);
  }
  /* Cars that retire on the same lap keep the order they started it in. */
  newlyRetired.sort((a, b) => race.cars.indexOf(a) - race.cars.indexOf(b));
}

/* Settles traffic once over the whole lap, for a race without battles or a circuit without spots. */
function settleOverTheLap(
  race: WorkingRace,
  lap: number,
  runs: readonly LapRun[],
  balance: RaceBalance,
): LapRun[] {
  const { circuit, seed } = race;
  const carCount = race.cars.length;
  const firstPassDrawOfLap =
    firstRaceDraw(carCount) +
    carCount *
      (PACE_NOISE_DRAWS + circuit.laps * DRAWS_PER_CAR_LAP + (lap - 1) * PASS_DRAWS_PER_CAR_LAP);
  const passRollOf: PassRoll = ({ gridSlot }) => floatAtDraw(seed, firstPassDrawOfLap + gridSlot);
  const settled = settleTraffic(
    runs.filter((run) => !run.pitting),
    balance.overtaking.followingGapInSeconds,
    (run, ahead) => overtakes(run, ahead, balance.overtaking, passRollOf),
  );
  for (const run of runs) if (run.pitting) settled.push(run);
  return settled;
}
