/**
 * The race state: a race run lap by lap, as `state + action -> new state`. A strategy is applied
 * as race actions before the start, and `stepLap` runs one lap for every car at a time: lap times
 * from the tyre model, overtaking, contact, pit stops and mechanical failures. `runToFlag` runs
 * every lap still to come at once (the quick sim), and `raceResultOf` turns the finished race into a
 * race result: seasons race this way, through `simulateRace`.
 *
 * All of a race's randomness comes from its seed, after the draws qualifying and the AI strategies
 * take from it (see weekendDraws.ts), and each car's draws on each lap are picked by its grid slot
 * and the lap alone (`floatAtDraw`), so the same seed and actions always give the same race, and
 * changing one car's strategy never changes another car's luck.
 */
import type { Season } from '../season';
import { floatAtDraw, integerPower, isUint32, wholeRoot } from '../shared';
import type { OvertakingBalance, RaceBalance, TyreBalance } from './balance';
import {
  runBattleLap,
  type BattleCrashes,
  type BattleErrors,
  type BattleLap,
  type BattleRun,
  type SafetyCarCall,
} from './battles';
import {
  damageAfterStop,
  damageFromContact,
  damageLossInSecondsPerLap,
  wingChangeInSeconds,
} from './damage';
import { errorChancesPerLapOf, errorOutcomeOf, highestErrorChanceOf } from './errors';
import {
  MOST_SPOTS_PER_CIRCUIT,
  overtakingSpotsOf,
  pitEntryAtOf,
  type OvertakingSpot,
} from './overtakingSpots';
import { carAndDriverPace, carRatingsOf } from './pace';
import { penaltiesAfterStop, penaltyForContact, pendingPenaltyInSeconds } from './penalties';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from './raceNoise';
import {
  gainToBoxInSeconds,
  isSlowedBySafetyCar,
  lastLapPitLossInSeconds,
  safetyCarAfterCall,
  safetyCarBroughtOut,
  safetyCarPitLossInSeconds,
  safetyCarUntilQueueCloses,
  settleSafetyCarLap,
  slowedFinishInSeconds,
  type SafetyCarCalled,
  type SafetyCarCause,
} from './safetyCar';
import {
  failuresAreBackOfGrid,
  type CarDamage,
  type CarState,
  type Circuit,
  type Entry,
  type PlannedStop,
  type RaceAction,
  type RaceResult,
  type RaceState,
  type RaceWeather,
  type SafetyCar,
  type Strategy,
} from './schema';
import { strategyCode } from './strategyCode';
import { stopsAfterStayingOut } from './stayingOut';
import { stopOnLapPlanner, stopsWithNextBroughtForward } from './strategyOptions';
import {
  gapShareOf,
  passChanceOf,
  settleTraffic,
  spotAdvantageInSeconds,
  type TrafficRun,
} from './traffic';
import {
  circuitLapValues,
  compoundsUsed,
  currentCompound,
  isPastCliff,
  isWrongTyreForWet,
  lapTime,
  meetsCompoundRule,
  stopCostInSeconds,
  type CircuitLapValues,
} from './tyres';
import { isWetRace, weatherOf, wetnessOnLap } from './weather';
import { firstRaceDraw } from './weekendDraws';

export interface RaceSetup {
  /** The race seed, an unsigned 32-bit integer. */
  readonly seed: number;
  readonly circuit: Circuit;
  /** Every entry in starting order, from qualifying: index 0 is on pole. */
  readonly grid: readonly Entry[];
  /** Each car's strategy, by driver id: one for every car on the grid. */
  readonly strategies: Readonly<Record<string, Strategy>>;
  readonly balance: RaceBalance;
  readonly form: Season['form'];
  /** The ratings the season is raced with. */
  readonly ratings: Season['ratings'];
  /** Whether moves can end in contact and drivers can err. Without it they can. */
  readonly crashesEnabled?: boolean | undefined;
  /**
   * By driver id, how many more mechanical failures a driver has had than their teammate. A driver
   * left out is level with theirs.
   */
  readonly failureLeads?: Readonly<Record<string, number>> | undefined;
}

/* A race state while a lap is being worked out: the same data, which `advanceLap` may change. */
type WorkingCar = { -readonly [Key in keyof CarState]: CarState[Key] };
interface WorkingRace extends Omit<
  RaceState,
  | 'cars'
  | 'lapsCompleted'
  | 'lastLapMoves'
  | 'lastLapIncidents'
  | 'safetyCar'
  | 'safetyCars'
  | 'penalties'
  | 'fastestLap'
> {
  lastLapMoves?: RaceState['lastLapMoves'];
  lastLapIncidents?: RaceState['lastLapIncidents'];
  safetyCar?: RaceState['safetyCar'];
  safetyCars: RaceState['safetyCars'];
  penalties: RaceState['penalties'];
  fastestLap: RaceState['fastestLap'];
  lapsCompleted: number;
  cars: WorkingCar[];
}

/* One running car's lap. */
interface LapRun extends BattleRun {
  readonly car: WorkingCar;
  /*
   * A safety car called on the lap, or damage from a contact on it, may send the car into the pits
   * or change what its stop costs. The car itself takes its new stops and damage at the line.
   */
  pitting: boolean;
  pitLossInSeconds: number;
  plannedStops: readonly PlannedStop[];
  damage: CarDamage | null;
}

/*
 * The draws a race takes from its seed, from `firstRaceDraw` on: first each car's pace noise for
 * the race, in grid order, then, lap by lap, each car's failure roll and lap noise. After those of
 * every lap come each car's pass rolls, one a lap, so races without a pass chance never use them.
 * The sector times' draws follow, then each car's rolls at the overtaking spots, and then, one a
 * lap, how close each car follows when it is held up. Last come each car's rolls for contact at
 * the overtaking spots, and after them each car's rolls for its own errors, lap by lap, so a race
 * without crashes or errors draws everything else just the same. The safety car's rolls follow, lap
 * by lap: the lap's own, then each car's. Then come each car's rolls for the damage its moves do, to
 * itself and to the car it was passing, and after them the ones for who is to blame for contact in
 * them. The weather's rolls come last, as many whatever it does.
 */
const PACE_NOISE_DRAWS = 12;
const DRAWS_PER_CAR_LAP = 3;
const PASS_DRAWS_PER_CAR_LAP = 1;
const CONTACT_DRAWS_PER_SPOT = 5;
const ERROR_DRAWS_PER_CAR_LAP = 3;
/* Whether it comes out, then two for how long it stays. */
const SAFETY_CAR_DRAWS_PER_LAP = 3;
/* Where a car that breaks down on the lap stops, and how much its team must gain to box. */
const SAFETY_CAR_DRAWS_PER_CAR_LAP = 2;
/* The kind of damage and how bad it is, for each of the two cars. */
const DAMAGE_DRAWS_PER_SPOT = 4;
/* Whose fault it was. */
const BLAME_DRAWS_PER_SPOT = 1;
/** The draws each car's sector times take on each lap, after every other draw of the race. */
export const SECTOR_DRAWS_PER_CAR_LAP = 3;
/* Two uniform draws minus 1 spread with a standard deviation of 1 / sqrt(6): this makes it 1. */
const TRIANGULAR_SCALE = Math.sqrt(6);

/** Where the draws for sector times start: after every draw the race itself takes. */
export function firstSectorDraw(carCount: number, laps: number): number {
  return (
    firstRaceDraw(carCount) +
    carCount * (PACE_NOISE_DRAWS + laps * (DRAWS_PER_CAR_LAP + PASS_DRAWS_PER_CAR_LAP))
  );
}

