import { describe, expect, it } from 'vitest';
import { loadSeedWorld, type World } from '../engine';
import type { CarState, RaceState } from '../engine/racing';
import {
  fastestDriverOf,
  onTrackPasses,
  raceOutcomes,
  safetyCarStopsOf,
  undercutsOf,
} from '../scripts/raceOutcomes';

/* A car after a lap, known only by its id, with its stops and whether it broke down on that lap. */
const car = (id: string, stops = 0, retiredOnLap: number | null = null): CarState => ({
  entry: { driverId: id, teamId: `team-${id}` },
  gridSlot: 0,
  racePace: 80,
  failureChancePerLap: 0,
  wideMomentChancePerLap: 0,
  spinChancePerLap: 0,
  retiringErrorChancePerLap: 0,
  lapsCompleted: retiredOnLap === null ? 1 : 0,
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
    rainChance: 0,
  },
  seed: 1,
  lapsCompleted: 1,
  crashesEnabled: true,
  redFlags: [],
  safetyCars: [],
  blueFlags: [],
  penalties: [],
  fastestLap: null,
  weather: { showers: [], wetnessByLap: [] },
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
    redFlags: [],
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

  it('leaves out one that a red flag interrupts, but not one it comes out after', () => {
    const undercutsWith = (calledOnLap: number, stoppedAfterLap = calledOnLap) => {
      const redFlag = {
        calledOnLap,
        calledAtInSeconds: 50,
        stoppedAfterLap,
        arrivalTimesInSeconds: {},
        restartsAtInSeconds: 60,
      };
      return undercutsOf(lapsWith([]).map((race) => ({ ...race, redFlags: [redFlag] })));
    };

    expect(undercutsWith(1)).toEqual([]);
    expect(undercutsWith(3)).toEqual([]);
    expect(undercutsWith(4)).toHaveLength(1);
  });

  /* The laps above with the race after `index` laps changed: 0 is the start. */
  const lapsWithChangeTo = (index: number, change: (race: RaceState) => Partial<RaceState>) =>
    lapsWith([]).map((race, lap) => (lap === index ? { ...race, ...change(race) } : race));
  const damage = {
    permanentInSecondsPerLap: 0.3,
    frontWingInSecondsPerLap: 0,
    blownTyreInSecondsPerLap: 0,
  };

  it('leaves out one where either car has damage before both have stopped', () => {
    const damagedAfter = (index: number, driverId: string) =>
      lapsWithChangeTo(index, ({ cars }) => ({
        cars: cars.map((other) =>
          other.entry.driverId === driverId ? { ...other, damage } : other,
        ),
      }));

    expect(undercutsOf(damagedAfter(0, 'b'))).toEqual([]);
    expect(undercutsOf(damagedAfter(2, 'b'))).toEqual([]);
    expect(undercutsOf(damagedAfter(0, 'a'))).toEqual([]);
    expect(undercutsOf(damagedAfter(3, 'a'))).toEqual([]);
    expect(undercutsOf(damagedAfter(4, 'a'))).toHaveLength(1);
  });

  it('leaves out one where a stop puts damage right on the lap of the hit', () => {
    const hitOnLap = (lap: number, driverId: string) =>
      lapsWithChangeTo(lap, () => ({
        lastLapIncidents: [
          {
            kind: 'contact',
            at: 0.5,
            cars: [{ driverId, retired: false, lostTimeInSeconds: 3, damage }],
          },
        ],
      }));

    expect(undercutsOf(hitOnLap(1, 'b'))).toEqual([]);
    expect(undercutsOf(hitOnLap(3, 'a'))).toEqual([]);
    expect(undercutsOf(hitOnLap(4, 'a'))).toHaveLength(1);
  });

  it('leaves out one where either car serves a penalty at its stop', () => {
    /* A penalty pending from the end of one lap until it is served, if it ever is. */
    const withPenalty = (driverId: string, givenOnLap: number, servedOnLap: number | null) =>
      lapsWith([]).map((race, lap) => ({
        ...race,
        penalties:
          lap < givenOnLap
            ? []
            : [
                {
                  driverId,
                  givenOnLap,
                  sizeInSeconds: 5,
                  servedOnLap: servedOnLap !== null && lap >= servedOnLap ? servedOnLap : null,
                },
              ],
      }));

    expect(undercutsOf(withPenalty('b', 0, 1))).toEqual([]);
    expect(undercutsOf(withPenalty('a', 0, 3))).toEqual([]);
    expect(undercutsOf(withPenalty('a', 2, 3))).toEqual([]);
    /* Given once the car has stopped, it changes nothing between the two. */
    expect(undercutsOf(withPenalty('b', 1, null))).toHaveLength(1);
    expect(undercutsOf(withPenalty('c', 0, 1))).toHaveLength(1);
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

function worldWithoutRain(): World {
  const world = loadSeedWorld();
  const weather = { ...world.balance.weather, rainChanceMultiplier: 0 };
  return { ...world, balance: { ...world.balance, weather } };
}

describe('fastestDriverOf', () => {
  it('is the driver with the best race pace, the better grid slot first on equal pace', () => {
    const withPace = (id: string, racePace: number): CarState => ({ ...car(id), racePace });

    expect(fastestDriverOf(raceOf(withPace('a', 80), withPace('b', 90), withPace('c', 90)))).toBe(
      'b',
    );
    expect(fastestDriverOf(undefined)).toBeUndefined();
  });
});

describe('raceOutcomes', () => {
  it('reports shares and averages over every race of the seasons', () => {
    const world = worldWithoutRain();
    const { dry: outcomes, wet } = raceOutcomes(world, 2, 1);
    if (!outcomes) throw new Error('No dry races');

    expect(wet).toBeNull();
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
    const { penalties } = outcomes;
    expect(penalties.perRace).toBeGreaterThan(0);
    expect(penalties.perDriverSeason).toBeCloseTo(
      (penalties.perRace * world.circuits.length) / world.entries.length,
    );
    const {
      servedRacing = 0,
      servedWithSafetyCar = 0,
      addedAtFlag = 0,
      neverCounted = 0,
    } = penalties.shares ?? {};
    expect(servedRacing + servedWithSafetyCar + addedAtFlag + neverCounted).toBeCloseTo(1);
    expect(penalties.orderChangeShare).toBeGreaterThanOrEqual(penalties.podiumChangeShare);
    expect(penalties.podiumChangeShare).toBeGreaterThanOrEqual(penalties.winnerChangeShare);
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

  it('counts wet races apart from dry ones', () => {
    const world = loadSeedWorld();
    const { dry, wet } = raceOutcomes(world, 2, 1);

    expect((dry?.races ?? 0) + (wet?.races ?? 0)).toBe(2 * world.circuits.length);
    expect(wet?.races).toBeGreaterThan(0);
    expect(dry?.weather).toMatchObject({ wetStartShare: 0, tooDryTyresShare: 0 });
    expect(wet?.weather.stopsPerCar).toBeGreaterThan(0);
    expect(wet?.weather.tooDryTyresShare).toBeLessThan(0.1);
    expect(wet?.weather.disqualifiedPerRace).toBe(0);
  });
});
