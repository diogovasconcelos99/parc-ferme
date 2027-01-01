import { beforeEach, describe, expect, it, vi } from 'vitest';
import { floatAtDraw } from '../../shared';
import {
  circuit,
  oneCompound,
  order,
  setupOf,
  softLap,
  workingCopyOf,
  type SetupOptions,
} from '../../testing/fakeRace';
import type { RaceBalance } from '../balance';
import { createRace } from '../createRace';
import { runBattleLap, type BattleLap, type BattleRun } from '../on-track/battles';
import { overtakingSpotsOf, pitEntryAtOf } from '../on-track/overtakingSpots';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from '../raceNoise';
import type { CarDamage, Incident } from '../schema';
import type { WorkingCar, WorkingRace } from './lapRun';
import { advanceRacedLap } from './racedLap';

vi.mock('../on-track/battles', { spy: true });
vi.mock('../raceNoise');
/* The real draws, unless a test sets them. */
vi.mock('../../shared', async (importOriginal) => {
  const shared = await importOriginal<typeof import('../../shared')>();
  return { ...shared, floatAtDraw: vi.fn(shared.floatAtDraw) };
});

beforeEach(() => {
  vi.mocked(floatAtDraw).mockReset();
  vi.mocked(runBattleLap).mockReset();
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
});

const raceOf = (options: SetupOptions = {}): WorkingRace =>
  workingCopyOf(createRace(setupOf(options)));
const carOf = (race: WorkingRace, driverId: string): WorkingCar => {
  const car = race.cars.find(({ entry }) => entry.driverId === driverId);
  if (!car) throw new Error(`No car ${driverId}`);
  return car;
};

describe('a raced lap', () => {
  it('runs the next lap of the race for every car', () => {
    const race = raceOf();

    advanceRacedLap(race, oneCompound, {});

    expect(race.lapsCompleted).toBe(1);
    expect(race.cars.map((car) => car.raceTimeInSeconds)).toEqual([softLap(80), 0.5 + softLap(80)]);
    expect(race.cars.map((car) => car.tyreAge)).toEqual([1, 1]);
  });

  it('adds the lap noise, two rolls spread to the deviation asked for', () => {
    const race = raceOf({ paces: [80] });
    vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0.3);
    vi.mocked(floatAtDraw).mockReturnValue(0.75);

    advanceRacedLap(race, oneCompound, {});

    expect(race.cars[0]?.raceTimeInSeconds).toBeCloseTo(softLap(80) + 0.5 * Math.sqrt(6) * 0.3);
  });

  it('puts a car that stops behind the cars it loses its places to', () => {
    const stopping = { startingCompound: 'soft', stops: [{ lap: 1, compound: 'hard' }] } as const;
    const race = raceOf({ paces: [80, 80, 80], strategies: { a: stopping } });

    advanceRacedLap(race, oneCompound, {});

    expect(order(race)).toEqual(['b', 'c', 'a']);
    expect(carOf(race, 'a')).toMatchObject({
      raceTimeInSeconds: softLap(80) + circuit.pitLossInSeconds,
      tyreAge: 0,
      stopsMade: [{ lap: 1, compound: 'hard' }],
    });
  });

  it('puts cars that break down behind the running ones, ahead of those already out', () => {
    const race = raceOf({ paces: [80, 80, 80, 80] });
    Object.assign(carOf(race, 'a'), { retiredOnLap: 1, retirementCause: 'mechanical' });
    carOf(race, 'b').failureChancePerLap = 1;
    race.lapsCompleted = 1;
    for (const car of race.cars) car.lapsCompleted = 1;

    advanceRacedLap(race, oneCompound, {});

    expect(order(race)).toEqual(['c', 'd', 'b', 'a']);
    expect(carOf(race, 'b').retiredOnLap).toBe(2);
    expect(carOf(race, 'a').retiredOnLap).toBe(1);
  });

  it('clears what the lap before left of a stop, and of a car that crashed out', () => {
    const race = raceOf();
    const [running, out] = race.cars as [WorkingCar, WorkingCar];
    Object.assign(running, { lastLapPitEntryInSeconds: 80, lastLapExtraStopInSeconds: 5 });
    Object.assign(out, { retiredOnLap: 1, lastLapSpotTimesInSeconds: [30] });
    race.lapsCompleted = 1;
    for (const car of race.cars) car.lapsCompleted = 1;

    advanceRacedLap(race, oneCompound, {});

    expect(running.lastLapPitEntryInSeconds).toBeUndefined();
    expect(running.lastLapExtraStopInSeconds).toBeUndefined();
    expect(out.lastLapSpotTimesInSeconds).toBeUndefined();
  });
});

