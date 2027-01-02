import type { Season } from '../season';
import { floatAtDraw, isUint32 } from '../shared';
import type { RaceBalance } from './balance';
import { failureChancePerLapOf } from './lap/breakdowns';
import { errorChancesPerLapOf } from './on-track/errors';
import { carAndDriverPace, carRatingsOf } from './pace';
import { applyRaceActionTo, strategyActions, strategyProblems } from './raceActions';
import { PACE_NOISE_DRAWS } from './raceDraws';
import type { CarState, Circuit, Entry, RaceState, Strategy } from './schema';
import { raceWeatherOf, wetnessOnLap } from './weather/weather';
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

  const weather = raceWeatherOf(seed, circuit, grid.length, balance);
  const isWetStart = wetnessOnLap(weather, 1) > 0;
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
      lapsCompleted: 0,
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
      stopsBeforeSafetyCar: undefined,
      fightBack: undefined,
      damage: null,
    };
  });

  /* The strategies' actions change this one list of cars, rather than copying it for each action. */
  const beforeTheStart = { circuit, lapsCompleted: 0 };
  for (const { driverId } of grid) {
    const strategy = strategies[driverId];
    if (!strategy) throw new RangeError(`${driverId} has no strategy`);
    const problems = strategyProblems(strategy, circuit, balance.pitRules, { isWetStart });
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
    redFlags: [],
    blueFlags: [],
    penalties: [],
    fastestLap: null,
    crashesEnabled,
    weather,
    /* Here from the start, as the cars' fields above are: adding it mid-race slows down every race. */
    redFlag: undefined,
  };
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
