/**
 * Blue flags: a car about to be lapped steps aside where the other reaches it, the meeting point, and
 * both lose a little time there. It then stays behind, unless it is so much quicker that it goes past
 * again at once.
 *
 * The two are on different laps of the race, and a lap is run for the whole field at once, so the
 * lapping car's lap comes up after the lapped car's. Each car's lap noise is fixed by the seed, so
 * where they meet is worked out from the laps to come in clean air (see cleanAirLap.ts). Traffic or an
 * incident can still keep the lapping car from getting there. The race keeps each blue flag, so a car
 * that has let another by does not do so again.
 */
import { floatAtDraw } from '../../shared';
import type { RaceBalance } from '../balance';
import { blueFlagDrawOf } from '../raceDraws';
import type { BlueFlag } from '../schema';
import type { CircuitLapValues } from '../strategy/tyres';
import { carAfterLap, type CleanAirLap, lapInCleanAir } from './cleanAirLap';
import type { LapRun, WorkingRace } from './lapRun';

/* A lap is never this much quicker than the reference lap, which rules out nearly every pair of cars. */
const QUICKEST_LAP_SHARE = 0.97;

/* Cars further apart on the road than this share of a lap do not meet on it, unless one is far slower. */
const NEARBY_LAP_SHARE = 0.1;

/* A car this close behind as the lap ends has reached the other: it would slip past early on the next. */
const CLOSE_BEHIND_IN_SECONDS = 1;

/* The least of a lap it takes to reach a car ahead. */
const EARLIEST_MEETING_POINT = 0.001;

/*
 * How far back in front of a car it let by a car must be to be lapped by it again, in seconds: less
 * than any stop costs, and more than the meeting of the two is usually off by.
 */
const LAPPED_AGAIN_FROM_IN_SECONDS = 3;

/* A lap to come of a car at least a lap ahead, and how many laps ahead that one is. */
interface LapToCome extends CleanAirLap {
  readonly startInSeconds: number;
  readonly lapsAhead: number;
}

/**
 * Works out the blue flags of a lap before it is raced, and what they cost each car on it
 * (`blueFlagLosses`). Without a cost for the lapped car there are none, and the lap is as it was.
 */
