/**
 * Timing points round the lap, so the live race view moves on more often than once a lap and can
 * show sector times. The engine gives each car's time at every point (`lapTimingPointsOf`); the
 * map and the tower both read them from the timeline, so they agree.
 */
import {
  lastLapPitLossInSeconds,
  lapPassesOf,
  lapTimeLossesOf,
  lapTimingPointsOf,
  TIMING_POINTS_PER_SECTOR,
  timingPointShares,
  type Career,
  type SectorEnds,
} from '../../../../engine';
import { damagesOf } from './damage';
import {
  lapStartInSeconds,
  momentsOf,
  type CarTimeline,
  type RaceTimeline,
  type TimelinePass,
  type TimelineTimeLoss,
} from './raceTimeline';

/** The timing points round a lap, the line included. */
export const TIMING_POINTS_PER_LAP = TIMING_POINTS_PER_SECTOR * 3;

/* How far short of a pass, as a share of the lap, the two cars are still in their old order. */
const APPROACH_SHARE = 0.03;
/* The closest the car about to pass is shown behind the other there, in seconds. */
const APPROACH_GAP_IN_SECONDS = 0.1;

type TimingBalance = Parameters<typeof lapTimingPointsOf>[3] &
  Pick<Career['world']['balance'], 'damage'>;
type LapTimes = ReturnType<typeof lapTimingPointsOf>;

/*
 * A timeline never changes, and the screen needs the very same object back for it: a new one would
 * restart the race clock's frames.
 */
const cache = new WeakMap<RaceTimeline, RaceTimeline>();

/**
 * A race timeline with `TIMING_POINTS_PER_LAP` points round each lap, and what each stop really cost.
 */
export function withTimingPoints(
  timeline: RaceTimeline,
  sectorEnds: SectorEnds,
  balance: TimingBalance,
): RaceTimeline {
  const cached = cache.get(timeline);
  if (cached) return cached;
  const lapTimes = timeline.lapEndStates.slice(1).map((after, index) => {
    const before = timeline.raceStates[index] ?? after;
    return lapTimingPointsOf(before, after, sectorEnds, balance);
  });
  const shares = timingPointShares(sectorEnds);
  const cars = timeline.cars.map((car) => ({
    ...car,
    timingTimesInSeconds: timingTimesOf(car, lapTimes, shares),
    pitLossesInSeconds: pitLossesOf(timeline, car, balance),
  }));
  const timeLosses = timeline.lapEndStates.flatMap((state) =>
    lapTimeLossesOf(state).map((loss) => ({ ...loss, lap: state.lapsCompleted })),
  );
  const passes = passesOf(timeline, cars, shares, timeLosses);
  const damages = damagesOf(timeline.lapEndStates, balance.damage);
  const timed = {
    ...timeline,
    timingPointsPerLap: TIMING_POINTS_PER_LAP,
    timingPointShares: shares,
    cars,
    passes,
    timeLosses,
    damages,
    momentsInSeconds: momentsOf(cars, { ...timeline, passes, damages }),
  };
  cache.set(timeline, timed);
  return timed;
}

/* What each of a car's stops cost it in the pit lane, as the race charged it. */
function pitLossesOf(
  { raceStates }: RaceTimeline,
  { inLaps, lapStates }: CarTimeline,
  { safetyCar }: TimingBalance,
): number[] {
  return inLaps.flatMap((lap) => {
    const state = raceStates[lap];
    const car = lapStates[lap];
    return state && car ? [lastLapPitLossInSeconds(state, car, safetyCar)] : [];
  });
}

/* A car's time at every timing point it passes, from the grid. */
function timingTimesOf(
  car: CarTimeline,
  lapTimes: readonly LapTimes[],
  shares: readonly number[],
): number[] {
  const { driverId } = car.entry;
  const times = [car.lineTimesInSeconds[0] ?? 0];
  for (let lap = 1; lap < car.lineTimesInSeconds.length; lap++) {
    times.push(...(lapTimes[lap - 1]?.[driverId] ?? []));
  }
  /*
   * The engine has no times for the lap a car retires on: it runs it at an even speed, up to the
   * last point before where it stops, and the points past that are never reached.
   */
  if (car.lastLapEndsAtInSeconds !== null) {
    const lapStart = lapStartInSeconds(car, car.lineTimesInSeconds.length) ?? 0;
    const lapInSeconds = car.lastLapEndsAtInSeconds - lapStart;
    times.push(...shares.slice(0, -1).map((share) => lapStart + lapInSeconds * share));
  }
  return times;
}

/* Every pass of the race, placed among the timing points. */
function passesOf(
  { lapEndStates }: RaceTimeline,
  cars: readonly CarTimeline[],
  shares: readonly number[],
  timeLosses: readonly TimelineTimeLoss[],
): TimelinePass[] {
  const carsById = new Map(cars.map((car) => [car.entry.driverId, car]));
  return lapEndStates.slice(1).flatMap((after, index) => {
    const lap = index + 1;
    return lapPassesOf(after).map((pass): TimelinePass => {
      const approachShare = Math.max(pass.share - APPROACH_SHARE, 0);
      const approachOf = (driverId: string, passTimeInSeconds: number) =>
        timeAtShare(carsById.get(driverId), lap, approachShare, shares, timeLosses, {
          share: pass.share,
          seconds: passTimeInSeconds,
        });
      const defenderApproachInSeconds = approachOf(
        pass.defenderDriverId,
        pass.defenderTimeInSeconds,
      );
      return {
        ...pass,
        lap,
        pointsBefore: index * shares.length + shares.filter((share) => share < pass.share).length,
        approachShare,
        defenderApproachInSeconds,
        attackerApproachInSeconds: Math.min(
          Math.max(
            approachOf(pass.attackerDriverId, pass.attackerTimeInSeconds),
            defenderApproachInSeconds + APPROACH_GAP_IN_SECONDS,
          ),
          pass.attackerTimeInSeconds,
        ),
      };
    });
  });
}

/*
 * When a car is a share of the way round a lap, short of a pass, at an even speed between its timing
 * points, the pass and the places it loses time on the lap, where it stands still. The pass counts
 * because the next timing point may be the line, which on an in-lap has the whole stop in its time.
 */
function timeAtShare(
  car: CarTimeline | undefined,
  lap: number,
  share: number,
  shares: readonly number[],
  timeLosses: readonly TimelineTimeLoss[],
  pass: { readonly share: number; readonly seconds: number },
): number {
  const first = (lap - 1) * shares.length;
  const next = shares.findIndex((point) => point >= share);
  let fromShare = shares[next - 1] ?? 0;
  let toShare = shares[next] ?? 1;
  let fromTime =
    (car && (next === 0 ? lapStartInSeconds(car, lap) : car.timingTimesInSeconds[first + next])) ??
    0;
  let toTime = car?.timingTimesInSeconds[first + next + 1] ?? fromTime;
  if (pass.share < toShare) {
    toShare = pass.share;
    toTime = pass.seconds;
  }
  for (const loss of timeLosses) {
    if (loss.lap !== lap || loss.driverId !== car?.entry.driverId) continue;
    if (loss.share >= share && loss.share < toShare) {
      toShare = loss.share;
      toTime = loss.fromInSeconds;
    } else if (loss.share < share && loss.share >= fromShare) {
      fromShare = loss.share;
      fromTime = loss.toInSeconds;
    }
  }
  const along = toShare > fromShare ? (share - fromShare) / (toShare - fromShare) : 0;
  return fromTime + (toTime - fromTime) * along;
}
