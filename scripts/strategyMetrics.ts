/**
 * How much a car's strategy changes its race, and which strategies the AI races at each circuit.
 *
 * Every race of the simulated seasons is raced again once for each classified car and each of the
 * circuit's strategy options: that car on the option, as a player's plan replaces its team plan,
 * and every other car on its AI strategy, with the same race seed. A car that retired is left out,
 * on its team plan or on any of the options. Its mechanical failures depend only on the seed, its
 * grid slot and the lap, so no strategy changes them, but another strategy can lead it into contact
 * or an error. Places gained are counted against the car's finish on its team plan, the race the
 * season recorded.
 *
 * The stops per circuit are read from the seasons' results alone (`details.strategyCodes`).
 */
import type { World } from '../engine';
import {
  pitStopsOf,
  simulateRace,
  strategyOfCode,
  strategyOptions,
  type RaceResult,
  type Strategy,
} from '../engine/racing';
import { seasonRaces } from './seasonRaces';

/** A range of grid slots, counted from 0 for pole, both ends included. */
export interface GridBand {
  readonly label: string;
  readonly firstGridSlot: number;
  readonly lastGridSlot: number;
}

/** The grid bands the metrics are broken down by. The last one takes every slot from P17 back. */
export const GRID_BANDS: readonly GridBand[] = [
  { label: 'P1-4', firstGridSlot: 0, lastGridSlot: 3 },
  { label: 'P5-8', firstGridSlot: 4, lastGridSlot: 7 },
  { label: 'P9-12', firstGridSlot: 8, lastGridSlot: 11 },
  { label: 'P13-16', firstGridSlot: 12, lastGridSlot: 15 },
  { label: 'P17-22', firstGridSlot: 16, lastGridSlot: Infinity },
];

/** How many classified cars made one, two, or three or more stops in a race at one circuit. */
export interface StopCounts {
  readonly cars: number;
  readonly oneStop: number;
  readonly twoStops: number;
  readonly threeOrMoreStops: number;
}

/** One classified car in one race, with where it finished on each strategy option. */
export interface CarRaceSample {
  /** Which of the simulated seasons the race was in, counted from 0. */
  readonly seasonIndex: number;
  readonly circuitId: string;
  readonly gridSlot: number;
  /** Its finishing position on its team plan, counted from 0 for the winner. */
  readonly teamPlanFinish: number;
  /** Its finishing position on each of the circuit's strategy options, in the options' order. */
  readonly optionFinishes: readonly number[];
}

/** How the strategy options compare with the team plan, as places gained, over some car races. */
export interface StrategyGains {
  readonly carRaces: number;
  /** The worst finish over the options minus the best, on average. */
  readonly spreadInPlaces: number;
  /** Places gained by the best option in hindsight, on average: 0 or more. */
  readonly bestGainInPlaces: number;
  /** Places gained by the worst option in hindsight, on average: 0 or less. */
  readonly worstGainInPlaces: number;
  /** Places gained by the first option, the fastest in the tyre model, on average. */
  readonly topOptionGainInPlaces: number;
  /**
   * Places gained by the option a player would pick knowing only the circuit and their grid band:
   * the option with the most places gained, on average, at that circuit from that band in the
   * even seasons, scored in the odd seasons. Null without an odd season to score in.
   */
  readonly informedGainInPlaces: number | null;
  /** Share of the car races in which no option finishes ahead of the team plan. */
  readonly teamPlanBestShare: number;
  /** Share of the car races in which some option gains at least one place. */
  readonly someOptionGainsAPlaceShare: number;
  /** Share of the car races in which some option gains at least three places. */
  readonly someOptionGainsThreePlacesShare: number;
}

/** The stops the AI raced at one circuit, over every race held there. */
export interface CircuitStops extends StopCounts {
  readonly circuitId: string;
  /** The compounds most often raced in that order, such as "SM", and how many cars raced them. */
  readonly mostRacedCompounds: string;
  readonly mostRacedCars: number;
}

export interface StrategyMetrics {
  readonly races: number;
  /** Car races left out because the car retired on one of the options. */
  readonly carRacesLeftOut: number;
  readonly all: StrategyGains;
  readonly byGridBand: readonly { readonly band: GridBand; readonly gains: StrategyGains }[];
  /** By circuit, in calendar order. */
  readonly stopsByCircuit: readonly CircuitStops[];
}

