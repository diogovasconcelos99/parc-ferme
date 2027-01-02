/**
 * A red flag in a race: the lap it is called on, the laps run until the race stops, and the suspension,
 * when every car's tyres, damage and plan for the rest of the race change.
 */
import { floatAtDraw } from '../../shared';
import type { RaceBalance } from '../balance';
import type { BattleLap, SafetyCarCall } from '../on-track/battles';
import { damageAfterSuspension } from '../on-track/damage';
import { pitEntryAtOf } from '../on-track/overtakingSpots';
import {
  type LeaderProgress,
  leavesLapsAfter,
  redFlagBroughtOut,
  type RetiringCrash,
  slowsFromInSeconds,
} from '../on-track/redFlag';
import { slowedFinishInSeconds } from '../on-track/safetyCar';
import { firstRedFlagDrawOfLap, firstRestartDrawOf } from '../raceDraws';
import type { MadeStop, PlannedStop, RedFlagCalled } from '../schema';
import { type RestartPlan, restartPlanner } from '../strategy/restartPlan';
import { circuitLapValues, compoundsUsed, currentCompound } from '../strategy/tyres';
import { forecastOf } from '../weather/forecast';
import { completeLap } from './completeLap';
import {
  isStoppingOn,
  type LapOptions,
  type LapRun,
  startsNextLap,
  type WorkingCar,
  type WorkingRace,
} from './lapRun';
import { pitLossOf } from './pitLoss';
import { startNeutralisedLap } from './safetyCarLap';

/**
 * The red flag the crashes of a lap bring out, if any. It needs no check against the winner's flag, as
 * none comes out once the leader is on the last lap.
 */
export function redFlagCalledOn(
  race: WorkingRace,
  lap: number,
  {
    crashes,
    finishers,
  }: {
    readonly crashes: readonly RetiringCrash[];
    readonly finishers: BattleLap<LapRun>['finishers'];
  },
  { redFlags: balance, tyres }: Pick<RaceBalance, 'redFlags' | 'tyres'>,
): RedFlagCalled | undefined {
  /* Nearly every lap ends here, which keeps races fast. */
  if (crashes.length === 0 || finishers.length === 0) return undefined;
  const { seed, circuit, cars } = race;
  return redFlagBroughtOut(
    crashes,
    floatAtDraw(seed, firstRedFlagDrawOfLap(cars.length, circuit.laps, lap)),
    leaderProgressOf(race, lap, finishers, { tyres }),
    balance,
  );
}

function leaderProgressOf(
  { circuit }: WorkingRace,
  lap: number,
  finishers: readonly LapRun[],
  { tyres }: Pick<RaceBalance, 'tyres'>,
): LeaderProgress {
  return {
    lap,
    leaderFinishInSeconds: Math.min(...finishers.map(({ finishInSeconds }) => finishInSeconds)),
    referenceLapInSeconds: circuitLapValues(circuit, tyres).referenceLapInSeconds,
    raceLaps: circuit.laps,
  };
}

/**
 * The call of a safety car that a red flag takes over from, with the red flag, for a crash later on
 * the same lap. `crash` is as it was with the lap raced to the end, so the lap is run once behind the
 * safety car to see when it happens at the yellow flag pace. Undefined when the leader is on the last
 * lap by then: the safety car stays out, and the crash never happens, like any after the call.
 */
export function redFlagAfterSafetyCar(
  race: WorkingRace,
  lap: number,
  { incident }: RetiringCrash,
  safetyCarCall: SafetyCarCall<LapRun>,
  {
    runs,
    raceLap,
    crashesOf,
  }: {
    readonly runs: readonly LapRun[];
    readonly raceLap: (call: SafetyCarCall<LapRun>) => BattleLap<LapRun>;
    readonly crashesOf: (battleLap: BattleLap<LapRun>) => readonly RetiringCrash[];
  },
  balance: RaceBalance,
): { readonly redFlag: RedFlagCalled; readonly call: SafetyCarCall<LapRun> } | undefined {
  const call = { ...safetyCarCall, laterCrash: incident };
  const runsBefore = runs.map((run) => ({ ...run }));
  const battleLap = raceLap(call);
  const crash = crashesOf(battleLap).find(
    (other) =>
      other.incident.at === incident.at &&
      other.incident.cars[0]?.driverId === incident.cars[0]?.driverId,
  );
  const canStop =
    crash !== undefined &&
    battleLap.finishers.length > 0 &&
    leavesLapsAfter(
      crash.happenedAtInSeconds,
      leaderProgressOf(race, lap, battleLap.finishers, balance),
    );
  /* Running the lap changes the runs: the next time starts from where this one did. */
  for (const [index, run] of runs.entries()) Object.assign(run, runsBefore[index]);
  if (!canStop) return undefined;
  const redFlag = {
    calledOnLap: lap,
    calledAtInSeconds: Math.max(crash.happenedAtInSeconds, safetyCarCall.calledAtInSeconds),
  };
  const { onPitEntry } = redFlagCallOf(redFlag, safetyCarCall.pitEntryAt, balance);
  return {
    redFlag,
    call: {
      ...call,
      onPitEntry: (run, reachedInSeconds) => {
        safetyCarCall.onPitEntry(run, reachedInSeconds);
        onPitEntry(run, reachedInSeconds);
      },
    },
  };
}