export function waveBlueFlags(
  race: WorkingRace,
  lap: number,
  runs: readonly LapRun[],
  lapValues: CircuitLapValues,
  balance: RaceBalance,
): void {
  const { referenceLapInSeconds } = lapValues;
  const { blueFlags: blueFlagBalance, overtaking } = balance;
  if (blueFlagBalance.lappedCarLossInSeconds === 0) return;
  const quickestLapInSeconds = referenceLapInSeconds * QUICKEST_LAP_SHARE;
  const passAnywhereAdvantageInSeconds =
    overtaking.battles?.passAnywhereAdvantageInSeconds ?? Infinity;

  if (race.blueFlags.length > 0) keepBlueFlags(race, lap, runs);

  /* By grid slot. */
  const lapsToCome: (LapToCome[] | undefined)[] = [];
  const waved: BlueFlag[] = [];
  for (const lapped of runs) {
    const { startInSeconds } = lapped;
    /* Where it gets to by itself. A stop comes after the whole lap, and must not change it. */
    const finishInSeconds = lapped.cleanAirFinishInSeconds - lapped.pitLossInSeconds;
    let heldUntilInSeconds = -Infinity;
    let heldAt = 1;
    for (const lapping of runs) {
      /* The cars after this one are closer still. */
      if (finishInSeconds - lapping.startInSeconds < 2 * quickestLapInSeconds) break;
      if (!isNearby(lapped, lapping, referenceLapInSeconds)) continue;
      const { ahead, behind } = lapsAround(lapping, startInSeconds);
      if (behind && isLetBy(lapped, lapping, behind)) {
        waved.push(blueFlagFor(lapped, lapping, behind));
      } else if (ahead && ahead.pitLossInSeconds === 0) {
        /* The car that lapped it is just ahead on the road: it stays behind it. */
        const advantageInSeconds = ahead.lapWithoutNoiseInSeconds - lapped.lapWithoutNoiseInSeconds;
        if (advantageInSeconds >= passAnywhereAdvantageInSeconds) continue;
        const aheadFinishInSeconds = ahead.carAfter.raceTimeInSeconds;
        const untilInSeconds =
          aheadFinishInSeconds + (lapped.followingGapInSeconds ?? overtaking.followingGapInSeconds);
        if (untilInSeconds <= heldUntilInSeconds) continue;
        heldUntilInSeconds = untilInSeconds;
        heldAt = meetingPointOf(
          startInSeconds - ahead.startInSeconds,
          aheadFinishInSeconds - finishInSeconds,
        );
      }
    }
    /* Nearly every car ends here: no car that lapped it is just ahead. */
    if (heldUntilInSeconds === -Infinity) continue;
    const steppedAsideInSeconds = (lapped.blueFlagLosses ?? []).reduce(
      (sum, { lostTimeInSeconds }) => sum + lostTimeInSeconds,
      0,
    );
    const heldUpInSeconds = heldUntilInSeconds - finishInSeconds - steppedAsideInSeconds;
    if (heldUpInSeconds > 0) addLoss(lapped, heldAt, heldUpInSeconds);
  }
  if (waved.length > 0) race.blueFlags = [...race.blueFlags, ...waved];

  /*
   * The laps a car runs while the other starts its own lap: the one it is then on, when it is just
   * ahead on the road, and the one after, which brings it up behind the other.
   */
  function lapsAround(
    lapping: LapRun,
    timeInSeconds: number,
  ): { readonly ahead?: LapToCome | undefined; readonly behind?: LapToCome | undefined } {
    let ahead: LapToCome | undefined;
    for (let lapsAhead = 1; lap + lapsAhead <= race.circuit.laps; lapsAhead++) {
      const toCome = lapToCome(lapping, lapsAhead);
      if (toCome.startInSeconds > timeInSeconds) return { ahead, behind: toCome };
      ahead = toCome;
    }
    /* On its last lap, unless it has finished. */
    return { ahead: ahead && ahead.carAfter.raceTimeInSeconds > timeInSeconds ? ahead : undefined };
  }

  function lapToCome(run: LapRun, lapsAhead: number): LapToCome {
    const laps = (lapsToCome[run.car.gridSlot] ??= []);
    while (laps.length < lapsAhead) {
      const before = laps.at(-1)?.carAfter ?? afterThisLap(run);
      const toCome = lapInCleanAir(race, before, lap + laps.length + 1, lapValues, balance);
      laps.push({
        startInSeconds: before.raceTimeInSeconds,
        lapsAhead: laps.length + 1,
        lapWithoutNoiseInSeconds: toCome.lapWithoutNoiseInSeconds,
        pitLossInSeconds: toCome.pitLossInSeconds,
        carAfter: toCome.carAfter,
      });
    }
    return laps[lapsAhead - 1] as LapToCome;
  }

  /* Whether the lapping car gets to the other on the lap, without having lapped it already. */
  function isLetBy(lapped: LapRun, lapping: LapRun, toCome: LapToCome): boolean {
    if (gapAtEndInSeconds(lapped, toCome) < -CLOSE_BEHIND_IN_SECONDS) return false;
    return !race.blueFlags.some(
      ({ lappedDriverId, lappingDriverId, lapsAhead }) =>
        lappedDriverId === lapped.car.entry.driverId &&
        lappingDriverId === lapping.car.entry.driverId &&
        lapsAhead === toCome.lapsAhead,
    );
  }

  function blueFlagFor(lapped: LapRun, lapping: LapRun, toCome: LapToCome): BlueFlag {
    const at = meetingPointOf(
      toCome.startInSeconds - lapped.startInSeconds,
      gapAtEndInSeconds(lapped, toCome),
    );
    const lossOf = (lossInSeconds: number, role: 'lapped' | 'lapping') => {
      const draw = blueFlagDrawOf(race, lap, { lapped: lapped.car, lapping: lapping.car }, role);
      const { lossVariationInSeconds } = blueFlagBalance;
      const variation = lossVariationInSeconds * (2 * floatAtDraw(race.seed, draw) - 1);
      /* Letting a car by never gains either of them time. */
      return Math.max(lossInSeconds + variation, 0);
    };
    const lappedCarLostTimeInSeconds = lossOf(blueFlagBalance.lappedCarLossInSeconds, 'lapped');
    addLoss(lapped, at, lappedCarLostTimeInSeconds);
    return {
      lap,
      at,
      timeInSeconds: lapped.startInSeconds + lapBeforeStopInSeconds(lapped) * at,
      lappedDriverId: lapped.car.entry.driverId,
      lappingDriverId: lapping.car.entry.driverId,
      lapsAhead: toCome.lapsAhead,
      lappedCarLostTimeInSeconds,
      lappingCarLostTimeInSeconds: lossOf(blueFlagBalance.lappingCarLossInSeconds, 'lapping'),
    };
  }
}

