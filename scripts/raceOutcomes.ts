/**
 * How the races of simulated seasons play out: wins from pole and from the front row, places moved
 * from the grid, cars not classified, contact, damage, penalties, driver errors, overtakes, traffic,
 * gaps and the AI's undercuts, with dry and wet races counted apart.
 *
 * What a result does not keep (contacts, damage, driver errors, overtakes, cars held up, lead changes and undercuts) needs the laps,
 * so each race is run again, lap by lap, and must end in the very result the season recorded.
 */
import { isDeepStrictEqual } from 'node:util';
import type { World } from '../engine';
import {
  aiStrategies,
  createRace,
  followingGapOf,
  pendingPenaltyInSeconds,
  pitStopsOf,
  raceResultOf,
  lapsToFlag,
  strategyOfCode,
  type CarState,
  type RaceResult,
  type RaceState,
} from '../engine/racing';
import { CLOSE_GAP_IN_SECONDS } from './callPolicies';
import { damageOnLastLapOf, damageOutcomesOf, type DamageOutcomes } from './damageOutcomes';
import { penaltyOutcomesOf } from './penaltyOutcomes';
import { seasonRaces, type SeasonRace } from './seasonRaces';
import { contactsOf, passesOf, RETAKE_PACE_BANDS, retakesOf } from './retakes';
import { median } from './stats';
import { weatherOutcomesOf } from './weatherOutcomes';
import { aheadOnceBothStopped, GAP_BANDS, gapBandOf } from './pitstopBattles';

export interface RaceOutcomes {
  readonly races: number;
  /** Share of races won from pole, the first grid slot. */
  readonly poleWinShare: number;
  /** Share of races won from the first or second grid slot. */
  readonly frontRowWinShare: number;
  /** Share of races won by the car with the best race pace on the day, noise included. */
  readonly fastestCarWinShare: number;
  /** How many places, either way, a classified finisher ends from where they started. */
  readonly averagePlacesMoved: number;
  /** Share of starters that did not finish. */
  readonly notClassifiedShare: number;
  /** Moves that ended in contact, a race. */
  readonly contactsPerRace: number;
  /** Cars contact retired, a race. */
  readonly crashRetirementsPerRace: number;
  /** Damage from contact and the stops it led to, each a race (see damageOutcomes.ts). */
  readonly damagePerRace: DamageOutcomes;
  /** Penalties for contact, and what they did to the results (see penaltyOutcomes.ts). */
  readonly penalties: {
    readonly perRace: number;
    readonly perDriverSeason: number;
    /** Shares of the penalties given: null when there were none. The last four add up to 1. */
    readonly shares: {
      readonly forRetiringContact: number;
      readonly servedRacing: number;
      readonly servedWithSafetyCar: number;
      readonly addedAtFlag: number;
      readonly neverCounted: number;
    } | null;
    /** Shares of the races in which those added at the flag changed the order, the podium or the winner. */
    readonly orderChangeShare: number;
    readonly podiumChangeShare: number;
    readonly winnerChangeShare: number;
  };
  /** Drivers' own errors, a race: those that only cost time and those that retired the car. */
  readonly driverErrorsPerRace: number;
  /** Those of them that were wide moments, a race. */
  readonly wideMomentsPerRace: number;
  /** Cars their driver's own error retired, a race. */
  readonly errorRetirementsPerRace: number;
  readonly safetyCarsPerRace: number;
  readonly redFlagsPerRace: number;
  /** Share of races with at least one red flag. */
  readonly redFlagRaceShare: number;
  /** Share of races with at least one safety car. */
  readonly safetyCarRaceShare: number;
  /** Share of the cars running with a safety car out that stopped under it: null with none. */
  readonly safetyCarStopShare: number | null;
  /**
   * Passes a race from lap 2 on. With battles it counts every pass where it happens, so a place
   * taken and taken back counts twice; without them it is the net figure below.
   */
  readonly overtakesPerRace: number;
  /** Pairs of cars that swapped places on track between the ends of a lap, a race from lap 2 on. */
  readonly netOvertakesPerRace: number;
  /**
   * Share of the places a quicker car lost to a slower one that it took back within
   * `RETAKE_LAPS` laps, not counting those contact cut short (see `retakesOf`): null when there is
   * none to count, as in races without battles.
   */
  readonly retakeShare: number | null;
  /** The same by how much quicker the passed car was, for the bands of `RETAKE_PACE_BANDS`. */
  readonly retakesByPace: readonly {
    readonly paceBand: string;
    readonly chances: number;
    readonly retakeShare: number;
  }[];
  /** Share of passes that carry on a fight in an unwanted way (see `retakesOf`). */
  readonly unwantedSwapShare: number;
  /** The net figure with lap 1 included. */
  readonly netOvertakesPerRaceWithLapOne: number;
  /** Share of the running cars' laps that ended held up behind the car ahead. */
  readonly heldUpShare: number;
  /** Changes of leader a race from lap 2 on, on track or through stops. */
  readonly leadChangesPerRace: number;
  /** Medians over the races, from the winner, in seconds. */
  readonly winningMarginInSeconds: number;
  readonly gapToTenthInSeconds: number;
  /** Races won by the number of stops the winner made. */
  readonly winnersByStops: {
    readonly one: number;
    readonly two: number;
    readonly threeOrMore: number;
  };
  /** The AI cars' undercuts (see `undercutsOf`), by gap to the target. */
  readonly undercuts: readonly {
    readonly gapBand: string;
    readonly attempts: number;
    readonly successShare: number;
  }[];
  /** What the weather did to these races (see weatherOutcomes.ts). */
  readonly weather: {
    readonly racesPerSeason: number;
    /** Shares of these races that are wet as they start, and on every lap. */
    readonly wetStartShare: number;
    readonly wetThroughoutShare: number;
    /** Shares of the running cars' laps on tyres too dry, and too wet, for the track. */
    readonly tooDryTyresShare: number;
    readonly tooWetTyresShare: number;
    readonly stopsPerCar: number;
    /** Cars disqualified for breaking the pit rules, a race. */
    readonly disqualifiedPerRace: number;
  };
}