/* Where the rolls at overtaking spots start: after the sector times' draws. */
function firstBattleDraw(carCount: number, laps: number): number {
  return firstSectorDraw(carCount, laps) + carCount * laps * SECTOR_DRAWS_PER_CAR_LAP;
}

/* Where the rolls for how close held-up cars follow start: after the rolls at spots. */
function firstGapDraw(carCount: number, laps: number): number {
  return firstBattleDraw(carCount, laps) + carCount * laps * MOST_SPOTS_PER_CIRCUIT;
}

/* Where the rolls for drivers' errors start: after the rolls for contact. */
function firstErrorDraw(carCount: number, laps: number): number {
  return (
    firstGapDraw(carCount, laps) +
    carCount * laps * (1 + MOST_SPOTS_PER_CIRCUIT * CONTACT_DRAWS_PER_SPOT)
  );
}

/* Where the safety car's rolls for a lap start: after the rolls for drivers' errors. */
function firstSafetyCarDrawOfLap(carCount: number, laps: number, lap: number): number {
  return (
    firstErrorDraw(carCount, laps) +
    carCount * laps * ERROR_DRAWS_PER_CAR_LAP +
    (lap - 1) * (SAFETY_CAR_DRAWS_PER_LAP + carCount * SAFETY_CAR_DRAWS_PER_CAR_LAP)
  );
}

/* Where a car's rolls for damage at a spot start: after the safety car's rolls for every lap. */
function firstDamageDrawOf(
  { circuit, cars }: Pick<RaceState, 'circuit' | 'cars'>,
  lap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
  spotIndex: number,
): number {
  const spotsBefore = ((lap - 1) * cars.length + gridSlot) * MOST_SPOTS_PER_CIRCUIT + spotIndex;
  return (
    firstSafetyCarDrawOfLap(cars.length, circuit.laps, circuit.laps + 1) +
    spotsBefore * DAMAGE_DRAWS_PER_SPOT
  );
}

/* Where a car's roll for the blame at a spot is: after the rolls for damage on every lap. */
function blameDrawOf(
  race: Pick<RaceState, 'circuit' | 'cars'>,
  lap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
  spotIndex: number,
): number {
  const { circuit, cars } = race;
  const spotsBefore = ((lap - 1) * cars.length + gridSlot) * MOST_SPOTS_PER_CIRCUIT + spotIndex;
  return (
    firstDamageDrawOf(race, circuit.laps + 1, { gridSlot: 0 }, 0) +
    spotsBefore * BLAME_DRAWS_PER_SPOT
  );
}

/**
 * The weather a race will have, known from its seed before the race exists. Its rolls come after every
 * other one of the race, so that rain never moves another roll.
 */
export function raceWeatherOf(
  seed: number,
  circuit: Pick<Circuit, 'laps' | 'rainChance'>,
  carCount: number,
  { weather }: Pick<RaceBalance, 'weather'>,
): RaceWeather {
  const { laps } = circuit;
  const firstDraw =
    firstSafetyCarDrawOfLap(carCount, laps, laps + 1) +
    laps * carCount * MOST_SPOTS_PER_CIRCUIT * (DAMAGE_DRAWS_PER_SPOT + BLAME_DRAWS_PER_SPOT);
  return weatherOf(circuit, weather, (draw) => floatAtDraw(seed, firstDraw + draw));
}

/* One of a car's own rolls for the safety car on a lap: `draw` counts them from 0. */
function safetyCarRollOf(
  { seed, circuit, cars }: Pick<RaceState, 'seed' | 'circuit' | 'cars'>,
  lap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
  draw: number,
): number {
  return floatAtDraw(
    seed,
    firstSafetyCarDrawOfLap(cars.length, circuit.laps, lap) +
      SAFETY_CAR_DRAWS_PER_LAP +
      gridSlot * SAFETY_CAR_DRAWS_PER_CAR_LAP +
      draw,
  );
}

/**
 * How far behind the car ahead a car ends a lap of a race if it is held up on it, in seconds: the
 * following gap with that car's noise for that lap.
 */
export function followingGapOf(
  { seed, circuit, cars }: Pick<RaceState, 'seed' | 'circuit' | 'cars'>,
  lap: number,
  { gridSlot }: Pick<CarState, 'gridSlot'>,
  { followingGapInSeconds }: Pick<OvertakingBalance, 'followingGapInSeconds'>,
): number {
  const carCount = cars.length;
  const draw = firstGapDraw(carCount, circuit.laps) + (lap - 1) * carCount + gridSlot;
  const roll = floatAtDraw(seed, draw);
  return noisyFollowingGapInSeconds(followingGapInSeconds, roll);
}

/*
 * A car's chance of breaking down on each lap, from its chance over the whole race: one minus its
 * reliability, scaled down for a driver who has had more failures than their teammate and up for
 * one who has had fewer, so the two together fail about as often as before.
 */
function failureChancePerLapOf(
  reliability: number,
  laps: number,
  failureLead: number,
  { chanceChangePerFailure }: RaceBalance['failureBalancing'],
): number {
  const scale = Math.min(2, Math.max(0, 1 - chanceChangePerFailure * failureLead));
  /* A level driver keeps the reliability as it is, free of rounding. */
  const reliabilityInRace = scale === 1 ? reliability : Math.max(0, 1 - (1 - reliability) * scale);
  return 1 - wholeRoot(reliabilityInRace, laps);
}

/**
 * A race on its grid before the first lap. Each car gets its race pace for the day (with the
 * race's noise, `raceNoise`, drawn from the seed), its failure chance per lap and its place off the
 * grid, and then its strategy as race actions. Throws when the grid holds a car twice, when a car
 * has no strategy or a car not on the grid has one, or when a strategy breaks the pit rules.
 */
export function createRace(setup: RaceSetup): RaceState {
  const { seed, circuit, grid, strategies, balance, form, ratings, failureLeads = {} } = setup;
  if (!isUint32(seed)) throw new RangeError(`Seed must be an unsigned 32-bit integer, got ${seed}`);
  const onGrid = new Set(grid.map((entry) => entry.driverId));
  if (onGrid.size !== grid.length) throw new RangeError('The grid holds a car more than once');
  for (const driverId of Object.keys(strategies)) {
    if (!onGrid.has(driverId))
      throw new RangeError(`${driverId} has a strategy but is not on the grid`);
  }

  const errorChances = errorChancesPerLapOf(circuit.laps, balance.errors);
  const cars = grid.map((entry, gridSlot): CarState => {
    const { reliability } = carRatingsOf(ratings, entry.teamId);
    return {
      entry,
      gridSlot,
      racePace:
        carAndDriverPace(balance.weights, { form, ratings }, entry, 'race') +
        balance.raceNoise * paceNoise(seed, grid.length, gridSlot),
      failureChancePerLap: failureChancePerLapOf(
        reliability,
        circuit.laps,
        failureLeads[entry.driverId] ?? 0,
        balance.failureBalancing,
      ),
      raceTimeInSeconds: gridSlot * balance.start.gapInSecondsPerGridSlot,
      startingCompound: null,
      tyreAge: 0,
      cleanAirLastLapInSeconds: null,
      stopsMade: [],
      plannedStops: [],
      retiredOnLap: null,
      retirementCause: null,
      wideMomentChancePerLap: errorChances.wideMoment,
      spinChancePerLap: errorChances.spin,
      retiringErrorChancePerLap: errorChances.retirement,
      /*
       * Set on some laps only, but there from the start: adding a field to a car part way through a
       * race slows down every lap after it.
       */
      failedAtInSeconds: undefined,
      lastLapSpotTimesInSeconds: undefined,
      lastLapPitEntryInSeconds: undefined,
      lastLapExtraStopInSeconds: undefined,
      fightBack: undefined,
      damage: null,
    };
  });

  /* The strategies' actions change this one list of cars, rather than copying it for each action. */
  const beforeTheStart = { circuit, lapsCompleted: 0 };
  for (const { driverId } of grid) {
    const strategy = strategies[driverId];
    if (!strategy) throw new RangeError(`${driverId} has no strategy`);
    const problems = strategyProblems(strategy, circuit, balance.pitRules);
    if (problems.length > 0) throw new RangeError(`${driverId}: ${problems.join('; ')}`);
    for (const action of strategyActions(driverId, strategy)) {
      applyRaceActionTo(cars, beforeTheStart, action);
    }
  }
  const { crashesEnabled = true } = setup;
  return {
    circuit,
    seed,
    lapsCompleted: 0,
    cars,
    safetyCars: [],
    penalties: [],
    fastestLap: null,
    crashesEnabled,
    weather: raceWeatherOf(seed, circuit, grid.length, balance),
  };
}

