import {
  compoundsUsed,
  driverStandings,
  pendingPenaltyInSeconds,
  stintsOf,
  strategyOfCode,
  type Career,
  type RacedStrategy,
  type RetirementCause,
  type Season,
  type Strategy,
} from '../../../engine';
import type { RacedStint } from '../../shared/components/StintList';
import { disqualifiedLine, PIT_RULES_GAP } from '../../shared/compounds';
import {
  lapsDownGap,
  lapTime,
  NO_VALUE,
  raceGap,
  RETIREMENT_CAUSE_LABELS,
} from '../../shared/format';
import { namesOf } from '../../shared/names';
import { raceStory, type RaceStory } from './raceStory';

interface ResultRow {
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
   * The car's stints and the laps completed on each. Empty for a result recorded before stints
   * were kept.
   */
  readonly stints: readonly RacedStint[];
  /**
   * The race distance for the winner ("58 laps"), the gap to the winner for the other finishers
   * ("+12.3 s", or "+1 lap" for a lapped car), why and on which lap a retired car retired
   * ("Crash · lap 34"), and PIT_RULES_GAP for a
   * disqualified car. NO_VALUE for a result recorded before gaps were kept.
   */
  readonly gap: string;
  /**
   * Why a disqualified car was disqualified, for the Gap cell's title; null for any other car, and
   * for a result without details.
   */
  readonly gapTitle: string | null;
  /**
   * The penalties not served by the flag, which the car's race time takes in, in seconds. 0 for none,
   * and for a car that did not finish or was disqualified, whose result they do not change.
   */
  readonly penaltyInSeconds: number;
  /** Why the car retired; null for a car that did not, and for a result without details. */
  readonly retirementCause: RetirementCause | null;
}

/** The race's fastest lap. */
export interface FastestLapView {
  readonly driverId: string;
  readonly driverName: string;
  readonly isPlayer: boolean;
  /** "1:22.096". */
  readonly lapTime: string;
  /** The lap it was set on. */
  readonly lap: number;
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
  /** Null when the player did not race. */
  readonly story: RaceStory | null;
  /** Null when no car completed a lap, and for a result without details. */
  readonly fastestLap: FastestLapView | null;
  /** The laps the safety car was out, "8–11 and 25–28". Null for a race without one. */
  readonly safetyCarLaps: string | null;
  /** The laps a red flag stopped the race after: "Red flag: lap 28". Null for a race without one. */
  readonly redFlagLine: string | null;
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

  /* What a driver had still to serve at the flag, which was added to their race time. */
  const penaltyAtFlagOf = (driverId: string) =>
    pendingPenaltyInSeconds(details?.penalties ?? [], driverId);

  /* The place a classified driver crossed the line in, among the classified ones. */
  const placeOverTheLineOf = (classifiedDriverId: string) =>
    result.classified
      .map(({ driverId }, index) => ({
        driverId,
        lapsDown: details?.lapsDown[index] ?? 0,
        gapInSeconds: (details?.gapsToLeaderInSeconds[index] ?? 0) - penaltyAtFlagOf(driverId),
      }))
      .sort((a, b) => a.lapsDown - b.lapsDown || a.gapInSeconds - b.gapInSeconds)
      .findIndex(({ driverId }) => driverId === classifiedDriverId) + 1;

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
    const retirementCause =
      position === null && !isDisqualified
        ? (details?.retirementCauses[indexInResult - result.classified.length] ?? null)
        : null;
    const code = details?.strategyCodes[indexInResult];
    const strategy = code === undefined ? undefined : strategyOfCode(code);
    /* The details list the laps down of the classified cars, then those of the disqualified ones. */
    const lapsDown =
      details?.lapsDown[isDisqualified ? indexInResult - result.retired.length : indexInResult] ??
      0;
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
      stints:
        strategy === undefined
          ? []
          : racedStintsOf(
              strategy,
              retiredOnLap === undefined ? laps - lapsDown : retiredOnLap - 1,
            ),
      gap: isDisqualified
        ? PIT_RULES_GAP
        : gapCell({ position, retiredOnLap, retirementCause, lapsDown, gapInSeconds, laps }),
      penaltyInSeconds: position === null ? 0 : penaltyAtFlagOf(entry.driverId),
      retirementCause,
      gapTitle:
        isDisqualified && strategy
          ? disqualificationOf(strategy, world.balance.pitRules.minimumDryCompounds)
          : null,
    };
  };

  const rows = [
    ...result.classified.map((entry, index) => row(entry, index, index + 1)),
    ...result.retired.map((entry, index) => row(entry, result.classified.length + index, null)),
    ...disqualified.map((entry, index) => row(entry, firstDisqualifiedIndex + index, null)),
  ];

  const storyOf = (): RaceStory | null => {
    const player = rows.find((car) => car.isPlayer);
    if (!player) return null;
    const standings = driverStandings(
      { entries: season.entries, results: season.results.slice(0, round) },
      world.points,
    );
    const retiredIndex = result.retired.findIndex((entry) => entry.driverId === playerDriverId);
    return raceStory({
      player,
      placeOverTheLine: player.position === null ? null : placeOverTheLineOf(player.driverId),
      teammate: rows.find((car) => !car.isPlayer && car.teamId === player.teamId),
      retiredOnLap: retiredIndex < 0 ? undefined : details?.retiredOnLaps[retiredIndex],
      seasonPoints: standings.find((standing) => standing.id === playerDriverId)?.points ?? 0,
      seasonLabel: season.year === current.year ? 'this season' : `in ${season.year}`,
    });
  };

  return {
    year: season.year,
    circuitName: names.circuit(result.circuitId),
    country: names.circuitCountry(result.circuitId),
    round,
    rounds: season.calendar.length,
    rows,
    safetyCarLaps: safetyCarLapsOf(details?.safetyCars ?? []),
    redFlagLine: redFlagLineOf(details?.redFlags ?? []),
    story: storyOf(),
    fastestLap: details?.fastestLap
      ? {
          driverId: details.fastestLap.driverId,
          driverName: names.driver(details.fastestLap.driverId),
          isPlayer: details.fastestLap.driverId === playerDriverId,
          lapTime: lapTime(details.fastestLap.lapTimeInSeconds),
          lap: details.fastestLap.lap,
        }
      : null,
  };
}