/** The outcomes of dry races and of wet ones: null when there were none of them. */
export interface RaceOutcomesByWeather {
  /** Races with no wet lap. The track may still have been damp. */
  readonly dry: RaceOutcomes | null;
  /** Races with a lap on which intermediates were quicker than slicks. */
  readonly wet: RaceOutcomes | null;
}

/**
 * The outcomes of every race of `seasons` independent seed-year seasons, from seeds `firstSeed` on,
 * the same seasons `summarise` reads.
 */
export function raceOutcomes(
  world: World,
  seasons: number,
  firstSeed: number,
): RaceOutcomesByWeather {
  const dry = raceTally(world, seasons);
  const wet = raceTally(world, seasons);
  for (const race of seasonRaces(world, seasons, firstSeed, { checkPlayerPlan: false })) {
    const tally = race.result.details?.wetRace ? wet : dry;
    tally.add(race);
  }
  return { dry: dry.outcomes(), wet: wet.outcomes() };
}

interface RaceTally {
  readonly add: (race: SeasonRace) => void;
  /** The outcomes of the races added so far: null for none. */
  readonly outcomes: () => RaceOutcomes | null;
}

/* Counts the outcomes of some of the races of `seasons` seasons. */
function raceTally(world: World, seasons: number): RaceTally {
  let races = 0;
  let poleWins = 0;
  let frontRowWins = 0;
  let fastestCarWins = 0;
  let placesMoved = 0;
  let finishes = 0;
  let starters = 0;
  let notClassified = 0;
  let contacts = 0;
  let crashRetirements = 0;
  const damage = {
    carsCarryingOn: 0,
    carsDamaged: 0,
    permanent: 0,
    frontWing: 0,
    blownTyre: 0,
    unplannedStops: 0,
    newFrontWings: 0,
  };
  const penalties = {
    given: 0,
    forRetiringContact: 0,
    servedRacing: 0,
    servedWithSafetyCar: 0,
    addedAtFlag: 0,
    neverCounted: 0,
    orderChanges: 0,
    podiumChanges: 0,
    winnerChanges: 0,
  };
  let driverErrors = 0;
  let wideMoments = 0;
  let errorRetirements = 0;
  let safetyCars = 0;
  let safetyCarRaces = 0;
  let redFlags = 0;
  let redFlagRaces = 0;
  const safetyCarStops = { cars: 0, stopped: 0 };
  let overtakes = 0;
  let overtakesOnLapOne = 0;
  let heldUp = 0;
  let runningCarLaps = 0;
  let leadChanges = 0;
  const winningMargins: number[] = [];
  const gapsToTenth: number[] = [];
  const winnersByStops = { one: 0, two: 0, threeOrMore: 0 };
  const undercuts: Undercut[] = [];
  let moves = 0;
  let retakeChances = 0;
  let retaken = 0;
  let unwantedSwaps = 0;
  const bandTotals = RETAKE_PACE_BANDS.map(() => ({ chances: 0, retaken: 0 }));
  const weather = {
    wetStarts: 0,
    wetThroughout: 0,
    tooDryCarLaps: 0,
    tooWetCarLaps: 0,
    stops: 0,
    disqualified: 0,
  };

  const add = ({ raceInput, result }: SeasonRace) => {
    const laps = replayedLaps(raceInput, result);
    laps.slice(1).forEach((after, index) => {
      const before = laps[index];
      if (!before) return;
      const passes = onTrackPasses(before, after);
      overtakes += passes;
      if (after.lapsCompleted === 1) overtakesOnLapOne += passes;
      else if (before.cars[0]?.entry.driverId !== after.cars[0]?.entry.driverId) leadChanges += 1;
      heldUp += heldUpCars(after, (car) =>
        followingGapOf(after, after.lapsCompleted, car, raceInput.balance.overtaking),
      );
      runningCarLaps += carsThatRanLastLap(after).length;
    });
    undercuts.push(...undercutsOf(laps));
    const stopsByPeriod = safetyCarStopsOf(laps);
    safetyCars += stopsByPeriod.length;
    if (stopsByPeriod.length > 0) safetyCarRaces += 1;
    const raceRedFlags = result.details?.redFlags.length ?? 0;
    redFlags += raceRedFlags;
    if (raceRedFlags > 0) redFlagRaces += 1;
    for (const { cars, stopped } of stopsByPeriod) {
      safetyCarStops.cars += cars;
      safetyCarStops.stopped += stopped;
    }
    const raceDamage = damageOutcomesOf(laps);
    damage.carsCarryingOn += raceDamage.carsCarryingOn;
    damage.carsDamaged += raceDamage.carsDamaged;
    damage.permanent += raceDamage.permanent;
    damage.frontWing += raceDamage.frontWing;
    damage.blownTyre += raceDamage.blownTyre;
    damage.unplannedStops += raceDamage.unplannedStops;
    damage.newFrontWings += raceDamage.newFrontWings;
    const racePenalties = penaltyOutcomesOf(result, raceInput.balance.penalties);
    penalties.given += racePenalties.given;
    penalties.forRetiringContact += racePenalties.forRetiringContact;
    penalties.servedRacing += racePenalties.servedRacing;
    penalties.servedWithSafetyCar += racePenalties.servedWithSafetyCar;
    penalties.addedAtFlag += racePenalties.addedAtFlag;
    penalties.neverCounted += racePenalties.neverCounted;
    if (racePenalties.changesOrder) penalties.orderChanges += 1;
    if (racePenalties.changesPodium) penalties.podiumChanges += 1;
    if (racePenalties.changesWinner) penalties.winnerChanges += 1;
    const passes = passesOf(laps, raceInput.balance);
    const raceContacts = contactsOf(laps);
    /* Retakes leave out what any incident cut short, but only contact counts as contact. */
    const incidents = laps.flatMap(({ lastLapIncidents = [] }) => lastLapIncidents);
    contacts += incidents.filter(({ kind }) => kind === 'contact').length;
    driverErrors += incidents.filter(({ kind }) => kind !== 'contact').length;
    wideMoments += incidents.filter(({ kind }) => kind === 'wide-moment').length;
    const retirementCauses = result.details?.retirementCauses ?? [];
    crashRetirements += retirementCauses.filter((cause) => cause === 'crash').length;
    errorRetirements += retirementCauses.filter((cause) => cause === 'error').length;
    const retakes = retakesOf(passes, raceContacts);
    moves += passes.length;
    retakeChances += retakes.chances;
    retaken += retakes.retaken;
    unwantedSwaps += retakes.unwantedSwaps;
    retakes.byPaceBand.forEach((band, index) => {
      const total = bandTotals[index];
      if (!total) return;
      total.chances += band.chances;
      total.retaken += band.retaken;
    });

    const [, secondGap, ...laterGaps] = result.details?.gapsToLeaderInSeconds ?? [];
    if (secondGap !== undefined) winningMargins.push(secondGap);
    /* The tenth car's gap: the eighth after the first two. A lapped car's is not to the winner. */
    const tenthGap = laterGaps[7];
    if (tenthGap !== undefined && result.details?.lapsDown[9] === 0) gapsToTenth.push(tenthGap);
    const winnerCode = result.details?.strategyCodes[0];
    if (winnerCode !== undefined) {
      const { length } = pitStopsOf(strategyOfCode(winnerCode).stops);
      winnersByStops[length <= 1 ? 'one' : length === 2 ? 'two' : 'threeOrMore'] += 1;
    }

    const raceWeather = weatherOutcomesOf(laps, raceInput.balance.tyres.wetTrack);
    if (raceWeather.startsWet) weather.wetStarts += 1;
    if (raceWeather.isWetThroughout) weather.wetThroughout += 1;
    weather.tooDryCarLaps += raceWeather.tooDryCarLaps;
    weather.tooWetCarLaps += raceWeather.tooWetCarLaps;
    weather.stops += raceWeather.stops;
    weather.disqualified += result.disqualified?.length ?? 0;

    races += 1;
    const winnerStart = result.grid.findIndex(
      (car) => car.driverId === result.classified[0]?.driverId,
    );
    if (winnerStart === 0) poleWins += 1;
    if (winnerStart === 0 || winnerStart === 1) frontRowWins += 1;
    const winnerId = result.classified[0]?.driverId;
    if (winnerId !== undefined && winnerId === fastestDriverOf(laps[0])) fastestCarWins += 1;
    result.classified.forEach(({ driverId }, finish) => {
      const start = result.grid.findIndex((car) => car.driverId === driverId);
      placesMoved += Math.abs(start - finish);
      finishes += 1;
    });
    starters += result.grid.length;
    notClassified += result.retired.length;
  };

  const outcomes = (): RaceOutcomes => ({
    races,
    poleWinShare: poleWins / races,
    frontRowWinShare: frontRowWins / races,
    fastestCarWinShare: fastestCarWins / races,
    averagePlacesMoved: placesMoved / finishes,
    notClassifiedShare: notClassified / starters,
    contactsPerRace: contacts / races,
    crashRetirementsPerRace: crashRetirements / races,
    damagePerRace: {
      carsCarryingOn: damage.carsCarryingOn / races,
      carsDamaged: damage.carsDamaged / races,
      permanent: damage.permanent / races,
      frontWing: damage.frontWing / races,
      blownTyre: damage.blownTyre / races,
      unplannedStops: damage.unplannedStops / races,
      newFrontWings: damage.newFrontWings / races,
    },
    penalties: {
      perRace: penalties.given / races,
      /* Penalties for each start, times the races in a season. */
      perDriverSeason: (penalties.given / starters) * world.circuits.length,
      shares:
        penalties.given === 0
          ? null
          : {
              forRetiringContact: penalties.forRetiringContact / penalties.given,
              servedRacing: penalties.servedRacing / penalties.given,
              servedWithSafetyCar: penalties.servedWithSafetyCar / penalties.given,
              addedAtFlag: penalties.addedAtFlag / penalties.given,
              neverCounted: penalties.neverCounted / penalties.given,
            },
      orderChangeShare: penalties.orderChanges / races,
      podiumChangeShare: penalties.podiumChanges / races,
      winnerChangeShare: penalties.winnerChanges / races,
    },
    driverErrorsPerRace: driverErrors / races,
    wideMomentsPerRace: wideMoments / races,
    errorRetirementsPerRace: errorRetirements / races,
    safetyCarsPerRace: safetyCars / races,
    safetyCarRaceShare: safetyCarRaces / races,
    redFlagsPerRace: redFlags / races,
    redFlagRaceShare: redFlagRaces / races,
    safetyCarStopShare:
      safetyCarStops.cars === 0 ? null : safetyCarStops.stopped / safetyCarStops.cars,
    overtakesPerRace:
      (world.balance.overtaking.battles ? moves : overtakes - overtakesOnLapOne) / races,
    netOvertakesPerRace: (overtakes - overtakesOnLapOne) / races,
    retakeShare: retakeChances === 0 ? null : retaken / retakeChances,
    retakesByPace: RETAKE_PACE_BANDS.map(({ label }, index) => {
      const { chances, retaken: taken } = bandTotals[index] ?? { chances: 0, retaken: 0 };
      return { paceBand: label, chances, retakeShare: chances === 0 ? 0 : taken / chances };
    }),
    unwantedSwapShare: moves === 0 ? 0 : unwantedSwaps / moves,
    netOvertakesPerRaceWithLapOne: overtakes / races,
    heldUpShare: heldUp / runningCarLaps,
    leadChangesPerRace: leadChanges / races,
    winningMarginInSeconds: median(winningMargins),
    gapToTenthInSeconds: median(gapsToTenth),
    winnersByStops,
    undercuts: GAP_BANDS.map(({ label }) => {
      const inBand = undercuts.filter((undercut) => gapBandOf(undercut.gapInSeconds) === label);
      const successes = inBand.filter((undercut) => undercut.succeeded).length;
      return {
        gapBand: label,
        attempts: inBand.length,
        successShare: inBand.length === 0 ? 0 : successes / inBand.length,
      };
    }),
    weather: {
      racesPerSeason: races / seasons,
      wetStartShare: weather.wetStarts / races,
      wetThroughoutShare: weather.wetThroughout / races,
      tooDryTyresShare: weather.tooDryCarLaps / runningCarLaps,
      tooWetTyresShare: weather.tooWetCarLaps / runningCarLaps,
      stopsPerCar: weather.stops / starters,
      disqualifiedPerRace: weather.disqualified / races,
    },
  });
  return { add, outcomes: () => (races === 0 ? null : outcomes()) };
}

