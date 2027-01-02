/**
 * The sector times the tower shows for each car: the sectors of the lap it is on once it has set
 * the first, and the whole of the lap before until then.
 */
import { TIMING_POINTS_PER_SECTOR } from '../../../../engine';
import { NO_VALUE } from '../../../shared/format';
import { lapStartInSeconds, type CarTimeline, type RaceTimeline } from '../timeline/raceTimeline';
import { isSlowedLap } from '../timeline/safetyCarPeriods';

/** How a sector time compares with those set so far, unless the safety car or a red flag slowed it. */
export type SectorMark = 'race-best' | 'personal-best' | 'neutral' | 'slowed';

export interface SectorCell {
  /** In seconds, "28.114", or NO_VALUE for a sector not set. */
  readonly time: string;
  /** Null for a sector not set. */
  readonly mark: SectorMark | null;
}

const SECTORS = 3;
const NOT_SET: SectorCell = { time: NO_VALUE, mark: null };

/** The race's best time of a sector, by the car that set it first. */
interface RaceBest {
  readonly milliseconds: number;
  readonly car: CarTimeline;
  /** Which of the car's sectors it is, counted from the start of the race. */
  readonly index: number;
}

/** A car as the clock has it: the timing points it has passed. */
interface Runner {
  readonly car: CarTimeline;
  readonly pointsPassed: number;
}

/**
 * Each running car's three sector cells, by driver id. Empty cells for a timeline without sector
 * timing points. The cars that broke down keep the bests they set, but the sectors of the lap a
 * car broke down on count towards none: its times are estimates. Neither does a sector the safety
 * car or a red flag slowed any part of. A race's best only equalled stays with whoever set it first.
 */
export function sectorCellsOf(
  running: readonly Runner[],
  retired: readonly CarTimeline[],
  {
    timingPointsPerLap,
    safetyCarPeriods,
    redFlagPeriods,
  }: Pick<RaceTimeline, 'timingPointsPerLap' | 'safetyCarPeriods' | 'redFlagPeriods'>,
): (driverId: string) => readonly SectorCell[] {
  const cells = new Map<string, readonly SectorCell[]>();
  if (timingPointsPerLap === TIMING_POINTS_PER_SECTOR * SECTORS) {
    const isSlowed = (car: CarTimeline, index: number) =>
      isSlowedLap(
        { safetyCarPeriods, redFlagPeriods },
        Math.floor(index / SECTORS) + 1,
        sectorEndInSeconds(car, index),
      );
    const raceBests: RaceBest[] = [];
    /* A car's best of each sector it has set, which also counts towards the race's. */
    const bestsOf = (car: CarTimeline, passed: number): number[] => {
      const bests = new Array<number>(SECTORS).fill(Infinity);
      for (let index = 0; index < Math.min(passed, timedSectorsOf(car)); index++) {
        if (isSlowed(car, index)) continue;
        const sector = index % SECTORS;
        const milliseconds = sectorMilliseconds(car, index);
        bests[sector] = Math.min(bests[sector] ?? Infinity, milliseconds);
        const raceBest = raceBests[sector];
        if (
          !raceBest ||
          milliseconds < raceBest.milliseconds ||
          (milliseconds === raceBest.milliseconds &&
            sectorEndInSeconds(car, index) < sectorEndInSeconds(raceBest.car, raceBest.index))
        ) {
          raceBests[sector] = { milliseconds, car, index };
        }
      }
      return bests;
    };
    retired.forEach((car) => bestsOf(car, timedSectorsOf(car)));
    const personalBests = running.map((runner) => bestsOf(runner.car, sectorsPassed(runner)));

    running.forEach((runner, runnerIndex) => {
      const passed = sectorsPassed(runner);
      const firstShown = Math.floor((passed - 1) / SECTORS) * SECTORS;
      cells.set(
        runner.car.entry.driverId,
        Array.from({ length: SECTORS }, (_, sector): SectorCell => {
          const index = firstShown + sector;
          if (index < 0 || index >= passed) return NOT_SET;
          const milliseconds = sectorMilliseconds(runner.car, index);
          const raceBest = raceBests[sector];
          const isEstimate = index >= timedSectorsOf(runner.car);
          return {
            time: (milliseconds / 1000).toFixed(3),
            mark: isSlowed(runner.car, index)
              ? 'slowed'
              : isEstimate
                ? 'neutral'
                : raceBest?.car === runner.car && raceBest.index === index
                  ? 'race-best'
                  : milliseconds <= (personalBests[runnerIndex]?.[sector] ?? 0)
                    ? 'personal-best'
                    : 'neutral',
          };
        }),
      );
    });
  }
  return (driverId) => cells.get(driverId) ?? [NOT_SET, NOT_SET, NOT_SET];
}

/* The sectors of the laps a car completes, the only ones the race has times for. */
function timedSectorsOf({ lapStates }: CarTimeline): number {
  return (lapStates.length - 1) * SECTORS;
}

/* When a car ended a sector, counted from the start of the race. */
function sectorEndInSeconds({ timingTimesInSeconds }: CarTimeline, index: number): number {
  return timingTimesInSeconds[(index + 1) * TIMING_POINTS_PER_SECTOR] ?? 0;
}

function sectorsPassed({ pointsPassed }: Runner): number {
  return Math.floor(pointsPassed / TIMING_POINTS_PER_SECTOR);
}

/*
 * The time of a car's sector, counted from the start of the race, to the thousandth. Each sector's
 * end is rounded as a time into the lap, rather than each sector on its own, so a lap's three sectors
 * add up to the lap time shown beside them.
 */
function sectorMilliseconds(car: CarTimeline, index: number): number {
  const lapStart = lapStartInSeconds(car, Math.floor(index / SECTORS) + 1) ?? 0;
  const millisecondsIntoLap = (sectorIndex: number) =>
    Math.round((sectorEndInSeconds(car, sectorIndex) - lapStart) * 1000);
  const isFirst = index % SECTORS === 0;
  return millisecondsIntoLap(index) - (isFirst ? 0 : millisecondsIntoLap(index - 1));
}
