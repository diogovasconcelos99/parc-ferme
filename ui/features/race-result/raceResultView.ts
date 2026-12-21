import {
  compoundsUsed,
  strategyOfCode,
  type Career,
  type Season,
  type Strategy,
} from '../../../engine';
import { disqualifiedLine, PIT_RULES_GAP, stintLine } from '../../shared/compounds';
import { NO_VALUE, raceGap } from '../../shared/format';
import { namesOf } from '../../shared/names';

export interface ResultRow {
  /** Null for a car that did not finish or was disqualified. */
  readonly position: number | null;
  /** True for a car that took the flag against the pit rules: it has no position and no points. */
  readonly disqualified: boolean;
  /** 1-based starting position. */
  readonly grid: number;
  /** Places gained from the grid: positive is gained. Null for a car that did not finish. */
  readonly placesGained: number | null;
  readonly driverId: string;
  readonly driverName: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly points: number;
  readonly isPlayer: boolean;
  /** True when a mechanical failure in qualifying left the car without a time. */
  readonly noQualifyingTime: boolean;
  /**
   * The car's stints, as each compound's letter and the laps completed on it: "S 26 · M 32".
   * NO_VALUE for a result recorded before stints were kept.
   */
  readonly tyres: string;
  /**
   * The race distance for the winner ("58 laps"), the gap to the winner for the other finishers
   * ("+12.3 s"), the lap a retired car broke down on ("Lap 34"), and PIT_RULES_GAP for a
   * disqualified car. NO_VALUE for a result recorded before gaps were kept.
   */
  readonly gap: string;
  /**
   * Why a disqualified car was disqualified, for the Gap cell's title; null for any other car, and
   * for a result without details.
   */
  readonly gapTitle: string | null;
}

export interface RaceResultView {
  readonly year: number;
  readonly circuitName: string;
  readonly country: string;
  /** 1-based. */
  readonly round: number;
  readonly rounds: number;
  /** Finishers in order, then retirements, then disqualifications. */
  readonly rows: readonly ResultRow[];
}

/**
 * A race by its 1-based round, in a season of the career (the current one by default). Null if
 * that round has not been run.
 */
export function raceResultView(
  { playerDriverId, world, season: current }: Career,
  round: number,
  season: Season = current,
): RaceResultView | null {
  const result = round >= 1 ? season.results[round - 1] : undefined;
  if (!result) return null;

  const names = namesOf({ world, season });
  const laps = world.circuits.find((circuit) => circuit.id === result.circuitId)?.laps;
  if (laps === undefined) throw new RangeError(`The world has no circuit ${result.circuitId}`);
  /* Results recorded before qualifying failures were kept have none. */
  const withoutTime = new Set((result.qualifyingFailures ?? []).map((car) => car.driverId));
  /* Results recorded before the details were kept have none: their stints and gaps read NO_VALUE. */
  const { details } = result;
  /* Results recorded before disqualifications were kept have none. */
  const disqualified = result.disqualified ?? [];
  const firstDisqualifiedIndex = result.classified.length + result.retired.length;

  /*
   * A car by its place in the result's lists (the classified cars, then the retired ones, then the
   * disqualified ones), the order the details follow. `position` is null for a car that has none.
   */
  const row = (
    entry: { driverId: string; teamId: string },
    indexInResult: number,
    position: number | null,
  ): ResultRow => {
    const grid = result.grid.findIndex((car) => car.driverId === entry.driverId) + 1;
    const isDisqualified = indexInResult >= firstDisqualifiedIndex;
    const retiredOnLap =
      position === null && !isDisqualified
        ? details?.retiredOnLaps[indexInResult - result.classified.length]
        : undefined;
    const code = details?.strategyCodes[indexInResult];
    const strategy = code === undefined ? undefined : strategyOfCode(code);
    const gapInSeconds =
      position === null ? undefined : details?.gapsToLeaderInSeconds[indexInResult];
    return {
      position,
      disqualified: isDisqualified,
      grid,
      placesGained: position === null ? null : grid - position,
      driverId: entry.driverId,
      driverName: names.driver(entry.driverId),
      teamId: entry.teamId,
      teamName: names.team(entry.teamId),
      points: position === null ? 0 : (world.points.race[position - 1] ?? 0),
      isPlayer: entry.driverId === playerDriverId,
      noQualifyingTime: withoutTime.has(entry.driverId),
      tyres:
        strategy === undefined
          ? NO_VALUE
          : stintLine(strategy, retiredOnLap === undefined ? laps : retiredOnLap - 1),
      gap: isDisqualified ? PIT_RULES_GAP : gapCell({ position, retiredOnLap, gapInSeconds, laps }),
      gapTitle:
        isDisqualified && strategy
          ? disqualificationOf(strategy, world.balance.pitRules.minimumDryCompounds)
          : null,
    };
  };

  return {
    year: season.year,
    circuitName: names.circuit(result.circuitId),
    country: names.circuitCountry(result.circuitId),
    round,
    rounds: season.calendar.length,
    rows: [
      ...result.classified.map((entry, index) => row(entry, index, index + 1)),
      ...result.retired.map((entry, index) => row(entry, result.classified.length + index, null)),
      ...disqualified.map((entry, index) => row(entry, firstDisqualifiedIndex + index, null)),
    ],
  };
}

/*
 * What the Gap column shows for a car: the lap a retired car broke down on, the race distance for
 * the winner, the gap to the winner for the other finishers, or NO_VALUE when the result has no
 * gaps.
 */
function gapCell({
  position,
  retiredOnLap,
  gapInSeconds,
  laps,
}: {
  readonly position: number | null;
  readonly retiredOnLap: number | undefined;
  readonly gapInSeconds: number | undefined;
  readonly laps: number;
}): string {
  if (retiredOnLap !== undefined) return `Lap ${retiredOnLap}`;
  if (gapInSeconds === undefined) return NO_VALUE;
  return position === 1 ? `${laps} laps` : raceGap(gapInSeconds);
}

/* Why a car on this strategy was disqualified: the compounds it raced on, short of the rules. */
function disqualificationOf(strategy: Strategy, required: number): string {
  const raced = compoundsUsed({
    startingCompound: strategy.startingCompound,
    stopsMade: strategy.stops,
  });
  return disqualifiedLine(raced.length, required);
}
