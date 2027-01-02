/** The safety car in a race: the lap it is called on, and the laps run behind it. */
import { floatAtDraw } from '../../shared';
import type { RaceBalance } from '../balance';
import type { BattleLap, SafetyCarCall } from '../on-track/battles';
import { type OvertakingSpot, pitEntryAtOf } from '../on-track/overtakingSpots';
import type { RetiringCrash } from '../on-track/redFlag';
import {
  safetyCarBroughtOut,
  type SafetyCarCalled,
  type SafetyCarCause,
  safetyCarPitLossInSeconds,
  type SafetyCarRun,
  safetyCarUntilQueueCloses,
  settleSafetyCarLap,
  slowedFinishInSeconds,
} from '../on-track/safetyCar';
import { firstSafetyCarDrawOfLap } from '../raceDraws';
import type { SafetyCar } from '../schema';
import { circuitLapValues } from '../strategy/tyres';
import { breaksDown } from './breakdowns';
import { completeLap } from './completeLap';
import {
  clearLastStop,
  isStoppingOn,
  type LapOptions,
  type LapRun,
  startsNextLap,
  type WorkingCar,
  type WorkingRace,
} from './lapRun';
import { followingGapOf } from './passOdds';
import { extraStopInSeconds, pitLossOf } from './pitLoss';
import { damagePlansOf, stopsOfPlayerStayingOut, teamStopsOnLap } from './teamStops';

/** The incidents of a lap that retired a car, with when each happened. */
export function retiringCrashesOf(
  race: Pick<WorkingRace, 'cars'>,
  { incidents, spotTimesInSeconds }: Pick<BattleLap<LapRun>, 'incidents' | 'spotTimesInSeconds'>,
  spots: readonly OvertakingSpot[],
): readonly RetiringCrash[] {
  return incidents.flatMap((incident) => {
    const { at, cars } = incident;
    const [first] = cars;
    const carsRetired = cars.filter((car) => car.retired).length;
    if (!first || carsRetired === 0) return [];
    const gridSlot = race.cars.find(({ entry }) => entry.driverId === first.driverId)?.gridSlot;
    const spotIndex = spots.findIndex((spot) => spot.at === at);
    const spotTimeInSeconds =
      gridSlot === undefined ? undefined : spotTimesInSeconds.get(gridSlot)?.[spotIndex];
    if (spotTimeInSeconds === undefined) return [];
    const happenedAtInSeconds = spotTimeInSeconds - first.lostTimeInSeconds;
    return [{ happenedAtInSeconds, carsRetired, incident }];
  });
}

/**
 * The safety car the incidents of a lap bring out, if any: none that happen once the winner has taken
 * the flag.
 */
export function safetyCarCalledOn(
  race: WorkingRace,
  lap: number,
  {
    crashes,
    newlyRetired,
  }: {
    readonly crashes: readonly RetiringCrash[];
    readonly newlyRetired: readonly WorkingCar[];
  },
  { safetyCar: balance }: Pick<RaceBalance, 'safetyCar'>,
  { finish }: LapOptions,
): SafetyCarCalled | undefined {
  const { chanceAfterCrash, chanceAfterMechanicalFailure } = balance;
  const causes: SafetyCarCause[] = [];
  if (chanceAfterCrash > 0) {
    for (const { happenedAtInSeconds } of crashes) {
      causes.push({ happenedAtInSeconds, chance: chanceAfterCrash });
    }
  }
  if (chanceAfterMechanicalFailure > 0) {
    for (const { failedAtInSeconds } of newlyRetired) {
      if (failedAtInSeconds === undefined) continue;
      causes.push({
        happenedAtInSeconds: failedAtInSeconds,
        chance: chanceAfterMechanicalFailure,
      });
    }
  }
  const inRace = finish
    ? causes.filter((cause) => cause.happenedAtInSeconds < finish.noSafetyCarFromInSeconds)
    : causes;
  /* Nearly every lap ends here, which keeps races fast. */
  if (inRace.length === 0) return undefined;
  const { seed, circuit, cars } = race;
  const firstDraw = firstSafetyCarDrawOfLap(cars.length, circuit.laps, lap);
  return safetyCarBroughtOut(
    inRace,
    {
      call: floatAtDraw(seed, firstDraw),
      laps: [floatAtDraw(seed, firstDraw + 1), floatAtDraw(seed, firstDraw + 2)],
    },
    { lap, raceLaps: circuit.laps },
    balance,
  );
}

