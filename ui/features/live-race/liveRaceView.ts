import {
  currentCompound,
  breaksPitRules,
  byId,
  compoundsUsed,
  lastLapBeforeCliff,
  meetsCompoundRule,
  nextCircuitIdOf,
  isRestartLap,
  passOddsOnNextLap,
  safetyCarStopCostInSeconds,
  stintsOf,
  stopCostInSeconds,
  wetnessOnLap,
  wingChangeInSeconds,
  type Career,
  type CarState,
  type RaceCall,
  type Stint,
  type Strategy,
  type TyreCompound,
} from '../../../engine';
import { COMPOUND_NAMES, disqualifiedLine, PIT_RULES_GAP } from '../../shared/compounds';
import {
  lapsDownGap,
  lapTime,
  raceGap,
  NO_VALUE,
  percent,
  RETIREMENT_CAUSE_LABELS,
  secondsDifference,
} from '../../shared/format';
import { namesOf } from '../../shared/names';
import { damageFigureOf, type DamageFigure } from './timeline/damage';
import { driverCodesOf } from './timing-tower/driverCodes';
import { fastestLapsOf, lapTimesInMilliseconds, type FastestLap } from './timeline/fastestLaps';
import { fightBacksOf, type FightBack } from './timeline/fightBacks';
import { sectorCellsOf, type SectorCell, type SectorMark } from './timing-tower/sectorCells';
import { finalLapOf, lapsDownOf, stintsToFlag } from './timeline/lapsDown';
import { penaltyAtStopOn, pendingPenaltyAt, placeWithPenalties } from './timeline/penalties';
import {
  carStateAt,
  hasTakenFlag,
  lapStartInSeconds,
  pointTimeAt,
  raceAt,
  type CarTimeline,
  type RaceTimeline,
} from './timeline/raceTimeline';
import { isJustRestarted, redFlagAt, type RedFlagPeriod } from './timeline/redFlagPeriods';
import { isSlowedLap, safetyCarAt, type SafetyCarPeriod } from './timeline/safetyCarPeriods';
import { weatherStripView, type WeatherStripView } from './weather-strip/weatherStripView';
import { isTeamsChoice, lapBeforePenalty, playerCarAt, type RaceNow } from './pit-wall/teamStops';
import { raceForecastOf } from './timeline/rain';
import { stopBeforeForecast } from './timeline/weatherCalls';

export interface LiveRaceRow {
  /** Null for a car that has broken down, or that took the flag against the pit rules. */
  readonly position: number | null;
  /** Places gained from the grid so far: negative when lost. Null for a car with no position. */
  readonly placesGained: number | null;
  /** True for a car that took the flag against the pit rules: it has no position. */
  readonly disqualified: boolean;
  readonly driverId: string;
  readonly driverName: string;
  /** The driver's three letters in the tower, "LEC". */
  readonly driverCode: string;
  /** True for the car that has set the fastest lap of the race so far. */
  readonly fastestLap: boolean;
  /**
   * The time it has to give up for penalties, still to be served or added at the flag, in seconds. 0
   * for none, and for a car that is out or disqualified.
   */
  readonly penaltyInSeconds: number;
  /** True once a car has run its last lap. */
  readonly tookFlag: boolean;
  /** The winner's time for the whole race, "1:31:04.2", once they take the flag. Null otherwise. */
  readonly raceTime: string | null;
  /** For the team's colours. */
  readonly teamId: string;
  readonly teamName: string;
  readonly isPlayer: boolean;
  /**
   * The car's stints so far and the laps completed on each. Empty when it has none to show.
   * The last number is the age of the set it is on.
   */
  readonly stints: readonly Stint[];
  /** The compound the car is on, or ended on. Null when it has none to show. */
  readonly compound: TyreCompound | null;
  /** The laps completed on that set. */
  readonly tyreAge: number;
  /** S1, S2 and S3, in order: not set for a car that has broken down. */
  readonly sectors: readonly SectorCell[];
  /**
   * How long the car took over the last lap it completed, a stop's whole pit loss included:
   * NO_VALUE on the grid and for a car that has broken down.
   */
  readonly lastLap: string;
  /** Set when that lap is the fastest of the race so far, or else the driver's own best. */
  readonly lastLapBest: Extract<SectorMark, 'race-best' | 'personal-best'> | null;
  /**
   * Debug: what that lap would have been with nobody ahead, so what traffic cost is the difference.
   * NO_VALUE where `lastLap` is.
   */
  readonly cleanAirLap: string;
  /**
   * Debug: the chance of passing the car in the row above over a whole lap, if neither stops on
   * it, and how its lap compares to that car's without lap noise, with a minus when it is quicker
   * ("2.6% (-0.20 s)"). The gap it is worked out from is the one `interval` shows, so it changes
   * with it through the lap. A car too far behind to try has no chance, only the difference
   * ("- (-0.20 s)"). NO_VALUE for the leader, a car that has broken down, a car that has run every
   * lap, and every car while the safety car or a red flag is out, when nobody may pass.
   */
  readonly passChance: string;
  /**
   * Behind the car ahead, at the last timing point the car passed: NO_VALUE for the leader.
   * Negative ("-1.400 s") for a car passed since that point, which was still ahead there.
   */
  readonly interval: string;
  /**
   * Behind the leader, at the last timing point the car passed: NO_VALUE for the leader, the
   * lap it broke down on for a car that has ("Lap 34"), and PIT_RULES_GAP for a disqualified car.
   */
  readonly gap: string;
}

