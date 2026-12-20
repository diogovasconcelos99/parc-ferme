import type { Career, CarState, DecisionAnswer, DecisionPoint, Strategy } from '../../../engine';
import { COMPOUND_NAMES, stintLine } from '../../shared/compounds';
import { lapTime, NO_VALUE, raceGap, secondsBehind } from '../../shared/format';
import { namesOf } from '../../shared/names';
import { raceAt, type CarTimeline, type RaceTimeline } from './raceTimeline';

export interface LiveRaceRow {
  /** Null for a car that has broken down. */
  readonly position: number | null;
  readonly driverId: string;
  readonly driverName: string;
  readonly teamName: string;
  readonly isPlayer: boolean;
  /**
   * The car's stints so far, as each compound's letter and the laps completed on it: "S 26 · M 4".
   * The last number is the age of the set it is on.
   */
  readonly tyres: string;
  /**
   * How long the car took over the last lap it completed, a stop's whole pit loss included:
   * NO_VALUE on the grid and for a car that has broken down.
   */
  readonly lastLap: string;
  /**
   * Behind the car ahead, at the line at the end of the car's last lap: NO_VALUE for the leader.
   * Negative ("-1.4 s") for a car passed on the lap under way, which was still ahead at that line.
   */
  readonly interval: string;
  /**
   * Behind the leader, at the line at the end of the car's last lap: NO_VALUE for the leader, and
   * the lap it broke down on for a car that has ("Lap 34").
   */
  readonly gap: string;
}

export interface LiveRaceView {
  readonly year: number;
  readonly circuitName: string;
  readonly country: string;
  /** 1-based. */
  readonly round: number;
  readonly rounds: number;
  /** Where the race is: "On the grid", "Lap 12 of 57", or "Finished" once every car is home. */
  readonly lapLine: string;
  /**
   * The player's next planned stop, "Your next stop: pit on lap 24 for Hard", or that none is
   * left. Null once their car has broken down.
   */
  readonly planLine: string | null;
  /** Running cars in race order, then the cars that broke down, the latest first. */
  readonly rows: readonly LiveRaceRow[];
  /** True once every car has taken the flag or broken down. */
  readonly finished: boolean;
}

/**
 * The next race of the career's current season as it stands at `raceTimeInSeconds` on the race
 * clock. `started` tells the grid before the start from the opening seconds of lap 1, which show
 * the same order.
 */
export function liveRaceView(
  career: Career,
  timeline: RaceTimeline,
  raceTimeInSeconds: number,
  started: boolean,
): LiveRaceView {
  const { world, season, playerDriverId } = career;
  const names = namesOf({ world, season });
  const circuitId = season.calendar[season.results.length] ?? '';
  const { running, retired } = raceAt(timeline, raceTimeInSeconds);
  const finished =
    timeline.waitsAtInSeconds === null && raceTimeInSeconds >= timeline.finishInSeconds;
  const leader = running[0];

  const runningRows = running.map(({ car, lapsCompleted, lineTimeInSeconds }, index) => {
    const ahead = running[index - 1];
    const timeAt = (other: CarTimeline) => other.lineTimesInSeconds[lapsCompleted] ?? 0;
    return {
      ...namesOfCar(car),
      position: index + 1,
      tyres: tyresOf(car.lapStates[lapsCompleted], lapsCompleted),
      lastLap: lastLapOf(car, lapsCompleted),
      interval: ahead ? liveGap(lineTimeInSeconds - timeAt(ahead.car)) : NO_VALUE,
      gap: leader && index > 0 ? liveGap(lineTimeInSeconds - timeAt(leader.car)) : NO_VALUE,
    };
  });
  const retiredRows = retired.map((car) => ({
    ...namesOfCar(car),
    position: null,
    tyres: tyresOf(car.lapStates.at(-1), car.lapStates.length - 1),
    lastLap: NO_VALUE,
    interval: NO_VALUE,
    gap: `Lap ${car.retiredOnLap ?? 0}`,
  }));

  const player = running.find(({ car }) => car.entry.driverId === playerDriverId);
  return {
    year: season.year,
    circuitName: names.circuit(circuitId),
    country: names.circuitCountry(circuitId),
    round: season.results.length + 1,
    rounds: season.calendar.length,
    lapLine: lapLineOf({
      started,
      finished,
      leaderLapsCompleted: leader?.lapsCompleted ?? 0,
      laps: timeline.laps,
    }),
    planLine: player ? planLineOf(player.car.lapStates[player.lapsCompleted]) : null,
    rows: [...runningRows, ...retiredRows],
    finished,
  };

  function namesOfCar({ entry }: CarTimeline) {
    return {
      driverId: entry.driverId,
      driverName: names.driver(entry.driverId),
      teamName: names.team(entry.teamId),
      isPlayer: entry.driverId === playerDriverId,
    };
  }
}