/*
 * The race of `result` run again from what it was raced from, with the AI strategies. The race
 * after each lap, the start first. Throws unless it ends in the result the season recorded.
 */
function replayedLaps(raceInput: SeasonRace['raceInput'], result: RaceResult): RaceState[] {
  const { balance } = raceInput;
  const start = createRace({ ...raceInput, strategies: aiStrategies(raceInput) });
  const laps = lapsToFlag(start, balance);
  const replayed = raceResultOf(laps.at(-1) ?? start, result.qualifyingFailures ?? [], balance);
  if (!isDeepStrictEqual(replayed, result)) {
    throw new Error(`The race at ${result.circuitId} did not replay as the season ran it`);
  }
  return laps;
}

/** The driver whose car has the best race pace, the better grid slot first on equal pace. */
export function fastestDriverOf(race: RaceState | undefined): string | undefined {
  const [first, ...others] = race?.cars ?? [];
  if (!first) return undefined;
  return others.reduce((fastest, car) => (car.racePace > fastest.racePace ? car : fastest), first)
    .entry.driverId;
}

/* The cars that completed the race's last lap so far, in running order. */
function carsThatRanLastLap({ cars, lapsCompleted }: RaceState): readonly CarState[] {
  return cars.filter((car) => car.lapsCompleted === lapsCompleted);
}