/**
 * The red flag as the lap it is called on needs it: the cars slow as for a safety car, but one yet to
 * reach the pit entry makes no stop.
 */
export function redFlagCallOf(
  { calledOnLap, calledAtInSeconds }: RedFlagCalled,
  pitEntryAt: number,
  { safetyCar: { yellowLapMultiplier } }: Pick<RaceBalance, 'safetyCar'>,
): SafetyCarCall<LapRun> {
  return {
    calledAtInSeconds,
    yellowLapMultiplier,
    pitEntryAt,
    onPitEntry: (run, reachedInSeconds) => {
      if (reachedInSeconds <= calledAtInSeconds) return;
      run.plannedStops = stopsAfter(run.plannedStops, calledOnLap);
      run.pitting = false;
      run.pitLossInSeconds = 0;
    },
  };
}

/**
 * Runs a lap between the one of the crash and the stoppage, on a working copy: the leader had started it
 * before a car well behind crashed. The gaps hold, and only a car at the pit entry before
 * the crash stops.
 */
export function advanceRedFlagLap(
  race: WorkingRace,
  redFlag: RedFlagCalled,
  balance: RaceBalance,
  { finish }: LapOptions,
): void {
  const { circuit } = race;
  const slowFromInSeconds = slowsFromInSeconds(race, redFlag);
  const lap = race.lapsCompleted + 1;
  const { referenceLapInSeconds } = circuitLapValues(circuit, balance.tyres);
  const pitEntryAt = pitEntryAtOf(circuit.id);
  const { running, ...others } = startNeutralisedLap(race, lap, referenceLapInSeconds, finish);
  const runs = running.map((car): LapRun => {
    const { raceTimeInSeconds: startInSeconds, damage } = car;
    const timeAt = (share: number) =>
      slowedFinishInSeconds(
        { startInSeconds, finishInSeconds: startInSeconds + referenceLapInSeconds * share },
        slowFromInSeconds,
        balance.safetyCar.yellowLapMultiplier,
      );
    car.lastLapPitEntryInSeconds = timeAt(pitEntryAt);
    const pitting =
      isStoppingOn(car, lap) && car.lastLapPitEntryInSeconds <= redFlag.calledAtInSeconds;
    const pitLossInSeconds = pitting
      ? pitLossOf(race, { calledAtInSeconds: slowFromInSeconds }, { car, damage }, lap, balance)
      : 0;
    const finishInSeconds = timeAt(1) + pitLossInSeconds;
    return {
      car,
      startInSeconds,
      /* Nobody is held up: the lap is what it is. */
      cleanAirFinishInSeconds: finishInSeconds,
      finishInSeconds,
      lapWithoutNoiseInSeconds: referenceLapInSeconds,
      pitting,
      outLapLossInSeconds: 0,
      pitLossInSeconds,
      plannedStops: pitting ? car.plannedStops : stopsAfter(car.plannedStops, lap),
      damage,
    };
  });
  const finishers = runs.sort((a, b) => a.finishInSeconds - b.finishInSeconds);
  completeLap(race, { finishers, ...others }, balance);
  if (race.blueFlags.length > 0) race.blueFlags = [];
  race.lastLapMoves = [];
  race.lastLapIncidents = [];
  suspendIfStopping(race, balance);
}