/**
 * What is wrong with a strategy for a circuit, as sentences: nothing for a strategy that may be
 * raced. Stops must come in lap order, one per lap, before the last lap, and the starting compound
 * and the stops' compounds together must meet the two-compound rule (see `meetsCompoundRule`).
 */
export function strategyProblems(
  { startingCompound, stops }: Strategy,
  { laps }: Pick<Circuit, 'laps'>,
  pitRules: RaceBalance['pitRules'],
): string[] {
  const problems: string[] = [];
  let previousLap = 0;
  for (const { lap } of stops) {
    if (Number.isNaN(lap)) {
      problems.push(`A stop has no lap: choose one between lap 1 and lap ${laps - 1}`);
    } else if (!Number.isInteger(lap) || lap < 1 || lap >= laps) {
      problems.push(`A stop on lap ${lap} is not between lap 1 and lap ${laps - 1}`);
    } else if (lap <= previousLap) {
      problems.push(`The stop on lap ${lap} does not come after the stop before it`);
    }
    previousLap = lap;
  }
  const compounds = [startingCompound, ...stops.map((stop) => stop.compound)];
  if (!meetsCompoundRule(compounds, pitRules)) {
    problems.push(
      `It uses ${new Set(compounds).size} dry compound(s), fewer than the ${pitRules.minimumDryCompounds} the pit rules require`,
    );
  }
  /* Two stops can be wrong in the same way, and saying it once is enough. */
  return [...new Set(problems)];
}

/** A strategy as the race actions that apply it: its starting tyre, then a pit for each stop. */
export function strategyActions(driverId: string, strategy: Strategy): RaceAction[] {
  return [
    { type: 'chooseStartingTyre', driverId, compound: strategy.startingCompound },
    ...strategy.stops.map(({ lap, compound }): RaceAction => ({
      type: 'pit',
      driverId,
      lap,
      compound,
    })),
  ];
}

/**
 * The race after one action. `chooseStartingTyre` sets a car's starting compound, before the first
 * lap only. `pit` plans a stop for a running car, on a lap still to come and before the last, with
 * at most one stop a lap. Throws for an action the race does not allow. The pit rules are checked
 * on whole strategies, by `createRace`, since a single action is only part of one.
 */
export function applyRaceAction(race: RaceState, action: RaceAction): RaceState {
  const cars = [...race.cars];
  applyRaceActionTo(cars, race, action);
  return { ...race, cars };
}

/*
 * Applies an action to a race's cars, changing the list in place: the car it acts on is replaced by
 * a changed copy, and the other cars stay as they are. Throws as `applyRaceAction` does.
 */
function applyRaceActionTo(
  cars: CarState[],
  race: Pick<RaceState, 'circuit' | 'lapsCompleted'>,
  action: RaceAction,
): void {
  const index = cars.findIndex((car) => car.entry.driverId === action.driverId);
  const car = cars[index];
  if (!car) throw new RangeError(`${action.driverId} is not in this race`);

  let changed: CarState;
  switch (action.type) {
    case 'chooseStartingTyre':
      if (race.lapsCompleted > 0)
        throw new RangeError('The starting tyre is chosen before the start');
      changed = { ...car, startingCompound: action.compound };
      break;
    case 'pit':
      if (car.retiredOnLap !== null) throw new RangeError(`${action.driverId} has retired`);
      if (action.lap <= race.lapsCompleted || action.lap >= race.circuit.laps) {
        throw new RangeError(
          `A stop on lap ${action.lap} is not on a lap still to run before the last`,
        );
      }
      if (car.plannedStops.some((stop) => stop.lap === action.lap)) {
        throw new RangeError(`${action.driverId} already has a stop on lap ${action.lap}`);
      }
      changed = {
        ...car,
        plannedStops: [...car.plannedStops, { lap: action.lap, compound: action.compound }].sort(
          (a, b) => a.lap - b.lap,
        ),
      };
      break;
  }
  cars[index] = changed;
}

/** What a lap needs to know besides the race. */
export interface LapOptions {
  /** A driver whose player has made a call for this lap: their team leaves their stop on it alone. */
  readonly calledDriverId?: string | undefined;
  /** The player's call in place of what their team would do about the safety car, if any. */
  readonly safetyCarCall?: PlayerSafetyCarCall | undefined;
}

/** What a player has their team do about a safety car, which the team then does not weigh itself. */
export interface PlayerSafetyCarCall {
  readonly driverId: string;
  /**
   * The car's stops from the pit entry of this lap on, when it is the lap the safety car is called on
   * and the one the call is for. They change nothing before the pit entry, so the lap up to the call
   * is the very one the player saw, and the safety car comes out just the same.
   */
  readonly stopsFromPitEntry?: readonly PlannedStop[] | undefined;
}

/**
 * The race after its next lap. Every running car may break down, with its failure chance per lap,
 * and otherwise laps in the tyre model's time with its lap noise, plus the pit loss if it pits and
 * `outLapLossInSeconds` on the lap after a stop. Cars on track then settle their places from the
 * front: a car has a chance of passing the car ahead that grows with how much quicker it would lap in
 * clean air without the lap noise, and falls with the gap it starts the lap with (see
 * `passChanceOf`); a car that does not pass is held up about `followingGapInSeconds` behind (see `followingGapOf`). Pitting cars
 * take no part in that and rejoin wherever their race time puts them, on their new compound from
 * the next lap. Throws once the race is over.
 *
 * With `overtaking.battles` in the balance, a circuit with overtaking spots settles traffic at each
 * of them instead (see `runBattleLap`), and the race records the lap's moves and each car's time at
 * each spot. There a move may end in contact instead (see contact.ts), which retires a car or costs
 * it time, unless the race has crashes off. A car that carries on may be damaged (see damage.ts), and
 * its team then weighs a stop as it reaches the pit entry on that lap. A crash or a breakdown may
 * bring out the safety car (see safetyCar.ts), and every team then weighs a stop as its car next
 * reaches the pit entry. In both cases the player's call for the lap comes first. A driver at fault
 * for contact may get a penalty as the lap ends (see penalties.ts).
 */
export function stepLap(
  race: RaceState,
  balance: RaceBalance,
  options: LapOptions = {},
): RaceState {
  if (isRaceFinished(race)) throw new RangeError('The race is already over');
  const working: WorkingRace = { ...race, cars: race.cars.map((car) => ({ ...car })) };
  advanceLap(working, balance, options);
  return working;
}

/**
 * The race at the chequered flag, with no stops for decisions on the way: every lap still to run,
 * each run as `stepLap` runs it, so the race ends just as it would lap by lap. The state is copied
 * once, not on every lap. A race already over comes back as it was, copied.
 */