/**
 * What a stop is expected to cost the player over the race, "19.3 s", with a new front wing and any
 * penalty to serve.
 */
export interface StopCosts {
  /** The same figure the strategy screen gives, but for those two. */
  readonly racing: string;
  readonly behindSafetyCar: string;
}

/** The race's fastest lap so far. */
export interface FastestLapView {
  readonly driverName: string;
  readonly driverCode: string;
  /** For the team's colours. */
  readonly teamId: string;
  readonly isPlayer: boolean;
  /** "1:22.096". */
  readonly lapTime: string;
  /** The lap it was set on. */
  readonly lap: number;
}

/** Where the penalties still to be served would leave the player. */
export interface PlaceWithPenalties {
  /** "Est. P6 with penalties". */
  readonly line: string;
  /** How that compares with their place on the road. */
  readonly change: 'worse' | 'same' | 'better';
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
   * "Safety car" while it is out, and "Safety car in this lap" on the last lap before racing starts
   * again. Null otherwise, and at the flag.
   */
  readonly safetyCarLine: string | null;
  /**
   * "Red flag" from the call, "Race suspended" once the leader is in the pit lane, and "Standing
   * restart" for a few seconds from the restart. Null otherwise, and at the flag.
   */
  readonly redFlagLine: 'Red flag' | 'Race suspended' | 'Standing restart' | null;
  /** The lap the leader is on, for the progress bar: 0 on the grid, never past `laps`. */
  readonly lap: number;
  readonly laps: number;
  /** How wet the track is and, from lap 1, the forecast. */
  readonly weather: WeatherStripView;
  /**
   * The player's race as stints: the sets used so far and the stops still planned. Null once their
   * car has broken down.
   */
  readonly playerStints: readonly Stint[] | null;
  /**
   * The player's next planned stop, "Next stop: box on lap 24 for Hard", or that none is left, and
   * what becomes of a damaged front wing. A stop the forecast changed has what it was before. On
   * the grid of a wet or damp start, when the team plans the stops on lap 1, and from a red flag to
   * the restart, when the player does, it says so instead. Null once their car has broken down.
   */
  readonly planLine: string | null;
  /**
   * The place the player would have with every penalty still to be served added, their own or another
   * driver's. Null when they have none and no one else's changes it, and once every car is home.
   */
  readonly placeWithPenalties: PlaceWithPenalties | null;
  /** What damage costs the player's car. Null once it has broken down. */
  readonly damage: DamageFigure | null;
  /**
   * Running cars in race order, then the cars that broke down, the latest first. At the flag, the
   * cars that took it against the pit rules come last, disqualified, and the cars behind them
   * move up. Penalties never change it: only the result adds what was not served.
   */
  readonly rows: readonly LiveRaceRow[];
  /** Null before a lap is complete. The laps of cars that have since retired count. */
  readonly fastestLap: FastestLapView | null;
  /**
   * Why the player's car was disqualified, once it has taken the flag against the pit rules:
   * "Disqualified: raced on 1 compound, fewer than the 2 the pit rules require." Null otherwise.
   */
  readonly disqualifiedLine: string | null;
  /**
   * What the penalties added at the flag do to the player's place, once every car is home: "P1 over
   * the line, P4 with penalties added." Null when they leave it as it is.
   */
  readonly penaltiesLine: string | null;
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
  const circuitId = nextCircuitIdOf(season) ?? '';
  const circuit = byId(world.circuits, circuitId);
  const { running, retired } = raceAt(timeline, raceTimeInSeconds);
  const finished = raceTimeInSeconds >= timeline.finishInSeconds;
  /* At the flag, a car that broke the pit rules is disqualified: the cars behind it move up. */
  const { pitRules } = world.balance;
  const isDisqualified = ({ car, lapsCompleted }: (typeof running)[number]) => {
    const state = car.lapStates[lapsCompleted];
    return finished && state !== undefined && breaksPitRules(state, pitRules);
  };
  const classified = running.filter((runner) => !isDisqualified(runner));
  const disqualified = running.filter(isDisqualified);
  const leader = classified[0];
  const safetyCar = safetyCarAt(timeline.safetyCarPeriods, raceTimeInSeconds);
  const redFlag = redFlagAt(timeline.redFlagPeriods, raceTimeInSeconds);
  const sectorsOf = sectorCellsOf(running, retired, timeline);
  const codes = driverCodesOf(
    timeline.cars.map(({ entry }) => ({
      driverId: entry.driverId,
      name: names.driver(entry.driverId),
    })),
  );
  const fastestLap = fastestLapsOf(timeline)
    .filter(({ timeInSeconds }) => timeInSeconds <= raceTimeInSeconds)
    .at(-1);