describe('a raced lap with battles', () => {
  const albertPark = { ...circuit, id: 'albert-park' };
  const [firstSpot] = overtakingSpotsOf(albertPark.id);
  if (!firstSpot) throw new Error('Albert Park has no spots');
  const withBattles: RaceBalance = {
    ...oneCompound,
    overtaking: {
      ...oneCompound.overtaking,
      battles: {
        towInSeconds: 0,
        dirtyAirInSecondsPerLap: 0,
        fightLossInSeconds: 0,
        deniedMovesPerPass: 0,
      },
    },
  };
  const battleRaceOf = (options: SetupOptions = {}) =>
    raceOf({ balance: withBattles, circuit: albertPark, ...options });

  /* Has the spots settle a lap as a test says: every car runs its own lap, but for the changes. */
  const settleAs = (changesOf: (runs: readonly BattleRun[]) => Partial<BattleLap<BattleRun>>) =>
    vi.mocked(runBattleLap).mockImplementationOnce((({ runs }: { runs: readonly BattleRun[] }) => ({
      finishers: runs,
      spotTimesInSeconds: new Map(),
      moves: [],
      incidents: [],
      crashed: [],
      lostTimesInSeconds: new Map(),
      fightBacks: new Map(),
      ...changesOf(runs),
    })) as unknown as typeof runBattleLap);
  const retiring = (driverId: string, kind: Incident['kind'] = 'contact'): Incident => ({
    kind,
    at: firstSpot.at,
    cars: [{ driverId, retired: true, lostTimeInSeconds: 0 }],
  });
  /* A lap the given cars crash out of. */
  const crashingOut = (incidents: readonly Incident[]) => (runs: readonly BattleRun[]) => {
    const isOut = ({ car }: BattleRun) =>
      incidents.some(({ cars }) => cars.some(({ driverId }) => driverId === car.entry.driverId));
    return {
      incidents,
      crashed: runs.filter(isOut),
      finishers: runs.filter((run) => !isOut(run)),
      spotTimesInSeconds: new Map(runs.map(({ car }) => [car.gridSlot, [30]])),
    };
  };

  it('settles traffic at the spots only where the circuit has some', () => {
    advanceRacedLap(raceOf({ balance: withBattles }), withBattles, {});
    expect(runBattleLap).not.toHaveBeenCalled();

    advanceRacedLap(battleRaceOf(), withBattles, {});
    expect(runBattleLap).toHaveBeenCalledOnce();
  });

  it('leaves contact and errors out of a race with crashes off', () => {
    const errors = { ...withBattles.errors, spinChancePerRace: 0.1 };
    const race = battleRaceOf();

    advanceRacedLap(race, { ...withBattles, errors }, {});
    advanceRacedLap({ ...race, crashesEnabled: false }, { ...withBattles, errors }, {});

    const [on, off] = vi.mocked(runBattleLap).mock.calls.map(([lap]) => lap);
    expect(on?.crashes).toBeDefined();
    expect(on?.errors).toBeDefined();
    expect(off?.crashes).toBeUndefined();
    expect(off?.errors).toBeUndefined();
  });

  it('keeps the moves, the spot times and the fight-backs still on', () => {
    const race = battleRaceOf();
    carOf(race, 'a').fightBack = { againstDriverId: 'b', lapsLeft: 1 };
    const move = { at: 0.5, attackerDriverId: 'b', defenderDriverId: 'a', passed: false };
    const fightBack = { againstDriverId: 'a', lapsLeft: 3 };
    settleAs(() => ({
      moves: [move],
      spotTimesInSeconds: new Map([
        [0, [30]],
        [1, [31]],
      ]),
      fightBacks: new Map([[1, fightBack]]),
    }));

    advanceRacedLap(race, withBattles, {});

    expect(race.lastLapMoves).toEqual([move]);
    expect(carOf(race, 'a')).toMatchObject({ lastLapSpotTimesInSeconds: [30] });
    expect(carOf(race, 'a').fightBack).toBeUndefined();
    expect(carOf(race, 'b')).toMatchObject({ lastLapSpotTimesInSeconds: [31], fightBack });
  });

  it('retires the cars that crash out, with the cause', () => {
    const race = battleRaceOf({ paces: [80, 80, 80] });
    carOf(race, 'b').fightBack = { againstDriverId: 'a', lapsLeft: 2 };
    const incidents = [retiring('b'), retiring('c', 'error')];
    settleAs(crashingOut(incidents));

    advanceRacedLap(race, withBattles, {});

    expect(race.lastLapIncidents).toEqual(incidents);
    expect(carOf(race, 'a').retiredOnLap).toBeNull();
    expect(carOf(race, 'b')).toMatchObject({ retiredOnLap: 1, retirementCause: 'crash' });
    expect(carOf(race, 'b').fightBack).toBeUndefined();
    expect(carOf(race, 'c')).toMatchObject({ retiredOnLap: 1, retirementCause: 'error' });
  });

  it('keeps cars out on the same lap in the order they started it, however they went out', () => {
    const race = battleRaceOf({ paces: [80, 80, 80, 80] });
    carOf(race, 'c').failureChancePerLap = 1;
    settleAs(crashingOut([retiring('d'), retiring('b')]));

    advanceRacedLap(race, withBattles, {});

    expect(order(race)).toEqual(['a', 'b', 'c', 'd']);
    expect(carOf(race, 'c').retirementCause).toBe('mechanical');
  });

  it('counts the time lost to contact in the clean-air lap', () => {
    const race = battleRaceOf();
    const contact: Incident = {
      kind: 'contact',
      at: firstSpot.at,
      cars: [{ driverId: 'b', retired: false, lostTimeInSeconds: 6 }],
    };
    settleAs(() => ({ incidents: [contact], lostTimesInSeconds: new Map([[1, 6]]) }));

    advanceRacedLap(race, withBattles, {});

    expect(carOf(race, 'a').cleanAirLastLapInSeconds).toBeCloseTo(softLap(80));
    expect(carOf(race, 'b').cleanAirLastLapInSeconds).toBeCloseTo(softLap(80) + 6);
  });

  describe('when a crash brings out the safety car', () => {
    const eager: RaceBalance = {
      ...withBattles,
      safetyCar: { ...withBattles.safetyCar, chanceAfterCrash: 1 },
    };
    const bentWing: CarDamage = {
      permanentInSecondsPerLap: 0,
      frontWingInSecondsPerLap: 1,
      blownTyreInSecondsPerLap: 0,
    };

    it('runs the lap again with the call, and records the safety car', () => {
      const race = battleRaceOf({ paces: [80, 80, 80] });
      settleAs(crashingOut([retiring('c')]));
      settleAs(crashingOut([retiring('c')]));

      advanceRacedLap(race, eager, {});

      const [first, again] = vi.mocked(runBattleLap).mock.calls.map(([lap]) => lap);
      expect(runBattleLap).toHaveBeenCalledTimes(2);
      expect(first?.safetyCar).toBeUndefined();
      expect(again?.safetyCar).toMatchObject({
        calledAtInSeconds: 30,
        pitEntryAt: pitEntryAtOf(albertPark.id),
      });
      expect(race.safetyCar).toMatchObject({ calledOnLap: 1, calledAtInSeconds: 30 });
      expect(Object.keys(race.safetyCar?.firstPitEntryLaps ?? {})).toEqual(['a', 'b']);
      expect(race.safetyCars).toEqual([race.safetyCar]);
    });

    it('starts the lap again without the damage done on the first go', () => {
      const race = battleRaceOf({ paces: [80, 80, 80] });
      settleAs((runs) => {
        Object.assign(runs[0] ?? {}, { damage: bentWing });
        return crashingOut([retiring('c')])(runs);
      });
      settleAs(crashingOut([retiring('c')]));

      advanceRacedLap(race, eager, {});

      expect(carOf(race, 'a').damage).toBeNull();
    });

    it('takes the slowed lap as it was for the clean-air one', () => {
      const race = battleRaceOf({ paces: [80, 80, 80] });
      settleAs(crashingOut([retiring('c')]));
      settleAs((runs) => {
        Object.assign(runs[0] ?? {}, { finishInSeconds: 110 });
        return crashingOut([retiring('c')])(runs);
      });

      advanceRacedLap(race, eager, {});

      expect(carOf(race, 'a').cleanAirLastLapInSeconds).toBe(110);
    });

    it('runs the lap once when it stays in', () => {
      const race = battleRaceOf({ paces: [80, 80, 80] });
      settleAs(crashingOut([retiring('c')]));

      advanceRacedLap(race, withBattles, {});

      expect(runBattleLap).toHaveBeenCalledOnce();
      expect(race.safetyCar).toBeUndefined();
      expect(race.safetyCars).toEqual([]);
    });
  });
});
