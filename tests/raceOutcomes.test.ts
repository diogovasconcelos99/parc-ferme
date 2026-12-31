import { describe, expect, it } from 'vitest';
import { loadSeedWorld } from '../engine';
import type { CarState, RaceState } from '../engine/racing';
import {
  onTrackPasses,
  raceOutcomes,
  safetyCarStopsOf,
  undercutsOf,
} from '../scripts/raceOutcomes';

/* A car known only by its id, with the stops it has made and whether it has broken down. */
const car = (id: string, stops = 0, retiredOnLap: number | null = null): CarState => ({
  entry: { driverId: id, teamId: `team-${id}` },
  gridSlot: 0,
  racePace: 80,
  failureChancePerLap: 0,
  wideMomentChancePerLap: 0,
  spinChancePerLap: 0,
  retiringErrorChancePerLap: 0,
  raceTimeInSeconds: 0,
  cleanAirLastLapInSeconds: null,
  startingCompound: 'medium',
  tyreAge: 0,
  stopsMade: Array.from({ length: stops }, () => ({ lap: 1, compound: 'hard' as const })),
  plannedStops: [],
  retiredOnLap,
  retirementCause: null,
  damage: null,
});

/* A race state holding these cars in this order, with nothing else that matters here. */
const raceOf = (...cars: CarState[]): RaceState => ({
  circuit: {
    id: 'test-ring',
    name: 'Test Ring',
    country: 'Nowhere',
    laps: 10,
    pitLossInSeconds: 20,
    tyreStress: 3,
  },
  seed: 1,
  lapsCompleted: 0,
  crashesEnabled: true,
  safetyCars: [],
  penalties: [],
  fastestLap: null,
  cars,
});

describe('safetyCarStopsOf', () => {
  const safetyCar = {
    calledOnLap: 1,
    calledAtInSeconds: 50,
    lastLap: 2,
    firstPitEntryLaps: {},
    joinsOnLap: 2,
  };
  const after = (lastLap: number, ...cars: CarState[]): RaceState => ({
    ...raceOf(...cars),
    safetyCars: [{ ...safetyCar, lastLap }],
  });
  const stoppedOnLap = (id: string, lap: number): CarState => ({
    ...car(id),
    stopsMade: [{ lap, compound: 'hard' }],
  });

  it('counts the cars that stopped from the call to the end of the last lap', () => {
    const laps = [
      raceOf(car('a'), car('b'), car('c')),
      after(2, car('a'), car('b'), car('c', 0, 1)),
      after(2, car('b'), car('a', 1), car('c', 0, 1)),
    ];

    expect(safetyCarStopsOf(laps)).toEqual([{ cars: 2, stopped: 1 }]);
    expect(safetyCarStopsOf([raceOf(car('a'))])).toEqual([]);
  });

  it('goes by the lap it went in on in the end, when it stayed out longer', () => {
    const laps = [
      raceOf(car('a'), car('b')),
      after(2, car('a'), car('b')),
      after(3, car('a'), car('b')),
      after(3, car('b'), stoppedOnLap('a', 3)),
    ];

    expect(safetyCarStopsOf(laps)).toEqual([{ cars: 2, stopped: 1 }]);
  });
});

describe('undercutsOf', () => {
  /* b stops on lap 1 and a on lap 3: b comes out ahead. */
  const start = raceOf(car('a'), car('b'));
  const afterFirstStop = raceOf(car('a'), car('b', 1));
  const afterBothStops = raceOf(car('b', 1), car('a', 1));
  const lapsWith = (safetyCars: RaceState['safetyCars']) => [
    start,
    afterFirstStop,
    afterFirstStop,
    { ...afterBothStops, safetyCars },
    { ...afterBothStops, safetyCars },
  ];
  const safetyCarCalledOn = (calledOnLap: number) => ({
    calledOnLap,
    calledAtInSeconds: 50,
    lastLap: calledOnLap + 2,
    firstPitEntryLaps: {},
    joinsOnLap: calledOnLap + 1,
  });

  it('leaves out one that a safety car interrupts, but not one it comes out after', () => {
    expect(undercutsOf(lapsWith([safetyCarCalledOn(2)]))).toEqual([]);
    expect(undercutsOf(lapsWith([safetyCarCalledOn(3)]))).toEqual([]);
    expect(undercutsOf(lapsWith([safetyCarCalledOn(4)]))).toHaveLength(1);
  });

  it('leaves out one by a car damaged on the lap it stops, but not one on a damaged car', () => {
    const lapsWithDamageTo = (driverId: string) => {
      const [first, second, ...others] = lapsWith([]);
      if (!first || !second) throw new Error('Two laps are needed');
      const damage = {
        permanentInSecondsPerLap: 0,
        frontWingInSecondsPerLap: 0.5,
        blownTyreInSecondsPerLap: 0,
      };
      const cars = [{ driverId, retired: false, lostTimeInSeconds: 3, damage }];
      const hit: RaceState = {
        ...second,
        lastLapIncidents: [{ kind: 'contact', at: 0.5, cars }],
      };
      return [first, hit, ...others];
    };

    expect(undercutsOf(lapsWithDamageTo('b'))).toEqual([]);
    expect(undercutsOf(lapsWithDamageTo('a'))).toHaveLength(1);
  });
});