export function runToFlag(race: RaceState, balance: RaceBalance): RaceState {
  const working: WorkingRace = { ...race, cars: race.cars.map((car) => ({ ...car })) };
  while (!isRaceFinished(working)) advanceLap(working, balance);
  return working;
}

/**
 * Every state of a race from this one to the chequered flag: the race as it is, then the race after
 * each lap still to run, each run as `stepLap` runs it, so the last one is the race `runToFlag`
 * gives. Index i holds the race after i more laps. A race already over gives only itself.
 */
export function lapsToFlag(race: RaceState, balance: RaceBalance): RaceState[] {
  const states = [race];
  let latest = race;
  while (!isRaceFinished(latest)) {
    latest = stepLap(latest, balance);
    states.push(latest);
  }
  return states;
}

/**
 * A finished race as its result. The grid is the cars by grid slot, the classified cars are the
 * running ones in the order of their race times, with any penalty they have not served added, less
 * those that break the pit rules (`breaksPitRules`), which are disqualified, in the order they
 * crossed the line, so the cars behind them move up. The retired ones come in the order the race
 * state keeps them: the latest to retire first, and cars that retired on the same lap in their
 * running order at the start of that lap. A car that
 * broke down is retired whatever compounds it used. `disqualified` is left out when no car is.
 * `qualifyingFailures` is recorded as given. The details hold each car's starting compound and
 * the stops it made, as a strategy code, each retired car's lap of retirement, each classified car's
 * gap to the winner (the difference of those times, rounded to the thousandth), the race's fastest
 * lap, its penalties and whether it was a wet race. Throws before the flag, or when the qualifying
 * failures are not the back of the grid, in its order.
 */
export function raceResultOf(
  race: RaceState,
  qualifyingFailures: readonly Entry[],
  { pitRules, tyres }: Pick<RaceBalance, 'pitRules' | 'tyres'>,
): RaceResult {
  if (!isRaceFinished(race)) throw new RangeError('The race is not over yet');
  const grid = [...race.cars].sort((a, b) => a.gridSlot - b.gridSlot).map((car) => car.entry);
  if (!failuresAreBackOfGrid({ grid, qualifyingFailures })) {
    throw new RangeError('The qualifying failures must be the back of the grid, in grid order');
  }
  const running = race.cars.filter((car) => car.retiredOnLap === null);
  const timeWithPenaltiesOf = ({ raceTimeInSeconds, entry }: CarState) =>
    raceTimeInSeconds + pendingPenaltyInSeconds(race.penalties, entry.driverId);
  /* The sort is stable, so on a tie the car that crossed the line first stays ahead. */
  const classified = running
    .filter((car) => !breaksPitRules(car, pitRules))
    .sort((a, b) => timeWithPenaltiesOf(a) - timeWithPenaltiesOf(b));
  const disqualified = running.filter((car) => breaksPitRules(car, pitRules));
  const retired = race.cars.filter((car) => car.retiredOnLap !== null);
  const { fastestLap } = race;
  const [winner] = classified;
  const winnerTimeInSeconds = winner ? timeWithPenaltiesOf(winner) : 0;
  return {
    circuitId: race.circuit.id,
    grid,
    classified: classified.map((car) => car.entry),
    retired: retired.map((car) => car.entry),
    ...(disqualified.length > 0 ? { disqualified: disqualified.map((car) => car.entry) } : {}),
    qualifyingFailures: [...qualifyingFailures],
    details: {
      strategyCodes: [...classified, ...retired, ...disqualified].map(racedStrategyCode),
      retiredOnLaps: retired.map((car) => car.retiredOnLap ?? 0),
      retirementCauses: retired.map((car) => car.retirementCause ?? 'mechanical'),
      gapsToLeaderInSeconds: classified.map(
        (car) => Math.round((timeWithPenaltiesOf(car) - winnerTimeInSeconds) * 1000) / 1000,
      ),
      fastestLap: fastestLap && {
        driverId: fastestLap.driverId,
        lap: fastestLap.lap,
        lapTimeInSeconds: fastestLap.lapTimeInSeconds,
      },
      safetyCars: race.safetyCars.map(({ calledOnLap, lastLap }) => ({ calledOnLap, lastLap })),
      penalties: race.penalties,
      wetRace: isWetRace(race.weather, tyres),
    },
  };
}

/**
 * Whether a car took the chequered flag against the pit rules: running at the flag on compounds that
 * do not meet the two-compound rule (see `meetsCompoundRule`), the one it is on included. A car that
 * broke down breaks no rule, since it is not classified anyway.
 */
export function breaksPitRules(
  car: Pick<CarState, 'retiredOnLap' | 'startingCompound' | 'stopsMade'>,
  pitRules: RaceBalance['pitRules'],
): boolean {
  return car.retiredOnLap === null && !meetsCompoundRule(compoundsUsed(car), pitRules);
}

/* A car's starting compound and the stops it made, as a strategy code. */
function racedStrategyCode({ entry, startingCompound, stopsMade }: CarState): string {
  if (startingCompound === null) throw new RangeError(`${entry.driverId} has no starting tyre`);
  return strategyCode({ startingCompound, stops: stopsMade });
}

/** Whether every lap has been run: the chequered flag. */
export function isRaceFinished(race: Pick<RaceState, 'lapsCompleted' | 'circuit'>): boolean {
  return race.lapsCompleted >= race.circuit.laps;
}

/*
 * Runs the next lap on a working copy, changing it in place. `stepLap` copies the state first and
 * runs one lap; `runToFlag` copies it once and runs every lap left, with the same results.
 */