/** The safety car as the lap it is called on needs it: a car yet to reach the pit entry may box. */
export function safetyCarCallOf(
  race: WorkingRace,
  { calledOnLap, calledAtInSeconds }: SafetyCarCalled,
  pitEntryAt: number,
  balance: RaceBalance,
  { calledDriverId, safetyCarCall }: LapOptions,
): SafetyCarCall<LapRun> {
  const stopsOf = teamStopsOnLap(race, { calledOnLap }, calledOnLap, balance);
  /* When a car that stays out puts damage done earlier on the lap right, if it does. */
  const repairStopsOf = ({ car, damage }: LapRun) =>
    damage && damage !== car.damage
      ? (damagePlansOf(race, calledOnLap, car, damage, balance)?.stayingOut ?? null)
      : null;
  return {
    calledAtInSeconds,
    yellowLapMultiplier: balance.safetyCar.yellowLapMultiplier,
    pitEntryAt,
    onPitEntry: (run, reachedInSeconds) => {
      const { car } = run;
      const { driverId } = car.entry;
      car.lastLapPitEntryInSeconds = reachedInSeconds;
      if (reachedInSeconds <= calledAtInSeconds) return;
      if (driverId === safetyCarCall?.driverId) {
        run.plannedStops = safetyCarCall.stopsFromPitEntry ?? car.plannedStops;
        if (!isStoppingOn(run, calledOnLap)) {
          run.plannedStops = stopsOfPlayerStayingOut(
            race,
            calledOnLap,
            run,
            {
              stayingOut: repairStopsOf(run),
              wouldBox: run.damage !== car.damage && stopsOf(car, run.damage) !== null,
            },
            balance,
          );
        }
      } else if (driverId !== calledDriverId) {
        /* In place of what the team did about damage from the same lap, not knowing of the call. */
        run.plannedStops = stopsOf(car, run.damage) ?? repairStopsOf(run) ?? car.plannedStops;
      }
      run.pitting = isStoppingOn(run, calledOnLap);
      run.pitLossInSeconds = run.pitting
        ? pitLossOf(race, { calledAtInSeconds }, run, calledOnLap, balance)
        : 0;
    },
  };
}

/*
 * How far behind the car ahead a car queues on a lap: the queue gap with the noise, and the roll, of
 * a held-up car's following gap, which no car takes on a lap run behind the safety car.
 */
function queueGapOf(
  race: WorkingRace,
  lap: number,
  car: WorkingCar,
  { queueGapInSeconds }: RaceBalance['safetyCar'],
): number {
  return followingGapOf(race, lap, car, { followingGapInSeconds: queueGapInSeconds });
}

/**
 * Every car as a lap that nobody races starts, behind the safety car or on the way to a stoppage: the
 * ones that run it, in running order, and the others as `completeLap` takes them. Fight-backs are over.
 */
export function startNeutralisedLap(
  race: WorkingRace,
  lap: number,
  referenceLapInSeconds: number,
  finish: LapOptions['finish'],
): Omit<Parameters<typeof completeLap>[1], 'finishers'> & {
  readonly running: readonly WorkingCar[];
} {
  const running: WorkingCar[] = [];
  const finishedBefore: WorkingCar[] = [];
  const newlyRetired: WorkingCar[] = [];
  const retiredBefore: WorkingCar[] = [];
  for (const car of race.cars) {
    if (car.lastLapSpotTimesInSeconds) car.lastLapSpotTimesInSeconds = undefined;
    clearLastStop(car);
    if (car.fightBack) car.fightBack = undefined;
    if (car.retiredOnLap !== null) retiredBefore.push(car);
    else if (!startsNextLap(race, car, finish)) finishedBefore.push(car);
    else if (breaksDown(race, car, lap, referenceLapInSeconds)) newlyRetired.push(car);
    else running.push(car);
  }
  return { running, finishedBefore, newlyRetired, retiredBefore };
}