/** The running cars that ended the lap held up: exactly their following gap behind the car ahead. */
export function heldUpCars(
  race: RaceState,
  followingGapInSecondsOf: (car: RaceState['cars'][number]) => number,
): number {
  const running = carsThatRanLastLap(race);
  return running.filter((car, place) => {
    const ahead = running[place - 1];
    if (!ahead) return false;
    const gapInSeconds = car.raceTimeInSeconds - ahead.raceTimeInSeconds;
    /* Leeway for the rounding of adding the gap to a race time. */
    return Math.abs(gapInSeconds - followingGapInSecondsOf(car)) < 1e-6;
  }).length;
}

/** For each safety car of a race, the cars still running at its end and how many stopped under it. */
export function safetyCarStopsOf(
  laps: readonly RaceState[],
): readonly { readonly cars: number; readonly stopped: number }[] {
  /* As the race ends: a safety car may stay out longer than it was called for. */
  return (laps.at(-1)?.safetyCars ?? []).map(({ calledOnLap, lastLap }) => {
    const atItsEnd = laps[lastLap];
    const running = atItsEnd ? carsThatRanLastLap(atItsEnd) : [];
    const stopped = running.filter((car) =>
      pitStopsOf(car.stopsMade).some(({ lap }) => lap >= calledOnLap && lap <= lastLap),
    );
    return { cars: running.length, stopped: stopped.length };
  });
}