function advanceLap(race: WorkingRace, balance: RaceBalance, options: LapOptions = {}): void {
  const { circuit, seed } = race;
  const lap = race.lapsCompleted + 1;
  if (race.safetyCar) {
    if (lap <= race.safetyCar.lastLap) {
      advanceSafetyCarLap(race, race.safetyCar, balance, options);
      return;
    }
    race.safetyCar = undefined;
  }
  const carCount = race.cars.length;
  const firstDrawOfLap =
    firstRaceDraw(carCount) + carCount * (PACE_NOISE_DRAWS + (lap - 1) * DRAWS_PER_CAR_LAP);
  const firstPassDrawOfLap =
    firstRaceDraw(carCount) +
    carCount *
      (PACE_NOISE_DRAWS + circuit.laps * DRAWS_PER_CAR_LAP + (lap - 1) * PASS_DRAWS_PER_CAR_LAP);
  const passRollOf: PassRoll = ({ gridSlot }) => floatAtDraw(seed, firstPassDrawOfLap + gridSlot);
  const lapValues = circuitLapValues(circuit, balance.tyres);
  const wetness = wetnessOnLap(race.weather, lap);

  /* Every running car's lap, in running order. */
  const runs: LapRun[] = [];
  const newlyRetired: WorkingCar[] = [];
  const retiredBefore: WorkingCar[] = [];
  for (const car of race.cars) {
    if (car.retiredOnLap !== null) {
      /* A car that crashed out keeps its spot times for the lap it crashed on only. */
      if (car.lastLapSpotTimesInSeconds) car.lastLapSpotTimesInSeconds = undefined;
      retiredBefore.push(car);
      continue;
    }
    clearLastStop(car);
    if (breaksDown(race, car, lap, lapValues.referenceLapInSeconds)) {
      newlyRetired.push(car);
      continue;
    }
    const draw = firstDrawOfLap + car.gridSlot * DRAWS_PER_CAR_LAP;
    const lapWithoutNoiseInSeconds = nextLapWithoutNoiseInSeconds(
      car,
      lapValues,
      wetness,
      balance.tyres,
    );
    const triangular = floatAtDraw(seed, draw + 1) + floatAtDraw(seed, draw + 2) - 1;
    const noise =
      triangular * TRIANGULAR_SCALE * lapNoiseDeviationInSeconds(lapValues.referenceLapInSeconds);
    const isPitting = isStoppingOn(car, lap);
    const pitLossInSeconds = isPitting ? racedPitLossInSeconds(race, lap, car, balance) : 0;
    const lapInSeconds = lapWithoutNoiseInSeconds + noise + pitLossInSeconds;
    const isOutLap = car.tyreAge === 0 && car.stopsMade.length > 0;
    const run: LapRun = {
      car,
      startInSeconds: car.raceTimeInSeconds,
      cleanAirFinishInSeconds: car.raceTimeInSeconds + lapInSeconds,
      finishInSeconds: car.raceTimeInSeconds + lapInSeconds,
      pitting: isPitting,
      lapWithoutNoiseInSeconds,
      outLapLossInSeconds: isOutLap ? (balance.tyres.outLapLossInSeconds ?? 0) : 0,
      pitLossInSeconds,
      plannedStops: car.plannedStops,
      damage: car.damage,
      followingGapInSeconds: followingGapOf(race, lap, car, balance.overtaking),
    };
    runs.push(run);
  }

  const { battles } = balance.overtaking;
  const spots = battles ? overtakingSpotsOf(circuit.id) : [];
  /* The cars on track, once traffic is settled, then the cars in the pits. */
  let settled: LapRun[];
  if (battles && spots.length > 0) {
    const firstBattleDrawOfLap =
      firstBattleDraw(carCount, circuit.laps) + (lap - 1) * carCount * MOST_SPOTS_PER_CIRCUIT;
    const raceLap = (safetyCar?: SafetyCarCall<LapRun>) =>
      runBattleLap({
        safetyCar,
        runs,
        spots,
        overtaking: balance.overtaking,
        battles,
        rollOf: ({ car }, spotIndex) =>
          floatAtDraw(
            seed,
            firstBattleDrawOfLap + car.gridSlot * MOST_SPOTS_PER_CIRCUIT + spotIndex,
          ),
        crashes: race.crashesEnabled ? crashesOnLap(race, lap, balance, options) : undefined,
        errors: race.crashesEnabled ? errorsOnLap(race, lap, spots.length, balance) : undefined,
      });
    let battleLap = raceLap();
    const called = safetyCarCalledOn(race, lap, { battleLap, newlyRetired, spots }, balance);
    if (called) {
      /* The lap again, with everything before the call just as it was. */
      for (const run of runs) {
        if (run.damage !== run.car.damage) changeLap(run, run.car, race, lap, balance);
      }
      const pitEntryAt = pitEntryAtOf(circuit.id);
      battleLap = raceLap(safetyCarCallOf(race, called, pitEntryAt, balance, options));
      race.safetyCar = safetyCarAfterCall(
        called,
        battleLap.finishers.map(({ car, finishInSeconds }) => ({
          driverId: car.entry.driverId,
          pitEntryInSeconds: car.lastLapPitEntryInSeconds ?? finishInSeconds,
          finishInSeconds,
        })),
        {
          pitEntryAt,
          referenceLapInSeconds: lapValues.referenceLapInSeconds,
          raceLaps: circuit.laps,
        },
      );
      race.safetyCars = [...race.safetyCars, race.safetyCar];
    }
    for (const { car } of runs) {
      const spotTimes = battleLap.spotTimesInSeconds.get(car.gridSlot);
      if (spotTimes) car.lastLapSpotTimesInSeconds = spotTimes;
      const fightBack = battleLap.fightBacks.get(car.gridSlot);
      if (fightBack) car.fightBack = fightBack;
      /* Cleared rather than deleted: deleting a property slows the object down for good. */
      else if (car.fightBack) car.fightBack = undefined;
    }
    race.lastLapMoves = battleLap.moves;
    race.lastLapIncidents = battleLap.incidents;
    if (battleLap.incidents.length > 0) {
      for (const run of battleLap.crashed) {
        run.car.retiredOnLap = lap;
        const retiring = battleLap.incidents.find(({ cars }) =>
          cars.some((car) => car.retired && car.driverId === run.car.entry.driverId),
        );
        run.car.retirementCause = retiring?.kind === 'error' ? 'error' : 'crash';
        run.car.fightBack = undefined;
        newlyRetired.push(run.car);
      }
      /* Cars that retire on the same lap keep the order they started it in. */
      newlyRetired.sort((a, b) => race.cars.indexOf(a) - race.cars.indexOf(b));
      for (const run of battleLap.finishers) {
        run.cleanAirFinishInSeconds += battleLap.lostTimesInSeconds.get(run.car.gridSlot) ?? 0;
      }
    }
    if (race.safetyCar) {
      for (const run of battleLap.finishers) run.cleanAirFinishInSeconds = run.finishInSeconds;
    }
    settled = [...battleLap.finishers];
  } else {
    settled = settleTraffic(
      runs.filter((run) => !run.pitting),
      balance.overtaking.followingGapInSeconds,
      (run, ahead) => overtakes(run, ahead, balance.overtaking, passRollOf),
    );
    for (const run of runs) if (run.pitting) settled.push(run);
  }

  /* In finishing order. The sort is stable, so on a tie a car on track stays ahead of a pitting one. */
  const finishers = settled.sort((a, b) => a.finishInSeconds - b.finishInSeconds);
  completeLap(race, { finishers, newlyRetired, retiredBefore }, balance);
  givePenalties(race, spots, balance);
  if (race.safetyCar) prepareNextSafetyCarLap(race, race.safetyCar, balance, options);
}

/* Clears what a car's stop on the lap before left for its timing. */
function clearLastStop(car: WorkingCar): void {
  if (car.lastLapPitEntryInSeconds !== undefined) car.lastLapPitEntryInSeconds = undefined;
  if (car.lastLapExtraStopInSeconds !== undefined) car.lastLapExtraStopInSeconds = undefined;
}

/* How much longer than a normal stop one on a lap takes: a new front wing, and any penalty to serve. */
function extraStopInSeconds(
  { circuit, penalties }: Pick<WorkingRace, 'circuit' | 'penalties'>,
  lap: number,
  { entry, damage }: Pick<CarState, 'entry' | 'damage'>,
  balance: Pick<RaceBalance, 'damage'>,
): number {
  return (
    wingChangeInSeconds(damage, circuit.laps - lap, balance.damage) +
    pendingPenaltyInSeconds(penalties, entry.driverId)
  );
}

/* What a stop on a lap raced to the pit entry costs a car there. */
function racedPitLossInSeconds(
  race: Pick<WorkingRace, 'circuit' | 'penalties'>,
  lap: number,
  car: Pick<CarState, 'entry' | 'damage'>,
  balance: RaceBalance,
): number {
  return race.circuit.pitLossInSeconds + extraStopInSeconds(race, lap, car, balance);
}

/* Changes a car's stops and damage part way through a lap raced to the pit entry. */
function changeLap(
  run: LapRun,
  { plannedStops, damage }: Pick<LapRun, 'plannedStops' | 'damage'>,
  race: WorkingRace,
  lap: number,
  balance: RaceBalance,
): void {
  run.plannedStops = plannedStops;
  run.damage = damage;
  run.pitting = isStoppingOn(run, lap);
  const { entry } = run.car;
  const pitLossInSeconds = run.pitting
    ? racedPitLossInSeconds(race, lap, { entry, damage }, balance)
    : 0;
  run.cleanAirFinishInSeconds += pitLossInSeconds - run.pitLossInSeconds;
  run.pitLossInSeconds = pitLossInSeconds;
}