/* When the safety car was out, "8–11, 20–22 and 40–44". */
function safetyCarLapsOf(
  safetyCars: readonly { readonly calledOnLap: number; readonly lastLap: number }[],
): string | null {
  return inWords(
    safetyCars.map(({ calledOnLap, lastLap }) =>
      calledOnLap === lastLap ? `${lastLap}` : `${calledOnLap}–${lastLap}`,
    ),
  );
}

/* When the race was stopped, "Red flag: lap 28" or "Red flags: laps 9, 28 and 40". */
function redFlagLineOf(redFlags: readonly { readonly stoppedAfterLap: number }[]): string | null {
  const laps = inWords(redFlags.map(({ stoppedAfterLap }) => `${stoppedAfterLap}`));
  if (laps === null) return null;
  return redFlags.length === 1 ? `Red flag: lap ${laps}` : `Red flags: laps ${laps}`;
}

/* "9, 28 and 40", or null for none. */
function inWords(items: readonly string[]): string | null {
  const last = items.at(-1);
  if (last === undefined) return null;
  return items.length === 1 ? last : `${items.slice(0, -1).join(', ')} and ${last}`;
}

/* A car's stints, with the sets fitted in a race suspension marked. */
function racedStintsOf(strategy: RacedStrategy, lapsCompleted: number): RacedStint[] {
  return stintsOf(strategy, lapsCompleted).map((stint, index) =>
    strategy.stops[index - 1]?.duringSuspension ? { ...stint, fittedInSuspension: true } : stint,
  );
}

/*
 * What the Gap column shows for a car: why and on which lap a retired car retired, the race
 * distance for the winner, the gap to the winner for the other finishers, in laps for a lapped car, or
 * NO_VALUE when the result has no gaps.
 */
function gapCell({
  position,
  retiredOnLap,
  retirementCause,
  lapsDown,
  gapInSeconds,
  laps,
}: {
  readonly position: number | null;
  readonly retiredOnLap: number | undefined;
  readonly retirementCause: RetirementCause | null;
  readonly lapsDown: number;
  readonly gapInSeconds: number | undefined;
  readonly laps: number;
}): string {
  if (retiredOnLap !== undefined) {
    return `${RETIREMENT_CAUSE_LABELS[retirementCause ?? 'mechanical']} · lap ${retiredOnLap}`;
  }
  if (gapInSeconds === undefined) return NO_VALUE;
  if (position === 1) return `${laps} laps`;
  return lapsDown > 0 ? lapsDownGap(lapsDown) : raceGap(gapInSeconds);
}

/* Why a car on this strategy was disqualified: the compounds it raced on, short of the rules. */
function disqualificationOf(strategy: Strategy, required: number): string {
  const raced = compoundsUsed({
    startingCompound: strategy.startingCompound,
    stopsMade: strategy.stops,
  });
  return disqualifiedLine(raced.length, required);
}