/** One car stopping while the car directly ahead of it stays out. */
export interface Undercut {
  /** The gap to the car ahead at the start of the in-lap, in seconds. */
  readonly gapInSeconds: number;
  /** Whether the car was ahead once both had stopped. */
  readonly succeeded: boolean;
}

/**
 * Every undercut of a race: a car stops while the car directly ahead, close enough for a call
 * policy to aim at and with as many stops made, stays out and stops on a later lap. Left out when
 * either car breaks down before both have stopped, and for stops with the safety car out, which
 * follow it rather than a rival. Also left out when the safety car comes out between the two stops,
 * as the cheaper second stop decides it, when a red flag stops the race by then, when either car has
 * damage before both have stopped, and when either serves a penalty at its stop: those change when a
 * car stops, how long it takes or how quick the car is. `laps[i]` is the race after i laps.
 */
export function undercutsOf(laps: readonly RaceState[]): Undercut[] {
  return laps.slice(1).flatMap((after, index) => {
    const before = laps[index];
    if (!before || after.safetyCar) return [];
    const lap = index + 1;
    const stopsIn = (race: RaceState, driverId: string) =>
      pitStopsOf(race.cars.find((car) => car.entry.driverId === driverId)?.stopsMade ?? []).length;
    return before.cars.flatMap((car, place) => {
      const target = before.cars[place - 1];
      if (!target || car.retiredOnLap !== null || target.retiredOnLap !== null) return [];
      const { driverId } = car.entry;
      const targetDriverId = target.entry.driverId;
      const gapInSeconds = car.raceTimeInSeconds - target.raceTimeInSeconds;
      const stops = pitStopsOf(car.stopsMade).length;
      if (gapInSeconds > CLOSE_GAP_IN_SECONDS || stopsIn(before, targetDriverId) !== stops)
        return [];
      if (stopsIn(after, driverId) === stops || stopsIn(after, targetDriverId) !== stops) return [];
      const targetStopLap = laps.findIndex((race) => stopsIn(race, targetDriverId) > stops);
      if (targetStopLap < 0) return [];
      const { safetyCars = [], redFlags = [] } = laps.at(-1) ?? {};
      const isInterrupted =
        safetyCars.some(({ calledOnLap }) => calledOnLap > lap && calledOnLap <= targetStopLap) ||
        redFlags.some(
          ({ calledOnLap, stoppedAfterLap }) =>
            stoppedAfterLap >= lap && calledOnLap <= targetStopLap,
        );
      if (isInterrupted) return [];
      const lapsToBothStops = laps.slice(index, targetStopLap + 1);
      if (hasDamageIn(lapsToBothStops, driverId)) return [];
      if (hasDamageIn(lapsToBothStops, targetDriverId)) return [];
      if (servesPenaltyOn(laps, lap, driverId)) return [];
      if (servesPenaltyOn(laps, targetStopLap, targetDriverId)) return [];
      const succeeded = aheadOnceBothStopped(laps, lap, driverId, targetDriverId);
      return succeeded === null ? [] : [{ gapInSeconds, succeeded }];
    });
  });
}