/**
 * Suspends the race at the end of a lap with a red flag called, when it is the one the leader was on at
 * the time of the crash. The cars are in the pit lane in the order they arrived, and start again in it,
 * lined up from the moment the last of them was in, so no race time goes backwards. Lapped cars have
 * their laps back.
 *
 * A pending penalty stays, as this is no pit stop.
 */
export function suspendIfStopping(race: WorkingRace, balance: RaceBalance): void {
  const { redFlag, lapsCompleted: lap } = race;
  if (!redFlag) return;
  const queue = race.cars.filter((car) => startsNextLap(race, car));
  const [leader] = queue;
  if (leader && leader.raceTimeInSeconds <= redFlag.calledAtInSeconds) return;

  const arrivalTimesInSeconds = Object.fromEntries(
    queue.map(({ entry, raceTimeInSeconds }) => [entry.driverId, raceTimeInSeconds]),
  );
  const restartsAtInSeconds = queue.at(-1)?.raceTimeInSeconds ?? redFlag.calledAtInSeconds;
  race.redFlags = [
    ...race.redFlags,
    { ...redFlag, stoppedAfterLap: lap, arrivalTimesInSeconds, restartsAtInSeconds },
  ];
  race.redFlag = undefined;
  if (race.blueFlags.length > 0) race.blueFlags = [];
  endSafetyCar(race, lap);

  const planOf = restartPlansOf(race, lap, balance);
  for (const [place, car] of queue.entries()) {
    /* Every car follows its team's plan, the player's too. A choice of theirs would replace it here. */
    applyRestartPlan(car, lap, planOf(car));
    car.damage = damageAfterSuspension(car.damage);
    car.raceTimeInSeconds = restartsAtInSeconds + place * balance.start.gapInSecondsPerGridSlot;
    /* Cleared rather than deleted: deleting a property slows the object down for good. */
    if (car.fightBack) car.fightBack = undefined;
    if (car.stopForPenalty) car.stopForPenalty = undefined;
  }
}

/* A safety car the red flag took over from goes in as the race stops: nobody boxes under it after that. */
function endSafetyCar(race: WorkingRace, lap: number): void {
  const { safetyCar } = race;
  if (!safetyCar) return;
  const firstPitEntryLaps = Object.fromEntries(
    Object.entries(safetyCar.firstPitEntryLaps).filter(([, entryLap]) => entryLap <= lap),
  );
  race.safetyCar = { ...safetyCar, lastLap: lap, firstPitEntryLaps };
  race.safetyCars = [...race.safetyCars.slice(0, -1), race.safetyCar];
}

/* How each car's team plans the race from the restart. */
function restartPlansOf(
  race: WorkingRace,
  lap: number,
  balance: RaceBalance,
): (car: WorkingCar) => RestartPlan {
  const { circuit, seed } = race;
  const planner = restartPlanner(
    { circuit, seed, forecast: forecastOf(race.weather) },
    lap + 1,
    balance,
  );
  return (car) => {
    const { entry, startingCompound, stopsMade, tyreAge } = car;
    const compound = currentCompound(car);
    if (compound === null) throw new RangeError(`${entry.driverId} has no starting tyre`);
    return planner(
      {
        tyresOn: { compound, tyreAge },
        usedCompounds: compoundsUsed({
          startingCompound,
          stopsMade: withoutStopOn(stopsMade, lap),
        }),
      },
      firstRestartDrawOf(race, lap, car),
    );
  };
}

/*
 * Puts a car on its plan. One that boxed as the lap ended keeps that pit stop, but the set it changes
 * again takes the place of the one fitted there, which it never raced on.
 */
function applyRestartPlan(car: WorkingCar, lap: number, { newCompound, stops }: RestartPlan): void {
  car.plannedStops = stops;
  if (newCompound === null) return;
  const earlierStops = withoutStopOn(car.stopsMade, lap);
  const hasBoxed = earlierStops.length < car.stopsMade.length;
  car.stopsMade = [
    ...earlierStops,
    hasBoxed
      ? { lap, compound: newCompound }
      : { lap, compound: newCompound, duringSuspension: true },
  ];
  car.tyreAge = 0;
}

function withoutStopOn(stopsMade: readonly MadeStop[], lap: number): readonly MadeStop[] {
  return stopsMade.filter((stop) => stop.lap !== lap);
}

function stopsAfter(stops: readonly PlannedStop[], lap: number): readonly PlannedStop[] {
  return stops.filter((stop) => stop.lap > lap);
}