/* Whether a car breaks down on a lap, which retires it. */
function breaksDown(
  race: WorkingRace,
  car: WorkingCar,
  lap: number,
  referenceLapInSeconds: number,
): boolean {
  const carCount = race.cars.length;
  const draw =
    firstRaceDraw(carCount) +
    carCount * (PACE_NOISE_DRAWS + (lap - 1) * DRAWS_PER_CAR_LAP) +
    car.gridSlot * DRAWS_PER_CAR_LAP;
  if (floatAtDraw(race.seed, draw) >= car.failureChancePerLap) return false;
  car.retiredOnLap = lap;
  car.retirementCause = 'mechanical';
  car.failedAtInSeconds =
    car.raceTimeInSeconds + safetyCarRollOf(race, lap, car, 0) * referenceLapInSeconds;
  /* Cleared rather than deleted: deleting a property slows the object down for good. */
  car.lastLapSpotTimesInSeconds = undefined;
  car.fightBack = undefined;
  return true;
}

/* Moves the race on by a lap its finishers have run, given in finishing order. */
function completeLap(
  race: WorkingRace,
  {
    finishers,
    newlyRetired,
    retiredBefore,
  }: {
    readonly finishers: readonly LapRun[];
    readonly newlyRetired: readonly WorkingCar[];
    readonly retiredBefore: readonly WorkingCar[];
  },
  balance: Pick<RaceBalance, 'damage'>,
): void {
  const { safetyCar, circuit } = race;
  const lap = race.lapsCompleted + 1;
  for (const run of finishers) {
    const { car, finishInSeconds, pitting: isPitting } = run;
    if (!safetyCar || !isSlowedBySafetyCar(safetyCar, { lap, endedAtInSeconds: finishInSeconds })) {
      recordIfFastest(race, run, lap);
    }
    car.cleanAirLastLapInSeconds = run.cleanAirFinishInSeconds - run.startInSeconds;
    car.raceTimeInSeconds = finishInSeconds;
    const [stop, ...laterStops] = run.plannedStops;
    car.damage = run.damage;
    if (isPitting && stop) {
      car.stopsMade = [...car.stopsMade, stop];
      car.plannedStops = laterStops;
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
  race.cars = [...finishers.map((run) => run.car), ...newlyRetired, ...retiredBefore];
  race.lapsCompleted = lap;
}

/*
 * Gives the penalties for the contacts of the lap just completed, to cars still running. Their teams
 * bring the next stop forward to serve them, unless the safety car is out, when the plan stays.
 */
function givePenalties(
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
    if (race.safetyCar || !isFirstToServe || compound === null) continue;
    const { tyreAge, plannedStops } = carAtFault;
    const earlierStops = stopsWithNextBroughtForward(
      {
        tyresOn: { compound, tyreAge },
        fromLap: lap + 1,
        plannedStops,
        windowInSeconds: balance.penalties.earlierStopWindowInSeconds,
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

/* The safety car the incidents of a lap bring out, if any. */
function safetyCarCalledOn(
  race: WorkingRace,
  lap: number,
  {
    battleLap: { incidents, spotTimesInSeconds },
    newlyRetired,
    spots,
  }: {
    readonly battleLap: Pick<BattleLap<LapRun>, 'incidents' | 'spotTimesInSeconds'>;
    readonly newlyRetired: readonly WorkingCar[];
    readonly spots: readonly OvertakingSpot[];
  },
  { safetyCar: balance }: Pick<RaceBalance, 'safetyCar'>,
): SafetyCarCalled | undefined {
  const { chanceAfterCrash, chanceAfterMechanicalFailure } = balance;
  const causes: SafetyCarCause[] = [];
  if (chanceAfterCrash > 0) {
    for (const { at, cars } of incidents) {
      const [first] = cars;
      if (!first || !cars.some((car) => car.retired)) continue;
      const gridSlot = race.cars.find(({ entry }) => entry.driverId === first.driverId)?.gridSlot;
      const spotIndex = spots.findIndex((spot) => spot.at === at);
      const spotTimeInSeconds =
        gridSlot === undefined ? undefined : spotTimesInSeconds.get(gridSlot)?.[spotIndex];
      if (spotTimeInSeconds === undefined) continue;
      causes.push({
        happenedAtInSeconds: spotTimeInSeconds - first.lostTimeInSeconds,
        chance: chanceAfterCrash,
      });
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
  /* Nearly every lap ends here, which keeps races fast. */
  if (causes.length === 0) return undefined;
  const { seed, circuit, cars } = race;
  const firstDraw = firstSafetyCarDrawOfLap(cars.length, circuit.laps, lap);
  return safetyCarBroughtOut(
    causes,
    {
      call: floatAtDraw(seed, firstDraw),
      laps: [floatAtDraw(seed, firstDraw + 1), floatAtDraw(seed, firstDraw + 2)],
    },
    { lap, raceLaps: circuit.laps },
    balance,
  );
}

/* The safety car as the lap it is called on needs it: a car yet to reach the pit entry may box. */
function safetyCarCallOf(
  race: WorkingRace,
  { calledOnLap, calledAtInSeconds }: SafetyCarCalled,
  pitEntryAt: number,
  balance: RaceBalance,
  { calledDriverId, safetyCarCall }: LapOptions,
): SafetyCarCall<LapRun> {
  const stopsOf = teamStopsOnLap(race, calledOnLap, balance);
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

/* What a stop costs a car on the lap being run, which it reached the pit entry of already. */
function pitLossOf(
  race: WorkingRace,
  safetyCar: Pick<SafetyCar, 'calledAtInSeconds'>,
  { car, damage }: Pick<LapRun, 'car' | 'damage'>,
  lap: number,
  balance: RaceBalance,
): number {
  const { circuit } = race;
  return (
    lastLapPitLossInSeconds({ circuit, safetyCar }, car, balance.safetyCar) +
    extraStopInSeconds(race, lap, { entry: car.entry, damage }, balance)
  );
}

/*
 * The teams whose cars first reach the pit entry after the call on the next lap weigh a stop on it,
 * before it is run.
 */
function planStopsOnNextLap(
  race: WorkingRace,
  { firstPitEntryLaps }: SafetyCar,
  balance: RaceBalance,
  { safetyCarCall }: LapOptions,
): void {
  const nextLap = race.lapsCompleted + 1;
  if (!Object.values(firstPitEntryLaps).includes(nextLap)) return;
  const stopsOf = teamStopsOnLap(race, nextLap, balance);
  for (const car of race.cars) {
    const { driverId } = car.entry;
    if (car.retiredOnLap !== null || driverId === safetyCarCall?.driverId) continue;
    if (firstPitEntryLaps[driverId] !== nextLap) continue;
    car.plannedStops = stopsOf(car, car.damage) ?? car.plannedStops;
  }
}

/* What a lap with the safety car out leaves for the next: the teams' stops, and whether it stays on. */
function prepareNextSafetyCarLap(
  race: WorkingRace,
  safetyCar: SafetyCar,
  balance: RaceBalance,
  options: LapOptions,
): void {
  planStopsOnNextLap(race, safetyCar, balance, options);
  const { circuit, lapsCompleted } = race;
  if (lapsCompleted !== safetyCar.lastLap - 1) return;
  const runs = race.cars
    .filter((car) => car.retiredOnLap === null)
    .map((car) => ({
      startInSeconds: car.raceTimeInSeconds,
      finishInSeconds: car.raceTimeInSeconds,
      pitLossInSeconds: isStoppingOn(car, lapsCompleted + 1)
        ? safetyCarPitLossInSeconds(circuit, balance.safetyCar) +
          extraStopInSeconds(race, lapsCompleted + 1, car, balance)
        : 0,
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
 * How each team decides whether to box on a lap with the safety car out, before that lap ends: the
 * car's stops when it does, or null to keep its plan. A car already stopping on the lap keeps it.
 * A penalty to serve is one more reason to box: the field closes up afterwards, so serving it now
 * costs next to nothing, and later or at the flag all of it.
 */
function teamStopsOnLap(
  race: WorkingRace,
  lap: number,
  balance: RaceBalance,
): (car: WorkingCar, damage: CarDamage | null) => readonly PlannedStop[] | null {
  const stopOf = stopOnLapPlanner(race.circuit, balance);
  return (car, damage) => {
    const compound = currentCompound(car);
    if (compound === null || isStoppingOn(car, lap)) return null;
    const stop = stopOf({
      tyresOn: { compound, tyreAge: car.tyreAge },
      lap,
      usedCompounds: compoundsUsed(car),
      damage,
    });
    if (!stop) return null;
    const roll = safetyCarRollOf(race, lap, car, 1);
    const gainInSeconds =
      stop.gainInSeconds + pendingPenaltyInSeconds(race.penalties, car.entry.driverId);
    return gainInSeconds > gainToBoxInSeconds(roll, balance.safetyCar) ? stop.stops : null;
  };
}

/* What a team weighs about damage from a contact, on the lap it happened. */
interface DamagePlans {
  /** The car's stops when it boxes on the lap. */
  readonly boxing: readonly PlannedStop[];
  /** Its stops when it stays out, to put the damage right later. Null to keep its plan. */
  readonly stayingOut: readonly PlannedStop[] | null;
  /** Whether boxing is the quicker of the two on a raced lap, by the tyre model. */
  readonly isBoxingQuicker: boolean;
}

/*
 * What a team can do about damage from a contact on the lap being run. Null when there is nothing to
 * weigh: no stop helps floor damage, and a car already stopping on the lap keeps its plan.
 */
function damagePlansOf(
  { circuit }: Pick<WorkingRace, 'circuit'>,
  lap: number,
  car: WorkingCar,
  damage: CarDamage,
  balance: RaceBalance,
): DamagePlans | null {
  const compound = currentCompound(car);
  if (compound === null || isStoppingOn(car, lap)) return null;
  if (damage.frontWingInSecondsPerLap === 0 && damage.blownTyreInSecondsPerLap === 0) return null;
  const stop = stopOnLapPlanner(
    circuit,
    balance,
  )({
    tyresOn: { compound, tyreAge: car.tyreAge },
    lap,
    usedCompounds: compoundsUsed(car),
    damage,
  });
  if (!stop) return null;
  const costInSeconds =
    stopCostInSeconds(circuit, balance.tyres) +
    wingChangeInSeconds(damage, circuit.laps - lap, balance.damage);
  return {
    boxing: stop.stops,
    stayingOut: stop.stopsForRepair,
    isBoxingQuicker: stop.gainInSeconds > costInSeconds,
  };
}

/*
 * The stops of a car whose player has it stay out on the lap of a contact, with the damage counted. A
 * team that would have boxed waits a while before its next stop (`stopsAfterStayingOut`).
 */
function stopsOfPlayerStayingOut(
  { circuit }: Pick<WorkingRace, 'circuit'>,
  lap: number,
  { car, damage, plannedStops }: Pick<LapRun, 'car' | 'damage' | 'plannedStops'>,
  { stayingOut, wouldBox }: Pick<DamagePlans, 'stayingOut'> & { readonly wouldBox: boolean },
  balance: RaceBalance,
): readonly PlannedStop[] {
  if (wouldBox) return stopsAfterStayingOut({ circuit, lap, car, damage }, balance);
  return stayingOut ?? plannedStops;
}

function isStoppingOn({ plannedStops }: Pick<CarState, 'plannedStops'>, lap: number): boolean {
  return plannedStops[0]?.lap === lap;
}

/* Runs a whole lap with the safety car out, on a working copy. */
function advanceSafetyCarLap(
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
  const runs: LapRun[] = [];
  const newlyRetired: WorkingCar[] = [];
  const retiredBefore: WorkingCar[] = [];
  for (const car of race.cars) {
    if (car.lastLapSpotTimesInSeconds) car.lastLapSpotTimesInSeconds = undefined;
    clearLastStop(car);
    if (car.fightBack) car.fightBack = undefined;
    if (car.retiredOnLap !== null) {
      retiredBefore.push(car);
      continue;
    }
    if (breaksDown(race, car, lap, referenceLapInSeconds)) {
      newlyRetired.push(car);
      continue;
    }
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
  completeLap(race, { finishers, newlyRetired, retiredBefore }, balance);
  prepareNextSafetyCarLap(race, safetyCar, balance, options);
  race.lastLapMoves = [];
  race.lastLapIncidents = [];
}

/*
 * The contact rolls of a lap's moves, picked by the attacking car's grid slot, lap and spot, and what
 * the damage contact does means for a car's lap.
 */
function crashesOnLap(
  race: WorkingRace,
  lap: number,
  balance: RaceBalance,
  { calledDriverId }: LapOptions,
): BattleCrashes<LapRun> {
  const { seed, circuit, cars } = race;
  const { crashes, damage: damageBalance, tyres } = balance;
  const carCount = cars.length;
  const drawsPerCar = MOST_SPOTS_PER_CIRCUIT * CONTACT_DRAWS_PER_SPOT;
  const firstDrawOfLap =
    firstGapDraw(carCount, circuit.laps) +
    carCount * circuit.laps +
    (lap - 1) * carCount * drawsPerCar;
  return {
    balance: crashes,
    rollsOf: ({ car }, spotIndex) => {
      const first =
        firstDrawOfLap + car.gridSlot * drawsPerCar + spotIndex * CONTACT_DRAWS_PER_SPOT;
      return {
        contact: floatAtDraw(seed, first),
        outcome: floatAtDraw(seed, first + 1),
        retiringCar: floatAtDraw(seed, first + 2),
        attackerLostTime: floatAtDraw(seed, first + 3),
        defenderLostTime: floatAtDraw(seed, first + 4),
      };
    },
    damageOf: ({ car }, spotIndex, role) => {
      const first = firstDamageDrawOf(race, lap, car, spotIndex) + (role === 'attacker' ? 0 : 2);
      return damageFromContact(
        { kind: floatAtDraw(seed, first), size: floatAtDraw(seed, first + 1) },
        circuitLapValues(circuit, tyres).referenceLapInSeconds,
        damageBalance,
      );
    },
    onDamageToPitEntry: (run, damage) => {
      const plans = damagePlansOf(race, lap, run.car, damage, balance);
      let { plannedStops } = run;
      if (plans) {
        const { boxing, stayingOut, isBoxingQuicker } = plans;
        const answer = { stayingOut, wouldBox: isBoxingQuicker };
        if (run.car.entry.driverId === calledDriverId) {
          plannedStops = stopsOfPlayerStayingOut(race, lap, { ...run, damage }, answer, balance);
        } else {
          plannedStops = isBoxingQuicker ? boxing : (stayingOut ?? plannedStops);
        }
      }
      changeLap(run, { plannedStops, damage }, race, lap, balance);
    },
  };
}

/*
 * The errors of a lap, rolled by the erring car's grid slot and the lap. Undefined when the balance
 * has none, so such a race draws nothing for them.
 */
function errorsOnLap(
  { seed, circuit, cars, weather }: Pick<RaceState, 'seed' | 'circuit' | 'cars' | 'weather'>,
  lap: number,
  spotCount: number,
  { errors, tyres }: Pick<RaceBalance, 'errors' | 'tyres'>,
): BattleErrors<LapRun> | undefined {
  const { wideMomentChancePerRace, spinChancePerRace, retirementChancePerRace } = errors;
  if (wideMomentChancePerRace === 0 && spinChancePerRace === 0 && retirementChancePerRace === 0) {
    return undefined;
  }
  const carCount = cars.length;
  const firstDrawOfLap =
    firstErrorDraw(carCount, circuit.laps) + (lap - 1) * carCount * ERROR_DRAWS_PER_CAR_LAP;
  const { circuitWearMultiplier } = circuitLapValues(circuit, tyres);
  const wetness = wetnessOnLap(weather, lap);
  const isWet = wetness >= tyres.wetTrack.wetFrom;
  return {
    errorOf: ({ car }) => {
      const first = firstDrawOfLap + car.gridSlot * ERROR_DRAWS_PER_CAR_LAP;
      const outcomeRoll = floatAtDraw(seed, first);
      const chances = {
        wideMoment: car.wideMomentChancePerLap,
        spin: car.spinChancePerLap,
        retirement: car.retiringErrorChancePerLap,
      };
      /* Nearly every lap ends here, which keeps races fast. */
      if (outcomeRoll >= highestErrorChanceOf(chances, isWet, errors)) return null;
      const compound = currentCompound(car);
      const error = errorOutcomeOf(
        { outcome: outcomeRoll, lostTime: floatAtDraw(seed, first + 2) },
        chances,
        {
          isPastCliff:
            compound !== null &&
            isPastCliff({ compound, tyreAge: car.tyreAge }, circuitWearMultiplier, tyres),
          isWet,
          isOnWrongTyre: compound !== null && isWrongTyreForWet(compound, wetness, tyres),
        },
        errors,
      );
      if (!error) return null;
      return { spotIndex: Math.floor(floatAtDraw(seed, first + 1) * spotCount), error };
    },
  };
}

/*
 * A car's next lap in clean air, without the lap's noise or a stop, in seconds: its pace on the day,
 * its tyres on a track this wet and its damage, with the out-lap loss on the lap after a stop. Throws
 * for a car with no tyres.
 */
function nextLapWithoutNoiseInSeconds(
  car: CarState,
  lapValues: CircuitLapValues,
  wetness: number,
  tyres: TyreBalance,
): number {
  const compound = currentCompound(car);
  if (compound === null) throw new RangeError(`${car.entry.driverId} has no starting tyre`);
  const { racePace: pace, tyreAge, stopsMade } = car;
  const { referenceLapInSeconds, circuitWearMultiplier } = lapValues;
  const isOutLap = tyreAge === 0 && stopsMade.length > 0;
  return (
    /* Named one by one: every car does this on every lap, and spreading the values is slower. */
    lapTime(
      { pace, compound, tyreAge, wetness, referenceLapInSeconds, circuitWearMultiplier, noise: 0 },
      tyres,
    ) +
    (isOutLap ? (tyres.outLapLossInSeconds ?? 0) : 0) +
    damageLossInSecondsPerLap(car.damage)
  );
}

/* A car's roll for passing the car ahead this lap, uniform in [0, 1). */
type PassRoll = (car: Pick<CarState, 'gridSlot'>) => number;

/* Whether a car gets past the car ahead on the lap: whether its roll is under its pass chance. */
function overtakes(
  run: TrafficRun,
  ahead: TrafficRun,
  overtaking: OvertakingBalance,
  passRollOf: PassRoll,
): boolean {
  const passChance = passChanceOf(
    run.startInSeconds - ahead.startInSeconds,
    ahead.lapWithoutNoiseInSeconds - run.lapWithoutNoiseInSeconds,
    overtaking,
  );
  return passChance !== null && passChance > 0 && passRollOf(run.car) < passChance;
}

/** How a car stands to pass the car ahead of it on their next lap. */
export interface PassOdds {
  /**
   * How much quicker than the car ahead it is on the lap in clean air, without the lap noise, in
   * seconds: negative when it is slower.
   */
  readonly advantageInSeconds: number;
  /**
   * Its chance of passing, from 0 to 1, with the tow and any fight-back in a race with battles.
   * Null when it is too far behind to try.
   */
  readonly passChance: number | null;
}

/**
 * A car's odds of passing the car ahead of it on their next lap if neither stops on it, worked out
 * as the race works them out, unless a car stopping, breaking down or changing places ahead of
 * them leaves it another car to pass. With battles they are the chance of passing at one of the
 * circuit's spots or another, from the gap the lap starts with. `wetness` is how wet the track is on
 * that lap (see `wetnessOnLap`).
 */
export function passOddsOnNextLap(
  car: CarState,
  ahead: CarState,
  {
    circuit,
    wetness,
  }: {
    readonly circuit: Pick<Circuit, 'id' | 'tyreStress' | 'referenceLapInSeconds'>;
    readonly wetness: number;
  },
  { overtaking, tyres }: Pick<RaceBalance, 'overtaking' | 'tyres'>,
): PassOdds {
  const lapValues = circuitLapValues(circuit, tyres);
  const advantageInSeconds =
    nextLapWithoutNoiseInSeconds(ahead, lapValues, wetness, tyres) -
    nextLapWithoutNoiseInSeconds(car, lapValues, wetness, tyres);
  const gapInSeconds = car.raceTimeInSeconds - ahead.raceTimeInSeconds;
  const { battles } = overtaking;
  const spots = battles ? overtakingSpotsOf(circuit.id) : [];
  if (!battles || spots.length === 0) {
    return {
      advantageInSeconds,
      passChance: passChanceOf(gapInSeconds, advantageInSeconds, overtaking),
    };
  }
  if (gapShareOf(gapInSeconds, overtaking) === null) {
    return { advantageInSeconds, passChance: null };
  }
  const { passAnywhereAdvantageInSeconds = Infinity } = battles;
  /* Passing anywhere takes catching the car ahead on the lap. */
  const catches = gapInSeconds < advantageInSeconds + overtaking.followingGapInSeconds;
  if (advantageInSeconds >= passAnywhereAdvantageInSeconds && catches) {
    return { advantageInSeconds, passChance: 1 };
  }
  const isFightingBack = car.fightBack?.againstDriverId === ahead.entry.driverId;
  const totalStrength = spots.reduce((sum, spot) => sum + spot.strength, 0);
  /* The chances of missing at each spot, all to the power of the total strength. */
  let missPower = 1;
  for (const spot of spots) {
    const chanceOverALap = passChanceOf(
      gapInSeconds,
      spotAdvantageInSeconds({
        paceAdvantageInSeconds: advantageInSeconds,
        spot,
        battles,
        isFightingBack,
      }),
      overtaking,
    );
    missPower *= integerPower(1 - (chanceOverALap ?? 0), spot.strength);
  }
  return { advantageInSeconds, passChance: 1 - wholeRoot(missPower, totalStrength) };
}

/* A car's pace noise for the race, about standard normal: an Irwin-Hall sum, like nextGaussian. */
function paceNoise(seed: number, carCount: number, gridSlot: number): number {
  const firstDraw = firstRaceDraw(carCount) + gridSlot * PACE_NOISE_DRAWS;
  let sum = 0;
  for (let draw = 0; draw < PACE_NOISE_DRAWS; draw++) {
    sum += floatAtDraw(seed, firstDraw + draw);
  }
  return sum - PACE_NOISE_DRAWS / 2;
}