/* The car at the end of the lap about to be raced, in clean air. */
function afterThisLap({
  car,
  cleanAirFinishInSeconds,
  pitting,
  plannedStops,
}: LapRun): CleanAirLap['carAfter'] {
  return carAfterLap(car, pitting ? plannedStops[0] : undefined, cleanAirFinishInSeconds);
}

/*
 * Takes the blue flags of earlier laps into this one: what they cost the cars now getting to the cars
 * they lapped, and which still hold. A lapped car back in front, as after a stop of the other, can be
 * lapped by it again.
 */
function keepBlueFlags(race: WorkingRace, lap: number, runs: readonly LapRun[]): void {
  /* Looking through the cars is quicker here than indexing them all on every lap. */
  const runOf = (driverId: string) => {
    for (const run of runs) if (run.car.entry.driverId === driverId) return run;
    return undefined;
  };
  const kept = race.blueFlags.filter((flag) => {
    const lapped = runOf(flag.lappedDriverId);
    const lapping = runOf(flag.lappingDriverId);
    if (!lapped || !lapping) return false;
    const metOnLap = flag.lap + flag.lapsAhead;
    if (metOnLap === lap) addLoss(lapping, flag.at, flag.lappingCarLostTimeInSeconds);
    if (metOnLap >= lap) return true;
    const aheadByInSeconds =
      lapping.startInSeconds +
      flag.lapsAhead * lapBeforeStopInSeconds(lapping) +
      lapping.pitLossInSeconds -
      lapped.startInSeconds;
    return aheadByInSeconds <= LAPPED_AGAIN_FROM_IN_SECONDS;
  });
  if (kept.length < race.blueFlags.length) race.blueFlags = kept;
}

function lapBeforeStopInSeconds(run: LapRun): number {
  return run.cleanAirFinishInSeconds - run.pitLossInSeconds - run.startInSeconds;
}

/* Whether two cars are close enough on the road, whole laps apart, for the laps to come to matter. */
function isNearby(lapped: LapRun, lapping: LapRun, referenceLapInSeconds: number): boolean {
  const lapInSeconds = lapBeforeStopInSeconds(lapping);
  const lapsApart = (lapped.startInSeconds - lapping.startInSeconds) / lapInSeconds;
  const apartInSeconds = Math.abs(lapsApart - Math.round(lapsApart)) * lapInSeconds;
  const slowerInSeconds = Math.max(lapBeforeStopInSeconds(lapped) - lapInSeconds, 0);
  return apartInSeconds < NEARBY_LAP_SHARE * referenceLapInSeconds + slowerInSeconds;
}

/* How far past the other car a lapping car gets by the end of the lap, before any stop of either. */
function gapAtEndInSeconds(
  lapped: LapRun,
  { carAfter, pitLossInSeconds }: Pick<LapToCome, 'carAfter' | 'pitLossInSeconds'>,
): number {
  return (
    lapped.cleanAirFinishInSeconds -
    lapped.pitLossInSeconds -
    (carAfter.raceTimeInSeconds - pitLossInSeconds)
  );
}

/* How far round the lap two cars meet, from the gap it starts with and the one it ends with, each at an even speed. */
function meetingPointOf(gapAtStartInSeconds: number, gapAtEndInSeconds: number): number {
  if (gapAtEndInSeconds <= 0) return 1;
  const at = gapAtStartInSeconds / (gapAtStartInSeconds + gapAtEndInSeconds);
  return Math.min(Math.max(at, EARLIEST_MEETING_POINT), 1);
}

function addLoss(run: LapRun, at: number, lostTimeInSeconds: number): void {
  run.blueFlagLosses = [...(run.blueFlagLosses ?? []), { at, lostTimeInSeconds }];
}

/** The blue flags still waved on a lap the safety car is called on: those before the call. */
export function blueFlagsBeforeCall(
  blueFlags: readonly BlueFlag[],
  lap: number,
  calledAtInSeconds: number,
): readonly BlueFlag[] {
  return blueFlags.filter((flag) => flag.lap !== lap || flag.timeInSeconds <= calledAtInSeconds);
}