describe('onTrackPasses', () => {
  it('counts each pair of cars that swapped places on track', () => {
    expect(
      onTrackPasses(raceOf(car('a'), car('b'), car('c')), raceOf(car('a'), car('b'), car('c'))),
    ).toBe(0);
    expect(
      onTrackPasses(raceOf(car('a'), car('b'), car('c')), raceOf(car('b'), car('a'), car('c'))),
    ).toBe(1);
    /* c passes both cars ahead of it. */
    expect(
      onTrackPasses(raceOf(car('a'), car('b'), car('c')), raceOf(car('c'), car('a'), car('b'))),
    ).toBe(2);
  });

  it('counts no pass for places gained when a car ahead pits or breaks down', () => {
    const before = raceOf(car('a'), car('b'), car('c'));

    expect(onTrackPasses(before, raceOf(car('b'), car('c'), car('a', 1)))).toBe(0);
    expect(onTrackPasses(before, raceOf(car('b'), car('c'), car('a', 0, 1)))).toBe(0);
  });

  it('counts no pass on a car that lost time to contact or an error', () => {
    const before = raceOf(car('a'), car('b'), car('c'));
    const aSpun: RaceState = {
      ...raceOf(car('c'), car('b'), car('a')),
      lastLapIncidents: [
        {
          kind: 'error',
          at: 0.5,
          cars: [{ driverId: 'a', retired: false, lostTimeInSeconds: 10 }],
        },
      ],
    };

    /* Only c passed b: both of them went by a while it stood still. */
    expect(onTrackPasses(before, aSpun)).toBe(1);
  });

  it('counts passes between the other cars on a lap when one car pits', () => {
    expect(
      onTrackPasses(raceOf(car('a'), car('b'), car('c')), raceOf(car('c'), car('b'), car('a', 1))),
    ).toBe(1);
  });
});

describe('raceOutcomes', () => {
  it('reports shares and averages over every race of the seasons', () => {
    const world = loadSeedWorld();
    const outcomes = raceOutcomes(world, 2, 1);

    expect(outcomes.races).toBe(2 * world.circuits.length);
    expect(outcomes.poleWinShare).toBeGreaterThan(0);
    expect(outcomes.frontRowWinShare).toBeGreaterThanOrEqual(outcomes.poleWinShare);
    expect(outcomes.frontRowWinShare).toBeLessThanOrEqual(1);
    expect(outcomes.notClassifiedShare).toBeGreaterThan(0);
    expect(outcomes.notClassifiedShare).toBeLessThan(1);
    expect(outcomes.contactsPerRace).toBeGreaterThan(0);
    expect(outcomes.crashRetirementsPerRace).toBeGreaterThan(0);
    const { carsCarryingOn, carsDamaged, permanent, frontWing, blownTyre } = outcomes.damagePerRace;
    expect(carsDamaged).toBeGreaterThan(0);
    expect(carsCarryingOn).toBeGreaterThan(carsDamaged);
    expect(permanent + frontWing + blownTyre).toBeCloseTo(carsDamaged);
    expect(outcomes.damagePerRace.unplannedStops).toBeGreaterThan(0);
    expect(outcomes.damagePerRace.newFrontWings).toBeGreaterThan(0);
    expect(outcomes.errorRetirementsPerRace).toBeGreaterThan(0);
    expect(outcomes.driverErrorsPerRace).toBeGreaterThan(outcomes.errorRetirementsPerRace);
    expect(outcomes.averagePlacesMoved).toBeGreaterThan(0);
    expect(outcomes.overtakesPerRace).toBeGreaterThan(0);
    expect(outcomes.netOvertakesPerRaceWithLapOne).toBeGreaterThanOrEqual(
      outcomes.netOvertakesPerRace,
    );
    /* The seed world races with battles, where passes are counted where they happen. */
    expect(outcomes.overtakesPerRace).toBeGreaterThanOrEqual(outcomes.netOvertakesPerRace);
    expect(outcomes.retakeShare).toBeGreaterThan(0);
    expect(outcomes.unwantedSwapShare).toBeLessThan(1);
    expect(outcomes.heldUpShare).toBeGreaterThan(0);
    expect(outcomes.heldUpShare).toBeLessThan(1);
    expect(outcomes.leadChangesPerRace).toBeGreaterThan(0);
    expect(outcomes.gapToTenthInSeconds).toBeGreaterThan(outcomes.winningMarginInSeconds);
    const { one, two, threeOrMore } = outcomes.winnersByStops;
    expect(one + two + threeOrMore).toBe(outcomes.races);
    expect(outcomes.undercuts.map(({ gapBand }) => gapBand)).toEqual(['0-1s', '1-3s']);
  });
});