/**
 * The metrics over every race of `seasons` independent seed-year seasons, from seeds `firstSeed`
 * on (see `seasonRaces`, which also throws if a team plan does not replay).
 */
export function strategyMetrics(world: World, seasons: number, firstSeed: number): StrategyMetrics {
  const samples: CarRaceSample[] = [];
  const results: RaceResult[] = [];
  let carRacesLeftOut = 0;

  for (const { seasonIndex, raceInput, result } of seasonRaces(world, seasons, firstSeed)) {
    results.push(result);
    const finishOn = (driverId: string, strategy: Strategy) =>
      finishOf(simulateRace({ ...raceInput, playerStrategy: { driverId, strategy } }), driverId);

    const options = strategyOptions(raceInput.circuit, world.balance);
    result.classified.forEach(({ driverId }, teamPlanFinish) => {
      const optionFinishes = options.flatMap((option) => finishOn(driverId, option.strategy) ?? []);
      if (optionFinishes.length < options.length) {
        carRacesLeftOut += 1;
        return;
      }
      samples.push({
        seasonIndex,
        circuitId: raceInput.circuit.id,
        gridSlot: raceInput.grid.findIndex((entry) => entry.driverId === driverId),
        teamPlanFinish,
        optionFinishes,
      });
    });
  }

  return {
    races: results.length,
    carRacesLeftOut,
    all: strategyGains(samples),
    byGridBand: GRID_BANDS.map((band) => ({
      band,
      gains: strategyGains(samples.filter((sample) => gridBandOf(sample.gridSlot) === band)),
    })),
    stopsByCircuit: stopsByCircuit(results),
  };
}

/**
 * Where a car finished, counted from 0: the disqualified come after the classified. Null for a car
 * that retired, as one racing another plan than its team's may end in contact.
 */
export function finishOf(
  { classified, disqualified = [] }: Pick<RaceResult, 'classified' | 'disqualified'>,
  driverId: string,
): number | null {
  const finish = [...classified, ...disqualified].findIndex((entry) => entry.driverId === driverId);
  return finish < 0 ? null : finish;
}

/** The grid band a grid slot falls in. */
export function gridBandOf(gridSlot: number): GridBand {
  const band = GRID_BANDS.find(
    ({ firstGridSlot, lastGridSlot }) => gridSlot >= firstGridSlot && gridSlot <= lastGridSlot,
  );
  if (!band) throw new RangeError(`No grid band holds grid slot ${gridSlot}`);
  return band;
}

/** How the options compare with the team plan over these car races. All 0 for none. */
export function strategyGains(samples: readonly CarRaceSample[]): StrategyGains {
  let spread = 0;
  let bestGain = 0;
  let worstGain = 0;
  let topOptionGain = 0;
  let teamPlanBest = 0;
  let someOptionGainsAPlace = 0;
  let someOptionGainsThreePlaces = 0;
  for (const { teamPlanFinish, optionFinishes } of samples) {
    const bestFinish = Math.min(...optionFinishes);
    const worstFinish = Math.max(...optionFinishes);
    spread += worstFinish - bestFinish;
    bestGain += Math.max(0, teamPlanFinish - bestFinish);
    worstGain += Math.min(0, teamPlanFinish - worstFinish);
    topOptionGain += teamPlanFinish - (optionFinishes[0] ?? teamPlanFinish);
    if (bestFinish >= teamPlanFinish) teamPlanBest += 1;
    if (teamPlanFinish - bestFinish >= 1) someOptionGainsAPlace += 1;
    if (teamPlanFinish - bestFinish >= 3) someOptionGainsThreePlaces += 1;
  }
  const carRaces = samples.length;
  const perCarRace = (total: number) => (carRaces === 0 ? 0 : total / carRaces);
  return {
    carRaces,
    spreadInPlaces: perCarRace(spread),
    bestGainInPlaces: perCarRace(bestGain),
    worstGainInPlaces: perCarRace(worstGain),
    topOptionGainInPlaces: perCarRace(topOptionGain),
    informedGainInPlaces: informedGainInPlaces(samples),
    teamPlanBestShare: perCarRace(teamPlanBest),
    someOptionGainsAPlaceShare: perCarRace(someOptionGainsAPlace),
    someOptionGainsThreePlacesShare: perCarRace(someOptionGainsThreePlaces),
  };
}