  /* The fight-backs as the passes leave them, worked out once for each lap the cars are on. */
  const fightBacksByLap = new Map<number, ReadonlyMap<string, FightBack>>();

  const lapsDownByPlace = lapsDownOf(timeline, classified);
  const runningRows = classified.map(({ car, lapsCompleted, pointsPassed }, index) => {
    const ahead = classified[index - 1];
    const lapsDown = lapsDownByPlace[index] ?? 0;
    const state = carStateAt(car, lapsCompleted, raceTimeInSeconds);
    const timeAt = (other: CarTimeline) =>
      pointTimeAt(timeline, other, pointsPassed, raceTimeInSeconds) ?? 0;
    const intervalInSeconds = ahead ? timeAt(car) - timeAt(ahead.car) : null;
    const tookFlag = hasTakenFlag({ car, lapsCompleted });
    return {
      ...namesOfCar(car),
      tookFlag,
      raceTime:
        index === 0 && tookFlag ? raceTimeOf(car.lineTimesInSeconds[lapsCompleted] ?? 0) : null,
      position: index + 1,
      placesGained: (state?.gridSlot ?? index) - index,
      disqualified: false,
      penaltyInSeconds: pendingPenaltyAt(timeline, car.entry.driverId, raceTimeInSeconds),
      stints: stintsSoFar(state, lapsCompleted),
      ...tyreSetOf(state),
      sectors: sectorsOf(car.entry.driverId),
      lastLap: lastLapOf(car, lapsCompleted),
      lastLapBest: lastLapBestOf(timeline, car, lapsCompleted, fastestLap),
      cleanAirLap: cleanAirLapOf(state),
      passChance:
        ahead && intervalInSeconds !== null && !safetyCar && !redFlag && !tookFlag
          ? passChanceOf(
              car,
              lapsCompleted,
              ahead.car.lapStates[ahead.lapsCompleted],
              intervalInSeconds,
            )
          : NO_VALUE,
      interval: intervalInSeconds === null ? NO_VALUE : raceGap(intervalInSeconds),
      gap:
        !leader || index === 0
          ? NO_VALUE
          : lapsDown > 0
            ? lapsDownGap(lapsDown)
            : raceGap(timeAt(car) - timeAt(leader.car)),
    };
  });
  const retiredRows = retired.map((car) => ({
    ...namesOfCar(car),
    tookFlag: false,
    raceTime: null,
    position: null,
    placesGained: null,
    disqualified: false,
    penaltyInSeconds: 0,
    stints: stintsSoFar(car.lapStates.at(-1), car.lapStates.length - 1),
    ...tyreSetOf(car.lapStates.at(-1)),
    sectors: sectorsOf(car.entry.driverId),
    lastLap: NO_VALUE,
    lastLapBest: null,
    cleanAirLap: NO_VALUE,
    passChance: NO_VALUE,
    interval: NO_VALUE,
    gap: RETIREMENT_CAUSE_LABELS[car.retirementCause ?? 'mechanical'],
  }));
  const disqualifiedRows = disqualified.map(({ car, lapsCompleted }) => ({
    ...namesOfCar(car),
    tookFlag: false,
    raceTime: null,
    position: null,
    placesGained: null,
    disqualified: true,
    penaltyInSeconds: 0,
    stints: stintsSoFar(car.lapStates[lapsCompleted], lapsCompleted),
    ...tyreSetOf(car.lapStates[lapsCompleted]),
    sectors: sectorsOf(car.entry.driverId),
    lastLap: lastLapOf(car, lapsCompleted),
    lastLapBest: lastLapBestOf(timeline, car, lapsCompleted, fastestLap),
    cleanAirLap: cleanAirLapOf(car.lapStates[lapsCompleted]),
    passChance: NO_VALUE,
    interval: NO_VALUE,
    gap: PIT_RULES_GAP,
  }));

