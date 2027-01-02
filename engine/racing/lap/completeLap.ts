/** What a lap leaves behind as it ends: each car's time, tyres and stops, the fastest lap and penalties. */
import { floatAtDraw } from '../../shared';
import type { RaceBalance } from '../balance';
import { damageAfterStop } from '../on-track/damage';
import type { OvertakingSpot } from '../on-track/overtakingSpots';
import {
  penaltiesAfterStop,
  penaltyForContact,
  pendingPenaltyInSeconds,
} from '../on-track/penalties';
import { slowsFromInSeconds } from '../on-track/redFlag';
import { isSlowedBySafetyCar } from '../on-track/safetyCar';
import { blameDrawOf } from '../raceDraws';
import { stopsWithNextBroughtForward } from '../strategy/strategyOptions';
import { currentCompound } from '../strategy/tyres';
import { forecastOf } from '../weather/forecast';
import type { LapRun, WorkingCar, WorkingRace } from './lapRun';
import { extraStopInSeconds } from './pitLoss';

/**
 * Moves the race on by a lap its finishers have run, given in finishing order. The cars that had
 * finished their race before it come after them, the order they are classified in.
 */
export function completeLap(
  race: WorkingRace,
  {
    finishers,
    finishedBefore,
    newlyRetired,
    retiredBefore,
  }: {
    readonly finishers: readonly LapRun[];
    readonly finishedBefore: readonly WorkingCar[];
    readonly newlyRetired: readonly WorkingCar[];
    readonly retiredBefore: readonly WorkingCar[];
  },
  balance: Pick<RaceBalance, 'damage'>,
): void {
  const { safetyCar, redFlag, circuit } = race;
  const lap = race.lapsCompleted + 1;
  for (const run of finishers) {
    const { car, finishInSeconds, pitting: isPitting } = run;
    const isSlowed =
      (safetyCar && isSlowedBySafetyCar(safetyCar, { lap, endedAtInSeconds: finishInSeconds })) ||
      (redFlag && finishInSeconds > slowsFromInSeconds(race, redFlag));
    if (!isSlowed) recordIfFastest(race, run, lap);
    car.cleanAirLastLapInSeconds = run.cleanAirFinishInSeconds - run.startInSeconds;
    car.lapsCompleted = lap;
    car.raceTimeInSeconds = finishInSeconds;
    const stop = isPitting ? run.plannedStops[0] : undefined;
    car.damage = run.damage;
    if (stop) {
      car.stopsMade = [...car.stopsMade, stop];
      car.plannedStops = run.plannedStops.slice(1);
      car.tyreAge = 0;
      const extraInSeconds = extraStopInSeconds(race, lap, car, balance);
      if (extraInSeconds > 0) car.lastLapExtraStopInSeconds = extraInSeconds;
      car.damage = damageAfterStop(car.damage, circuit.laps - lap, balance.damage);
      race.penalties = penaltiesAfterStop(race.penalties, car.entry.driverId, lap);
      if (car.stopForPenalty !== undefined) car.stopForPenalty = undefined;
    } else {
      car.plannedStops = run.plannedStops;
      car.tyreAge += 1;
    }
  }
  race.cars = [
    ...finishers.map((run) => run.car),
    ...finishedBefore,
    ...newlyRetired,
    ...retiredBefore,
  ];
  race.lapsCompleted = lap;
}

/*
 * Keeps a completed lap that is the race's fastest so far. Times are compared to the thousandth, and
 * one only equalled stays with whoever completed it first.
 */
function recordIfFastest(
  race: WorkingRace,
  { car, startInSeconds, finishInSeconds }: LapRun,
  lap: number,
): void {
  const lapTimeInSeconds = Math.round((finishInSeconds - startInSeconds) * 1000) / 1000;
  const { fastestLap } = race;
  if (
    fastestLap &&
    (lapTimeInSeconds > fastestLap.lapTimeInSeconds ||
      (lapTimeInSeconds === fastestLap.lapTimeInSeconds &&
        finishInSeconds >= fastestLap.completedAtInSeconds))
  ) {
    return;
  }
  race.fastestLap = {
    driverId: car.entry.driverId,
    lap,
    lapTimeInSeconds,
    completedAtInSeconds: finishInSeconds,
  };
}

/**
 * Gives the penalties for the contacts of the lap just completed, to cars still running. Their teams
 * bring the next stop forward to serve them, unless the safety car is out, when the plan stays, or the
 * race is to stop, when they plan again.
 */
export function givePenalties(
  race: WorkingRace,
  spots: readonly OvertakingSpot[],
  balance: RaceBalance,
): void {
  const { lastLapIncidents = [], lapsCompleted: lap, seed, circuit } = race;
  /* Contact is rare: nearly every lap ends here. */
  if (lastLapIncidents.length === 0) return;
  const carOf = (driverId: string | undefined) =>
    race.cars.find(({ entry }) => entry.driverId === driverId);
  for (const { kind, at, cars } of lastLapIncidents) {
    const attacker = carOf(cars[0]?.driverId);
    if (kind !== 'contact' || !attacker) continue;
    const spotIndex = spots.findIndex((spot) => spot.at === at);
    const roll = floatAtDraw(seed, blameDrawOf(race, lap, attacker, spotIndex));
    const penalty = penaltyForContact({ cars, lap }, roll, balance.penalties);
    const carAtFault = penalty && carOf(penalty.driverId);
    /* It may have retired later on the lap. */
    if (!carAtFault || carAtFault.retiredOnLap !== null) continue;
    /* A team that already has one to serve has brought its stop forward for it. */
    const isFirstToServe = pendingPenaltyInSeconds(race.penalties, penalty.driverId) === 0;
    race.penalties = [...race.penalties, penalty];
    const compound = currentCompound(carAtFault);
    if (race.safetyCar || race.redFlag || !isFirstToServe || compound === null) continue;
    const { tyreAge, plannedStops } = carAtFault;
    const earlierStops = stopsWithNextBroughtForward(
      {
        tyresOn: { compound, tyreAge },
        fromLap: lap + 1,
        plannedStops,
        windowInSeconds: balance.penalties.earlierStopWindowInSeconds,
        forecast: forecastOf(race.weather),
      },
      circuit,
      balance,
    );
    const [stop] = plannedStops;
    const [earlierStop] = earlierStops;
    if (!stop || !earlierStop || earlierStop.lap === stop.lap) continue;
    carAtFault.plannedStops = earlierStops;
    carAtFault.stopForPenalty = { lap: earlierStop.lap, plannedForLap: stop.lap };
  }
}