/**
 * Places gained, on average over the car races of the odd seasons, by the option picked for each
 * circuit and grid band in the even seasons: the one with the most places gained there on average,
 * the earlier option on a tie. A circuit and band with no car race in the even seasons picks the
 * first option. Null when no car race is in an odd season.
 */
export function informedGainInPlaces(samples: readonly CarRaceSample[]): number | null {
  const situationOf = (sample: CarRaceSample) =>
    `${sample.circuitId} ${gridBandOf(sample.gridSlot).label}`;

  /* Places gained by each option, summed over the even seasons' car races of each situation. */
  const gainsBySituation = new Map<string, number[]>();
  for (const sample of samples) {
    if (sample.seasonIndex % 2 !== 0) continue;
    const situation = situationOf(sample);
    const gains = gainsBySituation.get(situation) ?? sample.optionFinishes.map(() => 0);
    sample.optionFinishes.forEach((finish, option) => {
      gains[option] = (gains[option] ?? 0) + sample.teamPlanFinish - finish;
    });
    gainsBySituation.set(situation, gains);
  }

  let gainInPlaces = 0;
  let scored = 0;
  for (const sample of samples) {
    if (sample.seasonIndex % 2 === 0) continue;
    const gains = gainsBySituation.get(situationOf(sample)) ?? [];
    const picked = gains.reduce(
      (best, gain, option) => (gain > (gains[best] ?? 0) ? option : best),
      0,
    );
    gainInPlaces +=
      sample.teamPlanFinish - (sample.optionFinishes[picked] ?? sample.teamPlanFinish);
    scored += 1;
  }
  return scored === 0 ? null : gainInPlaces / scored;
}

/**
 * The stops the classified cars of these results made, by circuit, in the order the circuits first
 * come. A result without details, from before they were kept, is left out.
 */
export function stopsByCircuit(results: readonly RaceResult[]): CircuitStops[] {
  const byCircuit = new Map<string, { counts: number[]; compounds: Map<string, number> }>();
  for (const { circuitId, classified, details } of results) {
    if (!details) continue;
    const circuit = byCircuit.get(circuitId) ?? { counts: [0, 0, 0], compounds: new Map() };
    for (const code of details.strategyCodes.slice(0, classified.length)) {
      const { startingCompound, stops } = strategyOfCode(code);
      const column = Math.min(Math.max(pitStopsOf(stops).length, 1), 3) - 1;
      circuit.counts[column] = (circuit.counts[column] ?? 0) + 1;
      const compounds = [startingCompound, ...stops.map((stop) => stop.compound)]
        .map((compound) => compound[0]?.toUpperCase())
        .join('');
      circuit.compounds.set(compounds, (circuit.compounds.get(compounds) ?? 0) + 1);
    }
    byCircuit.set(circuitId, circuit);
  }
  return [...byCircuit].map(([circuitId, { counts, compounds }]) => {
    const [oneStop = 0, twoStops = 0, threeOrMoreStops = 0] = counts;
    /* The first compounds to reach the highest count, so ties keep the order they were raced in. */
    const [mostRacedCompounds, mostRacedCars] = [...compounds].reduce(
      (most, entry) => (entry[1] > most[1] ? entry : most),
      ['', 0],
    );
    return {
      circuitId,
      cars: oneStop + twoStops + threeOrMoreStops,
      oneStop,
      twoStops,
      threeOrMoreStops,
      mostRacedCompounds,
      mostRacedCars,
    };
  });
}

/** Every circuit's counts added up. */
export function totalStops(counts: readonly StopCounts[]): StopCounts {
  return counts.reduce(
    (total, count) => ({
      cars: total.cars + count.cars,
      oneStop: total.oneStop + count.oneStop,
      twoStops: total.twoStops + count.twoStops,
      threeOrMoreStops: total.threeOrMoreStops + count.threeOrMoreStops,
    }),
    { cars: 0, oneStop: 0, twoStops: 0, threeOrMoreStops: 0 },
  );
}