  const player = running.find(({ car }) => car.entry.driverId === playerDriverId);
  const playerCar = player && playerCarAt(timeline, player, { raceTimeInSeconds, started });
  const playerRow = runningRows.find((row) => row.isPlayer);
  const penalisedPlace = placeWithPenalties(
    timeline,
    classified,
    playerDriverId,
    raceTimeInSeconds,
  );
  const lap = finished
    ? timeline.laps
    : started
      ? Math.min((leader?.lapsCompleted ?? 0) + (isSuspended(redFlag) ? 0 : 1), timeline.laps)
      : 0;
  return {
    year: season.year,
    circuitName: names.circuit(circuitId),
    country: names.circuitCountry(circuitId),
    round: season.results.length + 1,
    rounds: season.calendar.length,
    lapLine: lapLineOf({ started, finished, lap, laps: timeline.laps }),
    safetyCarLine: safetyCar && !finished ? safetyCarLineOf(safetyCar, raceTimeInSeconds) : null,
    redFlagLine: finished ? null : redFlagLineOf(),
    planLine: !player
      ? null
      : redFlag
        ? 'You pick new tyres and the stops left once every car is in.'
        : planLineOf(playerCar, {
            timeline,
            lastLap: finalLapOf(timeline, running, playerDriverId),
            started,
            penaltyInSeconds: playerRow?.penaltyInSeconds ?? 0,
            balance: world.balance.damage,
          }),
    placeWithPenalties:
      playerRow && penalisedPlace !== null && !finished
        ? placeWithPenaltiesOf(playerRow, penalisedPlace)
        : null,
    damage: playerCar ? damageFigureOf(playerCar.damage) : null,
    lap,
    laps: timeline.laps,
    weather: weatherStripView(timeline, { lap, finished }, world.balance.tyres.wetTrack),
    playerStints: playerStintsOf(playerCar, finalLapOf(timeline, running, playerDriverId)),
    rows: [...runningRows, ...retiredRows, ...disqualifiedRows],
    fastestLap: fastestLap ? fastestLapViewOf(fastestLap) : null,
    disqualifiedLine: disqualifiedLineOf(
      disqualified.find(({ car }) => car.entry.driverId === playerDriverId),
    ),
    penaltiesLine:
      playerRow && penalisedPlace !== null && finished && penalisedPlace !== playerRow.position
        ? `P${playerRow.position} over the line, P${penalisedPlace} with penalties added.`
        : null,
    finished,
  };

  function isSuspended(period: RedFlagPeriod | undefined): boolean {
    return period !== undefined && raceTimeInSeconds >= period.suspendedAtInSeconds;
  }

  function redFlagLineOf(): LiveRaceView['redFlagLine'] {
    if (redFlag) return isSuspended(redFlag) ? 'Race suspended' : 'Red flag';
    const isRestart = isJustRestarted(timeline.redFlagPeriods, raceTimeInSeconds);
    return isRestart && !safetyCar ? 'Standing restart' : null;
  }

  function disqualifiedLineOf(runner: (typeof running)[number] | undefined): string | null {
    const state = runner?.car.lapStates[runner.lapsCompleted];
    if (!state) return null;
    return disqualifiedLine(compoundsUsed(state).length, pitRules.minimumDryCompounds);
  }

  /* A running car's odds of passing the car in the row above, from the gap between them. */
  function passChanceOf(
    car: CarTimeline,
    lapsCompleted: number,
    ahead: CarState | undefined,
    intervalInSeconds: number,
  ): string {
    const state = car.lapStates[lapsCompleted];
    if (!circuit || !state || !ahead) return NO_VALUE;
    const raceNow = timeline.raceStates[lapsCompleted];
    const weather = timeline.raceStates[0]?.weather;
    const { passChance, advantageInSeconds } = passOddsOnNextLap(
      { ...state, fightBack: fightBackOf(car.entry.driverId, lapsCompleted) },
      /* The engine reads the gap from the two race times. */
      { ...ahead, raceTimeInSeconds: state.raceTimeInSeconds - intervalInSeconds },
      {
        circuit,
        wetness: weather ? wetnessOnLap(weather, lapsCompleted + 1) : 0,
        isRestartLap: raceNow ? isRestartLap(raceNow, lapsCompleted + 1) : false,
      },
      world.balance,
    );
    const chance = passChance === null ? NO_VALUE : percent(passChance, 1);
    /* As a lap time: a car quicker than the one ahead takes less time, so it shows a minus. */
    return `${chance} (${secondsDifference(-advantageInSeconds)})`;
  }