/** Runs a whole lap with the safety car out, on a working copy. */
export function advanceSafetyCarLap(
  race: WorkingRace,
  safetyCar: SafetyCar,
  balance: RaceBalance,
  options: LapOptions,
): void {
  const { circuit } = race;
  const lap = race.lapsCompleted + 1;
  const { referenceLapInSeconds } = circuitLapValues(circuit, balance.tyres);
  const pitEntryAt = pitEntryAtOf(circuit.id);
  const isQueueing = lap >= safetyCar.joinsOnLap;
  const runs: (LapRun & SafetyCarRun)[] = [];
  const { running, ...others } = startNeutralisedLap(
    race,
    lap,
    referenceLapInSeconds,
    options.finish,
  );
  for (const car of running) {
    /* By the time cars queue, each has reached the pit entry since the call. */
    if (!isQueueing) {
      const startInSeconds = car.raceTimeInSeconds;
      car.lastLapPitEntryInSeconds = slowedFinishInSeconds(
        { startInSeconds, finishInSeconds: startInSeconds + referenceLapInSeconds * pitEntryAt },
        safetyCar.calledAtInSeconds,
        balance.safetyCar.yellowLapMultiplier,
      );
    }
    const pitting = isStoppingOn(car, lap);
    const { damage } = car;
    runs.push({
      car,
      startInSeconds: car.raceTimeInSeconds,
      cleanAirFinishInSeconds: car.raceTimeInSeconds,
      finishInSeconds: car.raceTimeInSeconds,
      lapWithoutNoiseInSeconds: referenceLapInSeconds,
      pitting,
      outLapLossInSeconds: 0,
      pitLossInSeconds: pitting ? pitLossOf(race, safetyCar, { car, damage }, lap, balance) : 0,
      queueGapInSeconds: queueGapOf(race, lap, car, balance.safetyCar),
      plannedStops: car.plannedStops,
      damage,
    });
  }
  const finishers = settleSafetyCarLap(
    runs,
    { lap, safetyCar },
    referenceLapInSeconds,
    balance.safetyCar,
  );
  /* Nobody is held up behind the safety car: the lap is what it is. */
  for (const run of finishers) run.cleanAirFinishInSeconds = run.finishInSeconds;
  completeLap(race, { finishers, ...others }, balance);
  prepareNextSafetyCarLap(race, safetyCar, balance, options);
  /* The field closes up, so lapped cars get their laps back. */
  if (race.blueFlags.length > 0) race.blueFlags = [];
  race.lastLapMoves = [];
  race.lastLapIncidents = [];
}

/** What a lap with the safety car out leaves for the next: the teams' stops, and whether it stays on. */
export function prepareNextSafetyCarLap(
  race: WorkingRace,
  safetyCar: SafetyCar,
  balance: RaceBalance,
  options: LapOptions,
): void {
  planStopsOnNextLap(race, safetyCar, balance, options);
  const { circuit, lapsCompleted } = race;
  if (lapsCompleted !== safetyCar.lastLap - 1) return;
  const runs = race.cars
    .filter((car) => startsNextLap(race, car))
    .map((car) => ({
      startInSeconds: car.raceTimeInSeconds,
      finishInSeconds: car.raceTimeInSeconds,
      pitLossInSeconds: isStoppingOn(car, lapsCompleted + 1)
        ? safetyCarPitLossInSeconds(circuit, balance.safetyCar) +
          extraStopInSeconds(race, lapsCompleted + 1, car, balance)
        : 0,
      queueGapInSeconds: queueGapOf(race, lapsCompleted + 1, car, balance.safetyCar),
    }));
  const { referenceLapInSeconds } = circuitLapValues(circuit, balance.tyres);
  const staying = safetyCarUntilQueueCloses(
    safetyCar,
    runs,
    { lapsCompleted, raceLaps: circuit.laps, referenceLapInSeconds },
    balance.safetyCar,
  );
  if (staying === safetyCar) return;
  race.safetyCar = staying;
  race.safetyCars = [...race.safetyCars.slice(0, -1), staying];
}

/*
 * The teams whose cars first reach the pit entry after the call on the next lap weigh a stop on it,
 * before it is run.
 */
function planStopsOnNextLap(
  race: WorkingRace,
  safetyCar: SafetyCar,
  balance: RaceBalance,
  { safetyCarCall }: LapOptions,
): void {
  const { firstPitEntryLaps } = safetyCar;
  const nextLap = race.lapsCompleted + 1;
  if (!Object.values(firstPitEntryLaps).includes(nextLap)) return;
  const stopsOf = teamStopsOnLap(race, safetyCar, nextLap, balance);
  for (const car of race.cars) {
    const { driverId } = car.entry;
    if (!startsNextLap(race, car) || driverId === safetyCarCall?.driverId) continue;
    if (firstPitEntryLaps[driverId] !== nextLap) continue;
    const stops = stopsOf(car, car.damage);
    if (!stops) continue;
    car.stopsBeforeSafetyCar = car.plannedStops;
    car.plannedStops = stops;
  }
}