/*
 * A gap at the line as race timing writes it, or with a minus sign ("-1.4 s") when the car was
 * ahead there: the car ahead got past it on the lap under way and has crossed the next line first.
 */
function liveGap(seconds: number): string {
  return seconds < 0 ? secondsBehind(seconds) : raceGap(seconds);
}

/* How long a car took over its last completed lap: from the line before it to the line after. */
function lastLapOf({ lineTimesInSeconds }: CarTimeline, lapsCompleted: number): string {
  const start = lineTimesInSeconds[lapsCompleted - 1];
  const end = lineTimesInSeconds[lapsCompleted];
  return start === undefined || end === undefined ? NO_VALUE : lapTime(end - start);
}

/* A car's stints over the laps it has completed, from its starting compound and the stops it made. */
function tyresOf(car: CarState | undefined, lapsCompleted: number): string {
  if (!car?.startingCompound) return NO_VALUE;
  const raced: Strategy = { startingCompound: car.startingCompound, stops: car.stopsMade };
  return stintLine(raced, lapsCompleted);
}

/* Where the race is, from the leader's laps: the lap it is on, never past the last. */
function lapLineOf({
  started,
  finished,
  leaderLapsCompleted,
  laps,
}: {
  readonly started: boolean;
  readonly finished: boolean;
  readonly leaderLapsCompleted: number;
  readonly laps: number;
}): string {
  if (finished) return 'Finished';
  if (!started) return 'On the grid';
  return `Lap ${Math.min(leaderLapsCompleted + 1, laps)} of ${laps}`;
}

/* The player's next planned stop, from their car as it is now. */
function planLineOf(car: CarState | undefined): string {
  const next = car?.plannedStops[0];
  if (!next) return 'No more stops planned.';
  return `Your next stop: pit on lap ${next.lap} for ${COMPOUND_NAMES[next.compound]}.`;
}

/** A decision the race waits on, as the prompt shows it. */
export interface DecisionPromptView {
  /** What the player is asked: "Pit window open: box this lap for Hard?" */
  readonly question: string;
  /** The car's tyres: "On Soft, 14 laps old." */
  readonly tyresLine: string;
  /** Where the cliff is: "Pit window: laps 18 to 22, before the cliff." or "Past the cliff." */
  readonly cliffLine: string;
  /** The stop the answer is about: "Planned stop: lap 24 for Hard." */
  readonly planLine: string;
  /** The answers the player may give, each with its button's label, boxing first. */
  readonly answers: readonly { readonly answer: DecisionAnswer; readonly label: string }[];
}

const ANSWER_LABELS: Record<DecisionAnswer, string> = {
  boxNow: 'Box now',
  stayOut: 'Stay out',
};

/** The prompt for a decision the player's race waits on. */
export function decisionPromptView(point: DecisionPoint): DecisionPromptView {
  const { kind, lap, stop, pitWindow, compound, tyreAge } = point;
  const newTyres = COMPOUND_NAMES[stop.compound];
  const pastTheCliff = pitWindow === null || lap > pitWindow.closesOnLap;
  return {
    question:
      kind === 'pitWindowOpens'
        ? `Pit window open: box this lap for ${newTyres}?`
        : `Planned stop: box this lap for ${newTyres}?`,
    tyresLine: `On ${COMPOUND_NAMES[compound]}, ${tyreAge} ${tyreAge === 1 ? 'lap' : 'laps'} old.`,
    cliffLine: pastTheCliff
      ? 'Past the cliff: every lap now costs more.'
      : `Pit window: laps ${pitWindow.opensOnLap} to ${pitWindow.closesOnLap}, before the cliff.`,
    planLine: `Planned stop: lap ${stop.lap} for ${newTyres}.`,
    answers: point.answers.map((answer) => ({ answer, label: ANSWER_LABELS[answer] })),
  };
}