  function fightBackOf(driverId: string, lapsCompleted: number): FightBack {
    if (!circuit) return undefined;
    let fightBacks = fightBacksByLap.get(lapsCompleted);
    if (!fightBacks) {
      fightBacks = fightBacksOf({
        timeline,
        lapsCompleted,
        raceTimeInSeconds,
        circuit,
        balance: world.balance,
      });
      fightBacksByLap.set(lapsCompleted, fightBacks);
    }
    return fightBacks.get(driverId);
  }

  function fastestLapViewOf({ driverId, lap, lapTimeInMilliseconds }: FastestLap): FastestLapView {
    return {
      driverName: names.driver(driverId),
      driverCode: codes.get(driverId) ?? '',
      teamId: timeline.cars.find(({ entry }) => entry.driverId === driverId)?.entry.teamId ?? '',
      isPlayer: driverId === playerDriverId,
      lapTime: lapTime(lapTimeInMilliseconds / 1000),
      lap,
    };
  }

  function namesOfCar({ entry }: CarTimeline) {
    return {
      driverId: entry.driverId,
      driverName: names.driver(entry.driverId),
      driverCode: codes.get(entry.driverId) ?? '',
      fastestLap: entry.driverId === fastestLap?.driverId,
      teamId: entry.teamId,
      teamName: names.team(entry.teamId),
      isPlayer: entry.driverId === playerDriverId,
    };
  }
}