/*
 * Whether a car has damage at any point from the first of these race states to the last, on
 * consecutive laps. A stop can put damage right on the very lap of the hit, so the hits count too.
 */
function hasDamageIn([start, ...laps]: readonly RaceState[], driverId: string): boolean {
  const isDamagedAfter = ({ cars }: RaceState) =>
    cars.some((car) => car.entry.driverId === driverId && car.damage !== null);
  if (start && isDamagedAfter(start)) return true;
  return laps.some((race) => isDamagedAfter(race) || damageOnLastLapOf(race, driverId).length > 0);
}

/* Whether a car that stops on a lap has a penalty to serve there. `laps[i]` is the race after i laps. */
function servesPenaltyOn(laps: readonly RaceState[], lap: number, driverId: string): boolean {
  return pendingPenaltyInSeconds(laps[lap - 1]?.penalties ?? [], driverId) > 0;
}

/**
 * The passes made on track during the lap from `before` to `after`: pairs of cars that both ran the
 * whole lap without pitting on it and swapped places. A car that moves up because a car ahead
 * pitted, broke down or lost time to contact or an error has passed no one.
 */
export function onTrackPasses(before: RaceState, after: RaceState): number {
  const placeBefore = new Map(before.cars.map((car, place) => [car.entry.driverId, place]));
  const stopsBefore = new Map(
    before.cars.map((car) => [car.entry.driverId, pitStopsOf(car.stopsMade).length]),
  );
  const delayedDriverIds = new Set(
    (after.lastLapIncidents ?? [])
      .flatMap((incident) => incident.cars)
      .filter((car) => car.lostTimeInSeconds > 0)
      .map((car) => car.driverId),
  );
  const raced = carsThatRanLastLap(after).filter(
    (car) =>
      pitStopsOf(car.stopsMade).length === stopsBefore.get(car.entry.driverId) &&
      !delayedDriverIds.has(car.entry.driverId),
  );
  /* `after.cars` is in running order, so the cars listed after a car are behind it. */
  let passes = 0;
  raced.forEach((car, place) => {
    const startedFrom = placeBefore.get(car.entry.driverId) ?? 0;
    for (const ahead of raced.slice(place + 1)) {
      if ((placeBefore.get(ahead.entry.driverId) ?? 0) < startedFrom) passes += 1;
    }
  });
  return passes;
}