/* A whole race's time, "1:31:04.2", or "58:12.7" under the hour. */
function raceTimeOf(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const hours = Math.floor(tenths / 36_000);
  const minutes = Math.floor(tenths / 600) % 60;
  const rest = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/*
 * How long a car took over its last completed lap: from the line before it, or the restart, to the
 * line after.
 */
function lastLapOf(car: CarTimeline, lapsCompleted: number): string {
  const start = lapStartInSeconds(car, lapsCompleted);
  const end = car.lineTimesInSeconds[lapsCompleted];
  return start === undefined || end === undefined ? NO_VALUE : lapTime(end - start);
}

/*
 * Whether a car's last completed lap is the race's fastest so far, or else its own best, of the laps
 * neither the safety car nor a red flag slowed.
 */
function lastLapBestOf(
  timeline: RaceTimeline,
  car: CarTimeline,
  lapsCompleted: number,
  fastestLap: FastestLap | undefined,
): LiveRaceRow['lastLapBest'] {
  if (lapsCompleted === 0) return null;
  if (fastestLap?.driverId === car.entry.driverId && fastestLap.lap === lapsCompleted) {
    return 'race-best';
  }
  const isSlowed = (lap: number) => isSlowedLap(timeline, lap, car.lineTimesInSeconds[lap] ?? 0);
  if (isSlowed(lapsCompleted)) return null;
  const lapTimes = lapTimesInMilliseconds(car, lapsCompleted);
  const racedLapTimes = lapTimes.filter((_, index) => !isSlowed(index + 1));
  return lapTimes.at(-1) === Math.min(...racedLapTimes) ? 'personal-best' : null;
}

/* The lap a car would have run in clean air last time round: none on the grid. */
function cleanAirLapOf(car: CarState | undefined): string {
  const seconds = car?.cleanAirLastLapInSeconds ?? null;
  return seconds === null ? NO_VALUE : lapTime(seconds);
}

/* A car's stints over the laps it has completed, from its starting compound and the stops it made. */
function stintsSoFar(car: CarState | undefined, lapsCompleted: number): readonly Stint[] {
  if (!car?.startingCompound) return [];
  const raced: Strategy = { startingCompound: car.startingCompound, stops: car.stopsMade };
  return stintsOf(raced, lapsCompleted);
}

/* The set of tyres a car is on. */
function tyreSetOf(car: CarState | undefined): Pick<LiveRaceRow, 'compound' | 'tyreAge'> {
  return {
    compound: car ? currentCompound(car) : null,
    tyreAge: car?.tyreAge ?? 0,
  };
}

/* A car's whole race as stints: the stops it has made, then the ones it still plans. */
function playerStintsOf(car: CarState | undefined, lastLap: number): readonly Stint[] | null {
  if (!car?.startingCompound) return null;
  const { startingCompound, stopsMade, plannedStops } = car;
  return stintsToFlag({ startingCompound, stops: [...stopsMade, ...plannedStops] }, lastLap);
}

/* Where the race is, from the lap the leader is on. */
function lapLineOf({
  started,
  finished,
  lap,
  laps,
}: {
  readonly started: boolean;
  readonly finished: boolean;
  readonly lap: number;
  readonly laps: number;
}): string {
  if (finished) return 'Finished';
  if (!started) return 'On the grid';
  return `Lap ${lap} of ${laps}`;
}

/* What the tower says while the safety car is out: racing is announced a lap ahead, as it goes in. */
function safetyCarLineOf(
  { lastLapStartsAtInSeconds, staysToFlag }: SafetyCarPeriod,
  raceTimeInSeconds: number,
): string {
  const isInThisLap = !staysToFlag && raceTimeInSeconds >= lastLapStartsAtInSeconds;
  return isInThisLap ? 'Safety car in this lap' : 'Safety car';
}

/* A stop's cost, "19.3 s". */
function stopCost(seconds: number): string {
  return `${seconds.toFixed(1)} s`;
}

/* Where the player would be with every penalty added: nothing to say when that changes nothing. */
function placeWithPenaltiesOf(
  { position, penaltyInSeconds }: { readonly position: number; readonly penaltyInSeconds: number },
  place: number,
): PlaceWithPenalties | null {
  if (penaltyInSeconds === 0 && place === position) return null;
  return {
    line: `Est. P${place} with penalties`,
    change: place > position ? 'worse' : place < position ? 'better' : 'same',
  };
}

/* The player's next planned stop, from their car as it is now, and any time they have to serve. */
function planLineOf(
  car: CarState | undefined,
  {
    timeline,
    lastLap,
    started,
    penaltyInSeconds,
    balance,
  }: {
    readonly timeline: RaceTimeline;
    /* The last lap the car runs as things stand: it makes no stop planned for later. */
    readonly lastLap: number;
    readonly started: boolean;
    readonly penaltyInSeconds: number;
    readonly balance: Career['world']['balance']['damage'];
  },
): string {
  const next = car?.plannedStops.find((stop) => stop.lap <= lastLap);
  const damage = car?.damage ?? null;
  const isWingDamaged = (damage?.frontWingInSecondsPerLap ?? 0) > 0;
  const hasPenalty = penaltyInSeconds > 0;
  if (!next && !started && isWetStart(timeline)) {
    return 'Your team plans the stops on lap 1, when the forecast comes in.';
  }
  if (!next) {
    const whatHappens = [
      ...(isWingDamaged ? ['the front wing stays as it is'] : []),
      ...(hasPenalty ? [`${penaltyInSeconds} s added at the flag`] : []),
    ].join(', ');
    return whatHappens === '' ? 'No more stops planned.' : `No more stops planned: ${whatHappens}.`;
  }
  const lapBefore = car ? lapBeforePenalty(car) : null;
  const lap = lapBefore === null ? `${next.lap}` : `${next.lap} (was ${lapBefore})`;
  const before =
    started && lapBefore === null ? stopBeforeForecast(timeline.forecastPlan, next) : null;
  const stop = `Next stop: box on lap ${lap} for ${COMPOUND_NAMES[next.compound]}${
    before === null ? '' : ` (was ${before})`
  }`;
  const isWingChanged =
    isWingDamaged && wingChangeInSeconds(damage, timeline.laps - next.lap, balance) > 0;
  if (!hasPenalty) {
    if (!isWingDamaged) return `${stop}.`;
    return `${stop}, ${isWingChanged ? 'with' : 'without'} a new front wing.`;
  }
  /* "New wing" for short beside a penalty, so the line stays one line. */
  const penalty = `the ${penaltyInSeconds} s penalty`;
  if (!isWingDamaged) return `${stop}, to serve ${penalty}.`;
  return isWingChanged
    ? `${stop}, with a new wing and ${penalty}.`
    : `${stop}, with ${penalty} but no new wing.`;
}

/* The track is wet or damp as the race starts, so the team plans the stops on lap 1. */
function isWetStart(timeline: RaceTimeline): boolean {
  return wetnessOnLap(raceForecastOf(timeline), 1) > 0;
}

/** The player's pit panel: what a call now is for, and what the car is on. */
export interface PitCallView {
  /** The lap a call made now is for, or null when no call can be made. */
  readonly callLap: number | null;
  /** "Box this lap" or "Box next lap"; null when no call can be made. */
  readonly heading: string | null;
  /** The compound the car boxes for on that lap, or null when it stays out. */
  readonly boxFor: TyreCompound | null;
  /**
   * "Boxing this lap for Hard." or "Staying out next lap.", as "Your team is boxing this lap for
   * Hard." or "Your team is staying out this lap." when the team has settled it itself, about the
   * weather, the safety car, damage or a penalty; null when no call can be made.
   */
  readonly callLine: string | null;
  /**
   * Who settled it: "Team’s choice" or "Your choice", or "As planned" for a stop that was due then
   * anyway. Null when no call can be made.
   */
  readonly chosenBy: string | null;
  /**
   * "On Soft, 14 laps old, before its cliff until lap 22.", that it is past its cliff or lasts to the
   * flag, or that one is blown.
   */
  readonly tyresLine: string | null;
  /** A warning when the plan no longer meets the pit rules' compounds; null when it does. */
  readonly warningLine: string | null;
  /**
   * What a stop called for now is expected to cost over the race, "19.3 s". Null with none left to
   * make: once the car has taken the flag, or retired.
   */
  readonly stopCost: string | null;
  /** What it usually costs, "usually 19.3 s", while the safety car makes it less. Null otherwise. */
  readonly stopCostNote: string | null;
  /** What that takes in besides the stop itself: "incl. new wing + 5 s penalty". Null for nothing. */
  readonly stopCostIncludes: string | null;
  /** True when the safety car makes that less than usual. */
  readonly isStopCheaper: boolean;
  /** The same stop when raced and with the safety car out, whichever it is now, for the toasts. */
  readonly stopCosts: StopCosts;
}

/**
 * The player's pit panel at `raceTimeInSeconds`, for a call made now being for `callLap`, with the
 * compound the car boxes for on that lap, as on a lap the plan stops. It warns when the compounds used
 * and planned fall short of the pit rules, and more strongly on the last lap a stop can be made, but
 * not on the grid of a wet or damp start, where the stops are still to be planned.
 */
export function pitCallView(
  career: Career,
  timeline: RaceTimeline,
  { raceTimeInSeconds, started }: RaceNow,
  callLap: number | null,
  calls: readonly RaceCall[],
): PitCallView {
  const { world, season, playerDriverId } = career;
  const circuitId = nextCircuitIdOf(season) ?? '';
  const circuit = byId(world.circuits, circuitId);
  const { running } = raceAt(timeline, raceTimeInSeconds);
  const player = running.find(({ car }) => car.entry.driverId === playerDriverId);
  const lastLap = finalLapOf(timeline, running, playerDriverId);
  const car = player && playerCarAt(timeline, player, { raceTimeInSeconds, started });
  const wingChange = wingChangeAtStopInSeconds();
  const penalty = penaltyAtNextStopInSeconds();
  /* What a stop takes on top of a normal one, whether the safety car is out or not. */
  const extra = wingChange + penalty;
  const cost = { stopCosts: stopCostsOf(), ...stopCostOf() };
  const boxFor =
    callLap === null
      ? null
      : (car?.plannedStops.find((stop) => stop.lap === callLap)?.compound ?? null);
  if (!player || !car || callLap === null || !circuit) {
    return {
      callLap: null,
      heading: null,
      boxFor: null,
      callLine: null,
      chosenBy: null,
      tyresLine: null,
      warningLine: null,
      ...cost,
    };
  }

  const when = callLap === player.lapsCompleted + 1 ? 'this lap' : 'next lap';
  const isCalled = calls.some((call) => call.lap === callLap);
  const isBoxingForPenalty =
    boxFor !== null &&
    lapBeforePenalty(car) !== null &&
    car.stopForPenalty?.lap === callLap &&
    !isCalled;
  const isTeamsIdea =
    isBoxingForPenalty ||
    (started && isTeamsChoice(timeline, player.car, calls, { lap: callLap, raceTimeInSeconds }));
  const isAsPlanned = boxFor !== null && !isTeamsIdea;
  const doing = `${boxFor === null ? 'staying out' : 'boxing'} ${when}${
    boxFor === null ? '' : ` for ${COMPOUND_NAMES[boxFor]}`
  }.`;
  const compound = currentCompound(car);
  const cliffLap = lastLapBeforeCliff(car, player.lapsCompleted, circuit, world.balance.tyres);
  const age = `${car.tyreAge} ${car.tyreAge === 1 ? 'lap' : 'laps'} old`;
  const isTyreBlown = (car.damage?.blownTyreInSecondsPerLap ?? 0) > 0;
  const tyresLine =
    compound === null
      ? null
      : isTyreBlown
        ? 'New tyres fix the blown one.'
        : cliffLap !== null && cliffLap >= lastLap
          ? `On ${COMPOUND_NAMES[compound]}, ${age}. They last to the flag.`
          : cliffLap !== null && cliffLap > player.lapsCompleted
            ? `On ${COMPOUND_NAMES[compound]}, ${age}, before its cliff until lap ${cliffLap}.`
            : `On ${COMPOUND_NAMES[compound]}, ${age}, past its cliff: every lap now costs more.`;

  const { pitRules } = world.balance;
  const used = compoundsUsed(car);
  const planned = [...used, ...car.plannedStops.map((stop) => stop.compound)];
  const lastLapToStop = lastLap - 1;
  const areStopsToCome = !started && isWetStart(timeline);
  let warningLine: string | null = null;
  if (areStopsToCome) {
    warningLine = null;
  } else if (!meetsCompoundRule(used, pitRules) && callLap === lastLapToStop && boxFor === null) {
    warningLine = 'Last lap to stop: box now, or the car is disqualified at the flag.';
  } else if (!meetsCompoundRule(planned, pitRules)) {
    warningLine = `The plan races on fewer than ${pitRules.minimumDryCompounds} compounds: the car will be disqualified at the flag.`;
  }

  return {
    callLap,
    heading: `Box ${when}`,
    boxFor,
    callLine: isTeamsIdea
      ? `Your team is ${doing}`
      : doing.charAt(0).toUpperCase() + doing.slice(1),
    chosenBy: isCalled ? 'Your choice' : isAsPlanned ? 'As planned' : 'Team’s choice',
    tyresLine,
    warningLine,
    ...cost,
  };

  /* How much longer a stop called for now takes for a new front wing. */
  function wingChangeAtStopInSeconds(): number {
    if (!player || !car) return 0;
    const thisLap = player.lapsCompleted + 1;
    const stopLap = callLap ?? thisLap;
    /* A stop on this lap may put the damage right before the next one. */
    const damage =
      stopLap > thisLap ? (player.car.lapStates[stopLap - 1]?.damage ?? null) : car.damage;
    return wingChangeInSeconds(damage, timeline.laps - stopLap, world.balance.damage);
  }

  /* How much longer it takes for the penalties the car has to serve. */
  function penaltyAtNextStopInSeconds(): number {
    if (!player) return 0;
    const stopLap = callLap ?? player.lapsCompleted + 1;
    return penaltyAtStopOn(timeline, playerDriverId, { stopLap, raceTimeInSeconds });
  }

  function stopCostsOf(): StopCosts {
    if (!circuit) return { racing: NO_VALUE, behindSafetyCar: NO_VALUE };
    const behindSafetyCar = safetyCarStopCostInSeconds(circuit, world.balance, {
      isOutLapRaced: false,
    });
    return {
      racing: stopCost(stopCostInSeconds(circuit, world.balance.tyres) + extra),
      behindSafetyCar: stopCost(behindSafetyCar + extra),
    };
  }

  function stopCostOf(): Pick<
    PitCallView,
    'stopCost' | 'stopCostNote' | 'stopCostIncludes' | 'isStopCheaper'
  > {
    if (!player || !car || !circuit || hasTakenFlag(player)) {
      return { stopCost: null, stopCostNote: null, stopCostIncludes: null, isStopCheaper: false };
    }
    const included = [
      ...(wingChange > 0 ? ['new wing'] : []),
      ...(penalty > 0 ? [`${penalty} s penalty`] : []),
    ].join(' + ');
    const stopCostIncludes = included === '' ? null : `incl. ${included}`;
    const safetyCar = safetyCarAt(timeline.safetyCarPeriods, raceTimeInSeconds);
    /* A car past the pit entry on the safety car's last lap can only stop once racing is back on. */
    const isStopCheaper =
      safetyCar !== undefined && callLap !== null && callLap <= safetyCar.lastLap;
    const usual = stopCostInSeconds(circuit, world.balance.tyres) + extra;
    if (!isStopCheaper) {
      return { stopCost: stopCost(usual), stopCostNote: null, stopCostIncludes, isStopCheaper };
    }
    const cheaper =
      safetyCarStopCostInSeconds(circuit, world.balance, {
        isOutLapRaced: callLap === safetyCar.lastLap,
      }) + extra;
    return {
      stopCost: stopCost(cheaper),
      stopCostNote: `usually ${stopCost(usual)}`,
      stopCostIncludes,
      isStopCheaper,
    };
  }
}
